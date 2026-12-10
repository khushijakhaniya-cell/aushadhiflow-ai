from collections import defaultdict
from datetime import date, datetime, timezone
from typing import Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from models.batch import MedicineBatch
from models.inventory import Inventory
from models.redistribution import RedistributionRecord
from schemas.redistribution import (
    RedistributionCreate,
    RedistributionProposalCreate,
    RedistributionRecommendationItem,
    RedistributionRecommendationsResponse,
    RedistributionResponse,
    RedistributionSummaryResponse,
    RedistributionUpdate,
)
from services.expiry_service import ExpiryService
from services.prediction_service import PredictionService
from services.validators import commit_or_rollback, require_facility, require_medicine

ACTIVE_TRANSFER_STATUSES = {"proposed", "pending", "approved", "in_transit"}
TERMINAL_TRANSFER_STATUSES = {"completed", "rejected", "cancelled"}

ALLOWED_TRANSITIONS: Dict[str, set[str]] = {
    "proposed": {"approved", "in_transit", "completed", "rejected", "cancelled"},
    "pending": {"approved", "in_transit", "completed", "rejected", "cancelled"},
    "approved": {"in_transit", "completed", "rejected", "cancelled"},
    "in_transit": {"completed", "cancelled"},
    "completed": set(),
    "rejected": set(),
    "cancelled": set(),
}


class RedistributionService:
    """Manages donor-receiver matching and atomic inter-facility stock transfers."""

    @staticmethod
    def _load_inventory_map(db: Session) -> Dict[Tuple[int, int], Inventory]:
        rows = list(
            db.scalars(select(Inventory).options(joinedload(Inventory.medicine))).all()
        )
        return {(row.facility_id, row.medicine_id): row for row in rows}

    @staticmethod
    def _load_valid_fefo_batches(
        db: Session,
        reference_date: date,
    ) -> Dict[Tuple[int, int], List[Tuple[MedicineBatch, int]]]:
        batches = list(db.scalars(select(MedicineBatch)).all())
        valid_by_pair: Dict[Tuple[int, int], List[Tuple[MedicineBatch, int]]] = defaultdict(list)
        all_by_pair: Dict[Tuple[int, int], List[MedicineBatch]] = defaultdict(list)

        for batch in batches:
            all_by_pair[(batch.facility_id, batch.medicine_id)].append(batch)
            days_left, label = ExpiryService.classify_expiry(batch.expiry_date, reference_date)
            if days_left is not None and label != "Expired" and batch.quantity > 0:
                valid_by_pair[(batch.facility_id, batch.medicine_id)].append((batch, days_left))

        for key in valid_by_pair:
            valid_by_pair[key].sort(key=lambda pair: (pair[0].expiry_date, pair[0].batch_id))
        return valid_by_pair

    @staticmethod
    def _to_response(
        record: RedistributionRecord,
        inv_map: Optional[Dict[Tuple[int, int], Inventory]] = None,
        valid_batches: Optional[Dict[Tuple[int, int], List[Tuple[MedicineBatch, int]]]] = None,
    ) -> RedistributionResponse:
        src_name = record.source_facility.facility_name if record.source_facility else None
        dst_name = (
            record.destination_facility.facility_name
            if record.destination_facility
            else None
        )
        src_inv = inv_map.get((record.source_facility_id, record.medicine_id)) if inv_map else None
        dst_inv = (
            inv_map.get((record.destination_facility_id, record.medicine_id))
            if inv_map
            else None
        )
        min_stock = record.medicine.minimum_stock_level if record.medicine else None
        fefo_list = (
            valid_batches.get((record.source_facility_id, record.medicine_id), [])
            if valid_batches
            else []
        )
        lead_batch = fefo_list[0] if fefo_list else None

        is_simulated = bool(
            (src_name and "(Demo)" in src_name) or (dst_name and "(Demo)" in dst_name)
        )

        return RedistributionResponse(
            redistribution_id=record.redistribution_id,
            source_facility_id=record.source_facility_id,
            destination_facility_id=record.destination_facility_id,
            medicine_id=record.medicine_id,
            transfer_quantity=record.transfer_quantity,
            transfer_status=record.transfer_status,
            created_at=record.created_at,
            source_facility_name=src_name,
            destination_facility_name=dst_name,
            medicine_name=record.medicine.medicine_name if record.medicine else None,
            medicine_category=record.medicine.category if record.medicine else None,
            unit=record.medicine.unit if record.medicine else None,
            source_available_stock=src_inv.available_quantity if src_inv else None,
            source_minimum_stock=min_stock,
            destination_available_stock=dst_inv.available_quantity if dst_inv else None,
            destination_minimum_stock=min_stock,
            fefo_batch_number=lead_batch[0].batch_number if lead_batch else None,
            fefo_expiry_date=lead_batch[0].expiry_date if lead_batch else None,
            fefo_days_remaining=lead_batch[1] if lead_batch else None,
            is_simulated_data=is_simulated,
        )

    @staticmethod
    def _apply_transfer_completion(
        db: Session,
        source_facility_id: int,
        destination_facility_id: int,
        medicine_id: int,
        quantity: int,
    ) -> None:
        source_inv = db.scalar(
            select(Inventory).where(
                Inventory.facility_id == source_facility_id,
                Inventory.medicine_id == medicine_id,
            )
        )
        if source_inv is None or source_inv.available_quantity < quantity:
            available = source_inv.available_quantity if source_inv else 0
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Source facility {source_facility_id} has insufficient available stock "
                    f"({available}) for transfer of {quantity} units."
                ),
            )

        source_inv.available_quantity -= quantity
        source_inv.last_updated = datetime.now(timezone.utc)

        dest_inv = db.scalar(
            select(Inventory).where(
                Inventory.facility_id == destination_facility_id,
                Inventory.medicine_id == medicine_id,
            )
        )
        if dest_inv is None:
            dest_inv = Inventory(
                facility_id=destination_facility_id,
                medicine_id=medicine_id,
                available_quantity=quantity,
                reserved_quantity=0,
            )
            db.add(dest_inv)
        else:
            dest_inv.available_quantity += quantity
            dest_inv.last_updated = datetime.now(timezone.utc)

    @staticmethod
    def list_redistributions(
        db: Session,
        transfer_status: Optional[str] = None,
        medicine_id: Optional[int] = None,
        facility_id: Optional[int] = None,
    ) -> List[RedistributionResponse]:
        stmt = (
            select(RedistributionRecord)
            .options(
                joinedload(RedistributionRecord.source_facility),
                joinedload(RedistributionRecord.destination_facility),
                joinedload(RedistributionRecord.medicine),
            )
            .order_by(
                RedistributionRecord.created_at.desc(),
                RedistributionRecord.redistribution_id.desc(),
            )
        )
        if transfer_status:
            if transfer_status == "proposed":
                stmt = stmt.where(RedistributionRecord.transfer_status.in_(["proposed", "pending"]))
            else:
                stmt = stmt.where(RedistributionRecord.transfer_status == transfer_status)
        if medicine_id is not None:
            stmt = stmt.where(RedistributionRecord.medicine_id == medicine_id)
        if facility_id is not None:
            stmt = stmt.where(
                (RedistributionRecord.source_facility_id == facility_id)
                | (RedistributionRecord.destination_facility_id == facility_id)
            )

        inv_map = RedistributionService._load_inventory_map(db)
        valid_batches = RedistributionService._load_valid_fefo_batches(db, date.today())
        return [
            RedistributionService._to_response(r, inv_map=inv_map, valid_batches=valid_batches)
            for r in db.scalars(stmt).all()
        ]

    @staticmethod
    def get_redistribution(db: Session, redistribution_id: int) -> RedistributionResponse:
        record = db.scalar(
            select(RedistributionRecord)
            .options(
                joinedload(RedistributionRecord.source_facility),
                joinedload(RedistributionRecord.destination_facility),
                joinedload(RedistributionRecord.medicine),
            )
            .where(RedistributionRecord.redistribution_id == redistribution_id)
        )
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Redistribution record with id {redistribution_id} was not found.",
            )
        inv_map = RedistributionService._load_inventory_map(db)
        valid_batches = RedistributionService._load_valid_fefo_batches(db, date.today())
        return RedistributionService._to_response(record, inv_map=inv_map, valid_batches=valid_batches)

    @staticmethod
    def record_redistribution(
        db: Session,
        payload: RedistributionCreate,
    ) -> RedistributionResponse:
        if payload.source_facility_id == payload.destination_facility_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Source and destination facilities must be different.",
            )

        require_facility(db, payload.source_facility_id, label="Source facility")
        require_facility(db, payload.destination_facility_id, label="Destination facility")
        require_medicine(db, payload.medicine_id)

        if payload.transfer_status not in {"cancelled", "rejected"}:
            source_inv = db.scalar(
                select(Inventory).where(
                    Inventory.facility_id == payload.source_facility_id,
                    Inventory.medicine_id == payload.medicine_id,
                )
            )
            available = source_inv.available_quantity if source_inv else 0
            if available < payload.transfer_quantity:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Source facility {payload.source_facility_id} has insufficient "
                        f"available inventory ({available}) for transfer of {payload.transfer_quantity} units."
                    ),
                )

        if payload.transfer_status == "completed":
            RedistributionService._apply_transfer_completion(
                db,
                source_facility_id=payload.source_facility_id,
                destination_facility_id=payload.destination_facility_id,
                medicine_id=payload.medicine_id,
                quantity=payload.transfer_quantity,
            )

        record = RedistributionRecord(**payload.model_dump())
        db.add(record)
        commit_or_rollback(db, conflict_detail="Failed to record redistribution transaction.")
        return RedistributionService.get_redistribution(db, record.redistribution_id)

    @staticmethod
    def create_proposal(
        db: Session,
        payload: RedistributionProposalCreate,
    ) -> RedistributionResponse:
        if payload.source_facility_id == payload.destination_facility_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Donor and receiver facilities must be different.",
            )

        require_facility(db, payload.source_facility_id, label="Donor facility")
        require_facility(db, payload.destination_facility_id, label="Receiver facility")
        medicine = require_medicine(db, payload.medicine_id)

        source_inv = db.scalar(
            select(Inventory).where(
                Inventory.facility_id == payload.source_facility_id,
                Inventory.medicine_id == payload.medicine_id,
            )
        )
        available = source_inv.available_quantity if source_inv else 0
        safe_surplus = available - medicine.minimum_stock_level

        if available < payload.transfer_quantity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Donor facility has insufficient stock ({available}) for "
                    f"transfer of {payload.transfer_quantity} units."
                ),
            )
        if safe_surplus < payload.transfer_quantity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Transfer rejected to preserve donor minimum stock level ({medicine.minimum_stock_level}). "
                    f"Maximum safe transferable surplus is {max(0, safe_surplus)} units."
                ),
            )

        # Prevent duplicate active transfer proposals for same corridor + medicine
        duplicate = db.scalar(
            select(RedistributionRecord).where(
                RedistributionRecord.source_facility_id == payload.source_facility_id,
                RedistributionRecord.destination_facility_id == payload.destination_facility_id,
                RedistributionRecord.medicine_id == payload.medicine_id,
                RedistributionRecord.transfer_status.in_(list(ACTIVE_TRANSFER_STATUSES)),
            )
        )
        if duplicate is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"An active redistribution transfer (#{duplicate.redistribution_id}, status='{duplicate.transfer_status}') "
                    "already exists for this donor, receiver, and medicine."
                ),
            )

        record = RedistributionRecord(
            source_facility_id=payload.source_facility_id,
            destination_facility_id=payload.destination_facility_id,
            medicine_id=payload.medicine_id,
            transfer_quantity=payload.transfer_quantity,
            transfer_status="proposed",
        )
        db.add(record)
        commit_or_rollback(db, conflict_detail="Failed to create redistribution proposal.")
        return RedistributionService.get_redistribution(db, record.redistribution_id)

    @staticmethod
    def update_redistribution(
        db: Session,
        redistribution_id: int,
        payload: RedistributionUpdate,
    ) -> RedistributionResponse:
        record = db.get(RedistributionRecord, redistribution_id)
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Redistribution record with id {redistribution_id} was not found.",
            )

        updates = payload.model_dump(exclude_unset=True)
        previous_status = record.transfer_status
        new_status = updates.get("transfer_status", previous_status)

        if previous_status in TERMINAL_TRANSFER_STATUSES:
            if new_status == "completed" and previous_status == "completed":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Transfer is already completed; duplicate completion is not allowed.",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot modify or transition transfer from terminal status '{previous_status}'.",
            )

        if "transfer_status" in updates and new_status != previous_status:
            allowed = ALLOWED_TRANSITIONS.get(previous_status, set())
            if new_status not in allowed:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Cannot transition transfer from '{previous_status}' to '{new_status}'.",
                )

        for field, value in updates.items():
            setattr(record, field, value)

        if previous_status != "completed" and new_status == "completed":
            RedistributionService._apply_transfer_completion(
                db,
                source_facility_id=record.source_facility_id,
                destination_facility_id=record.destination_facility_id,
                medicine_id=record.medicine_id,
                quantity=record.transfer_quantity,
            )

        commit_or_rollback(db, conflict_detail="Failed to update redistribution transaction.")
        return RedistributionService.get_redistribution(db, redistribution_id)

    @staticmethod
    def delete_redistribution(db: Session, redistribution_id: int) -> None:
        record = db.get(RedistributionRecord, redistribution_id)
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Redistribution record with id {redistribution_id} was not found.",
            )
        db.delete(record)
        commit_or_rollback(db, conflict_detail="Failed to delete redistribution record.")

    @staticmethod
    def get_summary(
        db: Session,
        reference_date: Optional[date] = None,
    ) -> RedistributionSummaryResponse:
        now_utc = datetime.now(timezone.utc)
        records = list(
            db.scalars(
                select(RedistributionRecord).options(
                    joinedload(RedistributionRecord.source_facility),
                    joinedload(RedistributionRecord.destination_facility),
                )
            ).all()
        )
        recs = RedistributionService._compute_matches(db=db, reference_date=reference_date)
        safe_count = sum(1 for r in recs if r.has_safe_match)
        unmatched_count = sum(1 for r in recs if not r.has_safe_match)

        simulated_count = sum(
            1
            for r in records
            if (r.source_facility and "(Demo)" in r.source_facility.facility_name)
            or (r.destination_facility and "(Demo)" in r.destination_facility.facility_name)
        )

        return RedistributionSummaryResponse(
            total_records=len(records),
            proposed_count=sum(1 for r in records if r.transfer_status in {"proposed", "pending"}),
            approved_count=sum(1 for r in records if r.transfer_status == "approved"),
            in_transit_count=sum(1 for r in records if r.transfer_status == "in_transit"),
            completed_count=sum(1 for r in records if r.transfer_status == "completed"),
            rejected_count=sum(1 for r in records if r.transfer_status == "rejected"),
            cancelled_count=sum(1 for r in records if r.transfer_status == "cancelled"),
            total_completed_units=sum(
                r.transfer_quantity for r in records if r.transfer_status == "completed"
            ),
            safe_recommendations_count=safe_count,
            unmatched_shortages_count=unmatched_count,
            simulated_records_count=simulated_count,
            generated_at=now_utc,
        )

    @staticmethod
    def _compute_matches(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
        reference_date: Optional[date] = None,
    ) -> List[RedistributionRecommendationItem]:
        ref_date = reference_date or date.today()
        pred_result = PredictionService.get_stockout_predictions(
            db=db,
            facility_id=facility_id,
            medicine_id=medicine_id,
            lookback_days=30,
            reference_date=ref_date,
        )
        shortages = [
            p for p in pred_result.predictions if p.risk_level in {"Critical", "High"}
        ]

        all_inventories = list(
            db.scalars(
                select(Inventory).options(
                    joinedload(Inventory.facility),
                    joinedload(Inventory.medicine),
                )
            ).all()
        )
        batches = list(db.scalars(select(MedicineBatch)).all())
        batches_by_pair: Dict[Tuple[int, int], List[MedicineBatch]] = defaultdict(list)
        for batch in batches:
            batches_by_pair[(batch.facility_id, batch.medicine_id)].append(batch)

        active_transfers = list(
            db.scalars(
                select(RedistributionRecord).where(
                    RedistributionRecord.transfer_status.in_(list(ACTIVE_TRANSFER_STATUSES))
                )
            ).all()
        )
        active_by_corridor = {
            (t.source_facility_id, t.destination_facility_id, t.medicine_id): t.redistribution_id
            for t in active_transfers
        }

        donors_by_medicine: Dict[int, List[Inventory]] = defaultdict(list)
        for inv in all_inventories:
            if inv.medicine is None or inv.facility is None:
                continue
            if inv.available_quantity > inv.medicine.minimum_stock_level:
                donors_by_medicine[inv.medicine_id].append(inv)

        recommendations: List[RedistributionRecommendationItem] = []

        for shortage in shortages:
            min_stock = shortage.minimum_stock_level
            # Target stock enough to restore minimum buffer (or 14-day consumption cover if higher)
            velocity_target = (
                int(round(shortage.average_daily_consumption * 14))
                if shortage.average_daily_consumption > 0
                else min_stock
            )
            target_stock = max(min_stock, velocity_target)
            receiver_need = max(1, target_stock - shortage.available_quantity)

            candidates = []
            for donor_inv in donors_by_medicine.get(shortage.medicine_id, []):
                if donor_inv.facility_id == shortage.facility_id:
                    continue
                donor_fac = donor_inv.facility
                donor_med = donor_inv.medicine
                if donor_fac is None or donor_med is None:
                    continue

                safe_surplus = donor_inv.available_quantity - donor_med.minimum_stock_level
                if safe_surplus <= 0:
                    continue

                # Evaluate batch expiry & FEFO at donor
                pair_batches = batches_by_pair.get(
                    (donor_inv.facility_id, shortage.medicine_id), []
                )
                valid_batches: List[Tuple[MedicineBatch, int]] = []
                for b in pair_batches:
                    days_left, status_label = ExpiryService.classify_expiry(
                        b.expiry_date, ref_date
                    )
                    if days_left is not None and status_label != "Expired" and b.quantity > 0:
                        valid_batches.append((b, days_left))

                # If batch records exist at donor for this medicine but NONE are valid/non-expired, skip donor
                if pair_batches and not valid_batches:
                    continue

                valid_batches.sort(key=lambda pair: (pair[0].expiry_date, pair[0].batch_id))
                lead_batch = valid_batches[0] if valid_batches else None
                valid_batch_total = sum(b.quantity for b, _ in valid_batches)

                transferable_cap = (
                    min(safe_surplus, valid_batch_total) if valid_batches else safe_surplus
                )
                if transferable_cap <= 0:
                    continue

                transfer_qty = min(receiver_need, transferable_cap)
                # Priority score: favor FEFO near-expiry valid batches (not expired!) + larger surplus
                fefo_urgency = (
                    max(0, 120 - lead_batch[1]) if lead_batch is not None else 0
                )
                candidates.append(
                    (
                        (fefo_urgency, transfer_qty, safe_surplus),
                        donor_inv,
                        safe_surplus,
                        transfer_qty,
                        lead_batch,
                    )
                )

            if not candidates:
                recommendations.append(
                    RedistributionRecommendationItem(
                        medicine_id=shortage.medicine_id,
                        medicine_name=shortage.medicine_name,
                        generic_name=shortage.generic_name,
                        category=shortage.category,
                        unit=shortage.unit,
                        receiver_facility_id=shortage.facility_id,
                        receiver_facility_name=shortage.facility_name,
                        receiver_current_stock=shortage.available_quantity,
                        receiver_minimum_stock=shortage.minimum_stock_level,
                        receiver_stockout_risk=shortage.risk_level,
                        receiver_days_remaining=shortage.estimated_days_remaining,
                        has_safe_match=False,
                        recommended_transfer_quantity=0,
                        receiver_stock_after_transfer=shortage.available_quantity,
                        confidence_level="Low",
                        is_simulated_data=shortage.is_simulated_data,
                        explanation=(
                            f"No safe donor match found for {shortage.medicine_name} at "
                            f"{shortage.facility_name}: no other facility holds non-expired surplus "
                            f"above its own minimum stock threshold ({min_stock} {shortage.unit}s). "
                            "Initiate supplier procurement replenishment."
                        ),
                    )
                )
                continue

            candidates.sort(key=lambda c: c[0], reverse=True)
            _, best_donor_inv, safe_surplus, transfer_qty, lead_batch = candidates[0]
            assert best_donor_inv.facility is not None and best_donor_inv.medicine is not None

            donor_fac = best_donor_inv.facility
            active_id = active_by_corridor.get(
                (donor_fac.facility_id, shortage.facility_id, shortage.medicine_id)
            )
            batch_note = (
                f" FEFO batch {lead_batch[0].batch_number} (expires {lead_batch[0].expiry_date.isoformat()}, "
                f"{lead_batch[1]}d left) prioritized; expired batches excluded."
                if lead_batch is not None
                else " Matched using verified facility inventory balance (no batch lot rows registered)."
            )
            confidence: str = (
                "High"
                if lead_batch is not None and shortage.data_sufficiency == "sufficient"
                else "Medium"
                if lead_batch is not None or shortage.data_sufficiency != "insufficient"
                else "Low"
            )

            explanation = (
                f"Receiver {shortage.facility_name} is at {shortage.risk_level} stockout risk "
                f"({shortage.available_quantity} vs min {shortage.minimum_stock_level} {shortage.unit}s). "
                f"Donor {donor_fac.facility_name} holds {best_donor_inv.available_quantity} {shortage.unit}s "
                f"({safe_surplus} safe surplus above its {best_donor_inv.medicine.minimum_stock_level}-unit minimum). "
                f"Transferring {transfer_qty} {shortage.unit}s leaves donor safely at "
                f"{best_donor_inv.available_quantity - transfer_qty} units.{batch_note}"
            )

            recommendations.append(
                RedistributionRecommendationItem(
                    medicine_id=shortage.medicine_id,
                    medicine_name=shortage.medicine_name,
                    generic_name=shortage.generic_name,
                    category=shortage.category,
                    unit=shortage.unit,
                    receiver_facility_id=shortage.facility_id,
                    receiver_facility_name=shortage.facility_name,
                    receiver_current_stock=shortage.available_quantity,
                    receiver_minimum_stock=shortage.minimum_stock_level,
                    receiver_stockout_risk=shortage.risk_level,
                    receiver_days_remaining=shortage.estimated_days_remaining,
                    has_safe_match=True,
                    donor_facility_id=donor_fac.facility_id,
                    donor_facility_name=donor_fac.facility_name,
                    donor_current_stock=best_donor_inv.available_quantity,
                    donor_minimum_stock=best_donor_inv.medicine.minimum_stock_level,
                    donor_available_surplus=safe_surplus,
                    recommended_transfer_quantity=transfer_qty,
                    receiver_stock_after_transfer=shortage.available_quantity + transfer_qty,
                    donor_stock_after_transfer=best_donor_inv.available_quantity - transfer_qty,
                    fefo_batch_number=lead_batch[0].batch_number if lead_batch else None,
                    fefo_expiry_date=lead_batch[0].expiry_date if lead_batch else None,
                    fefo_days_remaining=lead_batch[1] if lead_batch else None,
                    confidence_level=confidence,  # type: ignore[arg-type]
                    existing_active_transfer_id=active_id,
                    is_simulated_data=shortage.is_simulated_data
                    or "(Demo)" in donor_fac.facility_name,
                    explanation=explanation,
                )
            )

        return recommendations

    @staticmethod
    def get_recommendations(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
        reference_date: Optional[date] = None,
    ) -> RedistributionRecommendationsResponse:
        summary = RedistributionService.get_summary(db=db, reference_date=reference_date)
        all_items = RedistributionService._compute_matches(
            db=db,
            facility_id=facility_id,
            medicine_id=medicine_id,
            reference_date=reference_date,
        )
        matched = [item for item in all_items if item.has_safe_match]
        unmatched = [item for item in all_items if not item.has_safe_match]
        return RedistributionRecommendationsResponse(
            summary=summary,
            recommendations=matched,
            unmatched_shortages=unmatched,
        )
