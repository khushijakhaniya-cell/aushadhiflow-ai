"""
Expiry Intelligence & FEFO Recommendation Service for AushadhiFlow AI.

Business Rules:
1. Dynamic Expiry Classification (relative to reference_date = date.today()):
   - Expired:  days_remaining < 0
   - Critical: 0 <= days_remaining <= 30 (with <= 7 days flagged as urgent)
   - Warning:  31 <= days_remaining <= 60
   - Safe:     days_remaining > 60 (61..90 days tracked in the 90-day horizon)
   - Unknown:  expiry_date is missing (excluded from usable FEFO recommendations)

2. Value at Risk:
   - Computed ONLY when reliable unit cost data exists on the catalog record.
   - Currently, the Medicine schema does not track unit pricing, so
     reliable_cost_data_available = False and estimated_value_at_risk = None.

3. FEFO (First Expiry, First Out):
   - Only non-expired batches (days_remaining >= 0) with quantity > 0 and valid
     expiry_date are eligible for usable-stock FEFO prioritization.
   - Batches are ranked ascending by expiry_date (earliest expiry dispensed first).
   - Expired stock is strictly excluded from usable-stock / distribution
     recommendations and surfaced separately for quarantine and disposal review.
"""

from collections import defaultdict
from datetime import date, datetime, timezone
from typing import Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from models.batch import MedicineBatch
from models.inventory import Inventory
from models.redistribution import RedistributionRecord
from schemas.expiry import (
    ExpiredQuarantineFlag,
    ExpiryBatchItem,
    ExpiryBatchListResponse,
    ExpiryBucketPoint,
    ExpiryStatusLabel,
    ExpirySummaryResponse,
    FefoBatchCandidate,
    FefoRecommendationItem,
    FefoRecommendationsResponse,
)

COST_DATA_NOTE = (
    "Unit cost data is not stored in the medicine catalog; "
    "value-at-risk currency totals are omitted and unit quantities are tracked instead."
)


class ExpiryService:
    """Computes batch expiry risk buckets, waste-prevention insights, and FEFO queues."""

    @staticmethod
    def classify_expiry(
        expiry_date: Optional[date],
        reference_date: date,
    ) -> Tuple[Optional[int], ExpiryStatusLabel]:
        if expiry_date is None:
            return None, "Unknown"
        days_remaining = (expiry_date - reference_date).days
        if days_remaining < 0:
            return days_remaining, "Expired"
        if days_remaining <= 30:
            return days_remaining, "Critical"
        if days_remaining <= 60:
            return days_remaining, "Warning"
        return days_remaining, "Safe"

    @staticmethod
    def _build_batch_explanation_and_action(
        batch: MedicineBatch,
        days_remaining: Optional[int],
        expiry_status: ExpiryStatusLabel,
        fefo_rank: Optional[int],
        active_redistributions: int,
    ) -> Tuple[str, str]:
        unit = batch.medicine.unit if batch.medicine else "unit"
        qty = batch.quantity

        if expiry_status == "Unknown" or days_remaining is None:
            return (
                "Batch is missing an expiry date and cannot be scheduled under FEFO.",
                "Audit batch packaging and update expiry_date before dispensing or transferring.",
            )

        if expiry_status == "Expired":
            overdue = abs(days_remaining)
            return (
                f"Batch expired {overdue} day(s) ago on {batch.expiry_date.isoformat()} with {qty} {unit}(s) recorded.",
                "Quarantine immediately and initiate expired-stock disposal/return review. Do NOT dispense or redistribute.",
            )

        if qty == 0:
            return (
                f"Batch expires in {days_remaining} day(s) ({batch.expiry_date.isoformat()}) and currently has 0 units remaining.",
                "No physical units remain; close or archive depleted batch record.",
            )

        fefo_prefix = (
            "FEFO Priority #1 (earliest valid batch at this facility). "
            if fefo_rank == 1
            else f"FEFO Rank #{fefo_rank} at this facility. "
            if fefo_rank is not None
            else ""
        )

        if expiry_status == "Critical":
            urgency = "Urgent (<= 7 days left)" if days_remaining <= 7 else "Critical (<= 30 days left)"
            explanation = (
                f"{fefo_prefix}{urgency}: {qty} {unit}(s) expire in {days_remaining} day(s) on "
                f"{batch.expiry_date.isoformat()}."
            )
            if active_redistributions > 0:
                action = (
                    "Prioritize immediate clinical dispensing (FEFO) and monitor active "
                    "redistribution transfer to prevent wastage."
                )
            else:
                action = (
                    "Dispense this batch first under FEFO and evaluate Smart Redistribution "
                    "to high-demand facilities if local usage cannot absorb stock in time."
                )
            return explanation, action

        if expiry_status == "Warning":
            explanation = (
                f"{fefo_prefix}Near-expiry window: {qty} {unit}(s) expire in {days_remaining} day(s) "
                f"on {batch.expiry_date.isoformat()}."
            )
            action = (
                "Schedule FEFO consumption priority ahead of newer stock and review "
                "inter-facility transfer options if consumption velocity is slow."
            )
            return explanation, action

        explanation = (
            f"{fefo_prefix}Safe shelf life: {qty} {unit}(s) have {days_remaining} day(s) "
            f"remaining until {batch.expiry_date.isoformat()}."
        )
        action = "Maintain standard storage monitoring and dispense only after earlier-expiring batches."
        return explanation, action

    @staticmethod
    def _load_context_maps(
        db: Session,
    ) -> Tuple[Dict[Tuple[int, int], int], Dict[Tuple[int, int], int]]:
        inv_rows = list(db.scalars(select(Inventory)).all())
        inv_map = {(row.facility_id, row.medicine_id): row.available_quantity for row in inv_rows}

        red_rows = list(
            db.scalars(
                select(RedistributionRecord).where(
                    RedistributionRecord.transfer_status.in_(["pending", "approved", "in_transit"])
                )
            ).all()
        )
        red_count_map: Dict[Tuple[int, int], int] = defaultdict(int)
        for red in red_rows:
            red_count_map[(red.source_facility_id, red.medicine_id)] += 1

        return inv_map, red_count_map

    @staticmethod
    def _compute_fefo_ranks(
        batches: List[MedicineBatch],
        reference_date: date,
    ) -> Dict[int, int]:
        usable_groups: Dict[Tuple[int, int], List[MedicineBatch]] = defaultdict(list)
        for batch in batches:
            days_left, status_label = ExpiryService.classify_expiry(
                batch.expiry_date, reference_date
            )
            if (
                days_left is not None
                and status_label != "Expired"
                and batch.quantity > 0
            ):
                usable_groups[(batch.facility_id, batch.medicine_id)].append(batch)

        ranks: Dict[int, int] = {}
        for group_batches in usable_groups.values():
            group_batches.sort(key=lambda b: (b.expiry_date, b.batch_id))
            for idx, batch in enumerate(group_batches, start=1):
                ranks[batch.batch_id] = idx
        return ranks

    @staticmethod
    def _to_expiry_item(
        batch: MedicineBatch,
        reference_date: date,
        fefo_ranks: Dict[int, int],
        inv_map: Dict[Tuple[int, int], int],
        red_count_map: Dict[Tuple[int, int], int],
    ) -> ExpiryBatchItem:
        days_remaining, expiry_status = ExpiryService.classify_expiry(
            batch.expiry_date, reference_date
        )
        fefo_rank = fefo_ranks.get(batch.batch_id)
        active_reds = red_count_map.get((batch.facility_id, batch.medicine_id), 0)
        explanation, action = ExpiryService._build_batch_explanation_and_action(
            batch=batch,
            days_remaining=days_remaining,
            expiry_status=expiry_status,
            fefo_rank=fefo_rank,
            active_redistributions=active_reds,
        )

        is_expired = expiry_status == "Expired"
        is_valid = days_remaining is not None and days_remaining >= 0

        fac = batch.facility
        med = batch.medicine
        facility_name = fac.facility_name if fac else f"Facility #{batch.facility_id}"

        return ExpiryBatchItem(
            batch_id=batch.batch_id,
            batch_number=batch.batch_number,
            medicine_id=batch.medicine_id,
            medicine_name=med.medicine_name if med else f"Medicine #{batch.medicine_id}",
            generic_name=med.generic_name if med else "",
            category=med.category if med else "Uncategorized",
            unit=med.unit if med else "unit",
            facility_id=batch.facility_id,
            facility_name=facility_name,
            facility_type=fac.facility_type if fac else "",
            quantity=batch.quantity,
            manufacturing_date=batch.manufacturing_date,
            expiry_date=batch.expiry_date,
            days_remaining=days_remaining,
            expiry_status=expiry_status,
            is_expired=is_expired,
            is_within_7_days=is_valid and days_remaining is not None and days_remaining <= 7,
            is_within_30_days=is_valid and days_remaining is not None and days_remaining <= 30,
            is_within_60_days=is_valid and days_remaining is not None and days_remaining <= 60,
            is_within_90_days=is_valid and days_remaining is not None and days_remaining <= 90,
            fefo_rank=fefo_rank,
            is_fefo_priority=fefo_rank == 1,
            facility_available_inventory=inv_map.get((batch.facility_id, batch.medicine_id)),
            active_redistribution_count=active_reds,
            estimated_value_at_risk=None,
            is_simulated_data="(Demo)" in facility_name,
            explanation=explanation,
            recommended_action=action,
        )

    @staticmethod
    def _build_summary(
        items: List[ExpiryBatchItem],
        now_utc: datetime,
    ) -> ExpirySummaryResponse:
        expired = [i for i in items if i.expiry_status == "Expired"]
        critical = [i for i in items if i.expiry_status == "Critical"]
        warning = [i for i in items if i.expiry_status == "Warning"]
        safe = [i for i in items if i.expiry_status == "Safe"]
        unknown = [i for i in items if i.expiry_status == "Unknown"]
        zero_qty = [i for i in items if i.quantity == 0]

        w7 = [i for i in items if i.is_within_7_days]
        w30 = [i for i in items if i.is_within_30_days]
        w60 = [i for i in items if i.is_within_60_days]
        w90 = [i for i in items if i.is_within_90_days]

        b_0_7 = [i for i in items if i.days_remaining is not None and 0 <= i.days_remaining <= 7]
        b_8_30 = [i for i in items if i.days_remaining is not None and 8 <= i.days_remaining <= 30]
        b_31_60 = [i for i in items if i.days_remaining is not None and 31 <= i.days_remaining <= 60]
        b_61_90 = [i for i in items if i.days_remaining is not None and 61 <= i.days_remaining <= 90]
        b_gt_90 = [i for i in items if i.days_remaining is not None and i.days_remaining > 90]

        timeline = [
            ExpiryBucketPoint(
                bucket="Expired",
                batch_count=len(expired),
                total_units=sum(i.quantity for i in expired),
            ),
            ExpiryBucketPoint(
                bucket="0-7 Days",
                batch_count=len(b_0_7),
                total_units=sum(i.quantity for i in b_0_7),
            ),
            ExpiryBucketPoint(
                bucket="8-30 Days",
                batch_count=len(b_8_30),
                total_units=sum(i.quantity for i in b_8_30),
            ),
            ExpiryBucketPoint(
                bucket="31-60 Days",
                batch_count=len(b_31_60),
                total_units=sum(i.quantity for i in b_31_60),
            ),
            ExpiryBucketPoint(
                bucket="61-90 Days",
                batch_count=len(b_61_90),
                total_units=sum(i.quantity for i in b_61_90),
            ),
            ExpiryBucketPoint(
                bucket="> 90 Days",
                batch_count=len(b_gt_90),
                total_units=sum(i.quantity for i in b_gt_90),
            ),
        ]

        return ExpirySummaryResponse(
            total_batches=len(items),
            total_units=sum(i.quantity for i in items),
            expired_count=len(expired),
            expired_units=sum(i.quantity for i in expired),
            critical_count=len(critical),
            critical_units=sum(i.quantity for i in critical),
            warning_count=len(warning),
            warning_units=sum(i.quantity for i in warning),
            safe_count=len(safe),
            safe_units=sum(i.quantity for i in safe),
            unknown_count=len(unknown),
            zero_quantity_count=len(zero_qty),
            expiring_7_days_count=len(w7),
            expiring_7_days_units=sum(i.quantity for i in w7),
            expiring_30_days_count=len(w30),
            expiring_30_days_units=sum(i.quantity for i in w30),
            expiring_60_days_count=len(w60),
            expiring_60_days_units=sum(i.quantity for i in w60),
            expiring_90_days_count=len(w90),
            expiring_90_days_units=sum(i.quantity for i in w90),
            simulated_batches_count=sum(1 for i in items if i.is_simulated_data),
            reliable_cost_data_available=False,
            estimated_value_at_risk=None,
            cost_data_note=COST_DATA_NOTE,
            timeline_distribution=timeline,
            generated_at=now_utc,
        )

    @staticmethod
    def _load_evaluated_batches(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
        reference_date: Optional[date] = None,
    ) -> Tuple[List[ExpiryBatchItem], ExpirySummaryResponse]:
        ref_date = reference_date or date.today()
        now_utc = datetime.now(timezone.utc)

        stmt = (
            select(MedicineBatch)
            .options(joinedload(MedicineBatch.facility), joinedload(MedicineBatch.medicine))
            .order_by(MedicineBatch.expiry_date, MedicineBatch.batch_id)
        )
        if facility_id is not None:
            stmt = stmt.where(MedicineBatch.facility_id == facility_id)
        if medicine_id is not None:
            stmt = stmt.where(MedicineBatch.medicine_id == medicine_id)

        batches = list(db.scalars(stmt).all())
        fefo_ranks = ExpiryService._compute_fefo_ranks(batches, ref_date)
        inv_map, red_count_map = ExpiryService._load_context_maps(db)

        items = [
            ExpiryService._to_expiry_item(
                batch=b,
                reference_date=ref_date,
                fefo_ranks=fefo_ranks,
                inv_map=inv_map,
                red_count_map=red_count_map,
            )
            for b in batches
        ]
        summary = ExpiryService._build_summary(items, now_utc)
        return items, summary

    @staticmethod
    def get_expiry_summary(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
        reference_date: Optional[date] = None,
    ) -> ExpirySummaryResponse:
        _, summary = ExpiryService._load_evaluated_batches(
            db=db,
            facility_id=facility_id,
            medicine_id=medicine_id,
            reference_date=reference_date,
        )
        return summary

    @staticmethod
    def get_expiry_batches(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
        expiry_status: Optional[ExpiryStatusLabel] = None,
        within_days: Optional[int] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        include_zero_quantity: bool = True,
        reference_date: Optional[date] = None,
    ) -> ExpiryBatchListResponse:
        ref_date = reference_date or date.today()
        items, summary = ExpiryService._load_evaluated_batches(
            db=db,
            facility_id=facility_id,
            medicine_id=medicine_id,
            reference_date=ref_date,
        )

        filtered = items
        if expiry_status is not None:
            filtered = [i for i in filtered if i.expiry_status == expiry_status]
        if within_days is not None:
            filtered = [
                i
                for i in filtered
                if i.days_remaining is not None and i.days_remaining <= within_days
            ]
        if start_date is not None:
            filtered = [
                i for i in filtered if i.expiry_date is not None and i.expiry_date >= start_date
            ]
        if end_date is not None:
            filtered = [
                i for i in filtered if i.expiry_date is not None and i.expiry_date <= end_date
            ]
        if not include_zero_quantity:
            filtered = [i for i in filtered if i.quantity > 0]

        filtered.sort(
            key=lambda i: (
                i.days_remaining if i.days_remaining is not None else 999999,
                i.batch_id,
            )
        )
        return ExpiryBatchListResponse(summary=summary, batches=filtered)

    @staticmethod
    def get_expiry_batch_detail(
        db: Session,
        batch_id: int,
        reference_date: Optional[date] = None,
    ) -> ExpiryBatchItem:
        ref_date = reference_date or date.today()
        items, _ = ExpiryService._load_evaluated_batches(db=db, reference_date=ref_date)
        for item in items:
            if item.batch_id == batch_id:
                return item
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Medicine batch with id {batch_id} was not found.",
        )

    @staticmethod
    def get_fefo_recommendations(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
        reference_date: Optional[date] = None,
    ) -> FefoRecommendationsResponse:
        ref_date = reference_date or date.today()
        now_utc = datetime.now(timezone.utc)
        items, _ = ExpiryService._load_evaluated_batches(
            db=db,
            facility_id=facility_id,
            medicine_id=medicine_id,
            reference_date=ref_date,
        )

        grouped_usable: Dict[Tuple[int, int], List[ExpiryBatchItem]] = defaultdict(list)
        expired_count_by_group: Dict[Tuple[int, int], int] = defaultdict(int)
        excluded_expired: List[ExpiredQuarantineFlag] = []

        for item in items:
            key = (item.facility_id, item.medicine_id)
            if item.is_expired:
                expired_count_by_group[key] += 1
                excluded_expired.append(
                    ExpiredQuarantineFlag(
                        batch_id=item.batch_id,
                        batch_number=item.batch_number,
                        facility_id=item.facility_id,
                        facility_name=item.facility_name,
                        medicine_id=item.medicine_id,
                        medicine_name=item.medicine_name,
                        quantity=item.quantity,
                        unit=item.unit,
                        expiry_date=item.expiry_date,
                        days_overdue=abs(item.days_remaining) if item.days_remaining is not None else None,
                        quarantine_note=(
                            "Excluded from FEFO usable stock. Flagged for quarantine and disposal review."
                        ),
                    )
                )
            elif (
                item.expiry_date is not None
                and item.days_remaining is not None
                and item.days_remaining >= 0
                and item.quantity > 0
            ):
                grouped_usable[key].append(item)

        recommendations: List[FefoRecommendationItem] = []
        for key, group in grouped_usable.items():
            group.sort(key=lambda b: (b.days_remaining or 0, b.batch_id))
            candidates = [
                FefoBatchCandidate(
                    batch_id=b.batch_id,
                    batch_number=b.batch_number,
                    quantity=b.quantity,
                    expiry_date=b.expiry_date,  # type: ignore[arg-type]
                    days_remaining=b.days_remaining or 0,
                    expiry_status=b.expiry_status,
                    fefo_rank=idx,
                )
                for idx, b in enumerate(group, start=1)
            ]
            lead = group[0]
            priority_cand = candidates[0]
            subsequent = candidates[1:]
            expired_in_group = expired_count_by_group.get(key, 0)

            if priority_cand.days_remaining <= 30:
                note = (
                    f"Urgent FEFO: Dispense Batch {priority_cand.batch_number} "
                    f"({priority_cand.quantity} {lead.unit}s, expires in {priority_cand.days_remaining}d) "
                    f"first; consider Smart Redistribution if local consumption is insufficient."
                )
            elif priority_cand.days_remaining <= 60:
                note = (
                    f"Prioritize Batch {priority_cand.batch_number} "
                    f"({priority_cand.quantity} {lead.unit}s, expires in {priority_cand.days_remaining}d) "
                    f"ahead of newer lots."
                )
            else:
                note = (
                    f"Standard FEFO: Dispense Batch {priority_cand.batch_number} first "
                    f"({priority_cand.days_remaining}d shelf life remaining)."
                )

            if expired_in_group > 0:
                note += f" Note: {expired_in_group} expired batch(es) excluded for quarantine review."

            recommendations.append(
                FefoRecommendationItem(
                    facility_id=lead.facility_id,
                    facility_name=lead.facility_name,
                    medicine_id=lead.medicine_id,
                    medicine_name=lead.medicine_name,
                    category=lead.category,
                    unit=lead.unit,
                    priority_batch=priority_cand,
                    subsequent_batches=subsequent,
                    total_usable_batches=len(candidates),
                    total_usable_units=sum(c.quantity for c in candidates),
                    expired_batches_excluded_count=expired_in_group,
                    active_redistribution_count=lead.active_redistribution_count,
                    is_simulated_data=lead.is_simulated_data,
                    recommendation_note=note,
                )
            )

        recommendations.sort(key=lambda r: (r.priority_batch.days_remaining, r.facility_name))

        return FefoRecommendationsResponse(
            recommendations=recommendations,
            excluded_expired_batches=excluded_expired,
            total_usable_groups=len(recommendations),
            total_excluded_expired_count=len(excluded_expired),
            generated_at=now_utc,
        )
