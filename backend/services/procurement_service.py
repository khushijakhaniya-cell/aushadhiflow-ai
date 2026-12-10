from collections import defaultdict
from datetime import date, datetime, timezone
from math import ceil
from typing import Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from models.batch import MedicineBatch
from models.consumption import StockConsumptionHistory
from models.inventory import Inventory
from models.procurement import ProcurementReceipt, ProcurementRecord
from models.supplier import Supplier
from schemas.procurement import (
    CalculatedInsightItem,
    ProcurementCreate,
    ProcurementInsightsResponse,
    ProcurementOrderCreate,
    ProcurementRecommendationItem,
    ProcurementRecommendationsResponse,
    ProcurementResponse,
    ProcurementSummaryResponse,
    ProcurementUpdate,
    ReorderPriority,
    SupplierComparisonItem,
)
from services.expiry_service import ExpiryService
from services.prediction_service import PredictionService
from services.redistribution_service import RedistributionService
from services.validators import (
    commit_or_rollback,
    require_facility,
    require_medicine,
    require_supplier,
)

ACTIVE_ORDER_STATUSES = {
    "draft",
    "pending",
    "ordered",
    "approved",
    "in_transit",
    "partially_received",
}
TERMINAL_ORDER_STATUSES = {"received", "delivered", "cancelled"}

ALLOWED_ORDER_TRANSITIONS: Dict[str, set[str]] = {
    "draft": {"ordered", "approved", "in_transit", "partially_received", "received", "delivered", "cancelled"},
    "pending": {"ordered", "approved", "in_transit", "partially_received", "received", "delivered", "cancelled"},
    "ordered": {"partially_received", "received", "delivered", "cancelled"},
    "approved": {"ordered", "in_transit", "partially_received", "received", "delivered", "cancelled"},
    "in_transit": {"partially_received", "received", "delivered", "cancelled"},
    "partially_received": {"partially_received", "received", "delivered", "cancelled"},
    "received": set(),
    "delivered": set(),
    "cancelled": set(),
}

COST_UNAVAILABLE_NOTE = (
    "Supplier unit pricing, contract lead times, and vendor reliability scores are not stored in the "
    "current database schema; cost estimates are intentionally omitted."
)

INSIGHTS_DISCLAIMER = (
    "All insights below are deterministic, rule-based calculations derived directly from SQLite "
    "inventory, consumption, expiry, redistribution, and procurement records — not predictions from an "
    "external or trained machine-learning model."
)


class ProcurementService:
    """Intelligent procurement recommendations, supplier intelligence, and order workflow."""

    @staticmethod
    def _received_total(record: ProcurementRecord) -> int:
        if record.order_status in {"received", "delivered"} and not record.receipts:
            return record.ordered_quantity
        return sum(r.received_quantity for r in record.receipts)

    @staticmethod
    def _to_response(record: ProcurementRecord) -> ProcurementResponse:
        received_total = ProcurementService._received_total(record)
        remaining = max(0, record.ordered_quantity - received_total)
        if record.order_status in {"received", "delivered", "cancelled"}:
            remaining = 0

        fac_name = record.facility.facility_name if record.facility else None
        sup_name = record.supplier.supplier_name if record.supplier else None
        is_sim = bool((fac_name and "(Demo)" in fac_name) or (sup_name and "(Demo)" in sup_name))

        return ProcurementResponse(
            procurement_id=record.procurement_id,
            facility_id=record.facility_id,
            medicine_id=record.medicine_id,
            supplier_id=record.supplier_id,
            ordered_quantity=record.ordered_quantity,
            received_quantity_total=received_total,
            remaining_quantity=remaining,
            order_status=record.order_status,
            order_date=record.order_date,
            expected_delivery_date=record.expected_delivery_date,
            facility_name=fac_name,
            medicine_name=record.medicine.medicine_name if record.medicine else None,
            medicine_category=record.medicine.category if record.medicine else None,
            unit=record.medicine.unit if record.medicine else None,
            supplier_name=sup_name,
            supplier_contact=record.supplier.contact_info if record.supplier else None,
            is_simulated_data=is_sim,
        )

    @staticmethod
    def _credit_facility_inventory(
        db: Session,
        facility_id: int,
        medicine_id: int,
        quantity: int,
    ) -> None:
        inventory = db.scalar(
            select(Inventory).where(
                Inventory.facility_id == facility_id,
                Inventory.medicine_id == medicine_id,
            )
        )
        if inventory is None:
            inventory = Inventory(
                facility_id=facility_id,
                medicine_id=medicine_id,
                available_quantity=quantity,
                reserved_quantity=0,
            )
            db.add(inventory)
        else:
            inventory.available_quantity += quantity
            inventory.last_updated = datetime.now(timezone.utc)

    @staticmethod
    def list_orders(
        db: Session,
        facility_id: Optional[int] = None,
        order_status: Optional[str] = None,
        medicine_id: Optional[int] = None,
    ) -> List[ProcurementResponse]:
        stmt = (
            select(ProcurementRecord)
            .options(
                joinedload(ProcurementRecord.facility),
                joinedload(ProcurementRecord.medicine),
                joinedload(ProcurementRecord.supplier),
                joinedload(ProcurementRecord.receipts),
            )
            .order_by(ProcurementRecord.order_date.desc(), ProcurementRecord.procurement_id.desc())
        )
        if facility_id is not None:
            stmt = stmt.where(ProcurementRecord.facility_id == facility_id)
        if medicine_id is not None:
            stmt = stmt.where(ProcurementRecord.medicine_id == medicine_id)
        if order_status:
            if order_status in {"draft", "pending"}:
                stmt = stmt.where(ProcurementRecord.order_status.in_(["draft", "pending"]))
            elif order_status in {"ordered", "approved", "in_transit"}:
                stmt = stmt.where(
                    ProcurementRecord.order_status.in_(["ordered", "approved", "in_transit"])
                )
            elif order_status in {"received", "delivered"}:
                stmt = stmt.where(ProcurementRecord.order_status.in_(["received", "delivered"]))
            else:
                stmt = stmt.where(ProcurementRecord.order_status == order_status)
        return [ProcurementService._to_response(r) for r in db.scalars(stmt).unique().all()]

    @staticmethod
    def get_order(db: Session, procurement_id: int) -> ProcurementResponse:
        record = db.scalar(
            select(ProcurementRecord)
            .options(
                joinedload(ProcurementRecord.facility),
                joinedload(ProcurementRecord.medicine),
                joinedload(ProcurementRecord.supplier),
                joinedload(ProcurementRecord.receipts),
            )
            .where(ProcurementRecord.procurement_id == procurement_id)
        )
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Procurement record with id {procurement_id} was not found.",
            )
        return ProcurementService._to_response(record)

    @staticmethod
    def create_order(db: Session, payload: ProcurementCreate) -> ProcurementResponse:
        require_facility(db, payload.facility_id)
        require_medicine(db, payload.medicine_id)
        require_supplier(db, payload.supplier_id)

        record = ProcurementRecord(**payload.model_dump())
        db.add(record)
        db.flush()

        if payload.order_status in {"delivered", "received"}:
            db.add(
                ProcurementReceipt(
                    procurement_id=record.procurement_id,
                    received_quantity=payload.ordered_quantity,
                )
            )
            ProcurementService._credit_facility_inventory(
                db,
                facility_id=payload.facility_id,
                medicine_id=payload.medicine_id,
                quantity=payload.ordered_quantity,
            )

        commit_or_rollback(db, conflict_detail="Failed to create procurement order.")
        return ProcurementService.get_order(db, record.procurement_id)

    @staticmethod
    def create_planned_order(db: Session, payload: ProcurementOrderCreate) -> ProcurementResponse:
        require_facility(db, payload.facility_id)
        require_medicine(db, payload.medicine_id)
        require_supplier(db, payload.supplier_id)

        duplicate = db.scalar(
            select(ProcurementRecord).where(
                ProcurementRecord.facility_id == payload.facility_id,
                ProcurementRecord.medicine_id == payload.medicine_id,
                ProcurementRecord.order_status.in_(list(ACTIVE_ORDER_STATUSES)),
            )
        )
        if duplicate is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"An active procurement order (#PO-{duplicate.procurement_id}, status='{duplicate.order_status}') "
                    "already exists for this facility and medicine."
                ),
            )

        order_date = payload.order_date or date.today()
        record = ProcurementRecord(
            facility_id=payload.facility_id,
            medicine_id=payload.medicine_id,
            supplier_id=payload.supplier_id,
            ordered_quantity=payload.ordered_quantity,
            order_status=payload.order_status,
            order_date=order_date,
            expected_delivery_date=payload.expected_delivery_date,
        )
        db.add(record)
        commit_or_rollback(db, conflict_detail="Failed to create procurement order.")
        return ProcurementService.get_order(db, record.procurement_id)

    @staticmethod
    def update_order(
        db: Session,
        procurement_id: int,
        payload: ProcurementUpdate,
    ) -> ProcurementResponse:
        record = db.scalar(
            select(ProcurementRecord)
            .options(joinedload(ProcurementRecord.receipts))
            .where(ProcurementRecord.procurement_id == procurement_id)
        )
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Procurement record with id {procurement_id} was not found.",
            )

        updates = payload.model_dump(exclude_unset=True)
        received_qty = updates.pop("received_quantity", None)

        new_delivery = updates.get("expected_delivery_date", record.expected_delivery_date)
        if new_delivery < record.order_date:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="expected_delivery_date cannot be earlier than order_date.",
            )

        previous_status = record.order_status
        new_status = updates.get("order_status", previous_status)

        if previous_status in TERMINAL_ORDER_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Cannot modify or transition procurement order from terminal status '{previous_status}'."
                ),
            )

        if "order_status" in updates and new_status != previous_status:
            allowed = ALLOWED_ORDER_TRANSITIONS.get(previous_status, set())
            if new_status not in allowed:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Cannot transition procurement order from '{previous_status}' to '{new_status}'.",
                )

        already_received = ProcurementService._received_total(record)
        if "ordered_quantity" in updates and updates["ordered_quantity"] < already_received:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"ordered_quantity cannot be less than already received units ({already_received})."
                ),
            )

        for field, value in updates.items():
            setattr(record, field, value)

        if new_status == "partially_received":
            if received_qty is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="received_quantity is required when marking an order as partially_received.",
                )
            remaining = record.ordered_quantity - already_received
            if received_qty >= remaining:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"received_quantity ({received_qty}) equals or exceeds remaining ordered units ({remaining}). "
                        "Use status 'received' to confirm full receipt."
                    ),
                )
            db.add(
                ProcurementReceipt(
                    procurement_id=record.procurement_id,
                    received_quantity=received_qty,
                )
            )
            ProcurementService._credit_facility_inventory(
                db,
                facility_id=record.facility_id,
                medicine_id=record.medicine_id,
                quantity=received_qty,
            )
        elif new_status in {"received", "delivered"} and previous_status not in {"received", "delivered"}:
            remaining = record.ordered_quantity - already_received
            if remaining > 0:
                db.add(
                    ProcurementReceipt(
                        procurement_id=record.procurement_id,
                        received_quantity=remaining,
                    )
                )
                ProcurementService._credit_facility_inventory(
                    db,
                    facility_id=record.facility_id,
                    medicine_id=record.medicine_id,
                    quantity=remaining,
                )

        commit_or_rollback(db, conflict_detail="Failed to update procurement order.")
        return ProcurementService.get_order(db, procurement_id)

    @staticmethod
    def delete_order(db: Session, procurement_id: int) -> None:
        record = db.get(ProcurementRecord, procurement_id)
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Procurement record with id {procurement_id} was not found.",
            )
        db.delete(record)
        commit_or_rollback(db, conflict_detail="Failed to delete procurement order.")

    @staticmethod
    def _build_supplier_intelligence(
        db: Session,
        orders: List[ProcurementRecord],
    ) -> Tuple[List[SupplierComparisonItem], Dict[int, Tuple[int, str, int]]]:
        suppliers = list(db.scalars(select(Supplier).order_by(Supplier.supplier_id)).all())
        orders_by_supplier: Dict[int, List[ProcurementRecord]] = defaultdict(list)
        supplier_by_medicine: Dict[int, Dict[int, int]] = defaultdict(lambda: defaultdict(int))

        for order in orders:
            orders_by_supplier[order.supplier_id].append(order)
            supplier_by_medicine[order.medicine_id][order.supplier_id] += 1

        supplier_lookup = {s.supplier_id: s for s in suppliers}
        matched_supplier_for_med: Dict[int, Tuple[int, str, int]] = {}
        for med_id, counts in supplier_by_medicine.items():
            best_sup_id, order_cnt = max(counts.items(), key=lambda kv: kv[1])
            sup = supplier_lookup.get(best_sup_id)
            if sup is not None:
                matched_supplier_for_med[med_id] = (sup.supplier_id, sup.supplier_name, order_cnt)

        comparisons: List[SupplierComparisonItem] = []
        for sup in suppliers:
            sup_orders = orders_by_supplier.get(sup.supplier_id, [])
            completed = sum(1 for o in sup_orders if o.order_status in {"received", "delivered"})
            active = sum(1 for o in sup_orders if o.order_status in ACTIVE_ORDER_STATUSES)
            med_names = sorted(
                {o.medicine.medicine_name for o in sup_orders if o.medicine is not None}
            )
            comparisons.append(
                SupplierComparisonItem(
                    supplier_id=sup.supplier_id,
                    supplier_name=sup.supplier_name,
                    contact_info=sup.contact_info,
                    location=sup.location,
                    total_orders_count=len(sup_orders),
                    completed_orders_count=completed,
                    active_orders_count=active,
                    supplied_medicines=med_names,
                    price_data_available=False,
                    lead_time_data_available=False,
                    reliability_data_available=False,
                    unit_price=None,
                    average_lead_time_days=None,
                    reliability_score=None,
                    data_availability_note=(
                        "Unit price, vendor lead time, and SLA reliability scores are not stored in SQLite; "
                        "contact directory and order history are verified from database records."
                    ),
                    is_simulated_data="(Demo)" in sup.supplier_name,
                )
            )
        return comparisons, matched_supplier_for_med

    @staticmethod
    def get_recommendations(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
        priority: Optional[ReorderPriority] = None,
        coverage_days: int = 30,
        reference_date: Optional[date] = None,
    ) -> ProcurementRecommendationsResponse:
        ref_date = reference_date or date.today()
        now_utc = datetime.now(timezone.utc)

        pred_result = PredictionService.get_stockout_predictions(
            db=db,
            facility_id=facility_id,
            medicine_id=medicine_id,
            lookback_days=30,
            reference_date=ref_date,
        )
        red_result = RedistributionService.get_recommendations(
            db=db,
            facility_id=facility_id,
            medicine_id=medicine_id,
            reference_date=ref_date,
        )
        red_by_target = {
            (r.receiver_facility_id, r.medicine_id): r for r in red_result.recommendations
        }

        orders = list(
            db.scalars(
                select(ProcurementRecord).options(
                    joinedload(ProcurementRecord.facility),
                    joinedload(ProcurementRecord.medicine),
                    joinedload(ProcurementRecord.supplier),
                    joinedload(ProcurementRecord.receipts),
                )
            )
            .unique()
            .all()
        )
        suppliers, matched_supplier_by_med = ProcurementService._build_supplier_intelligence(
            db, orders
        )

        # Open incoming procurement per (facility_id, medicine_id)
        open_qty_by_pair: Dict[Tuple[int, int], int] = defaultdict(int)
        active_order_id_by_pair: Dict[Tuple[int, int], int] = {}
        for order in orders:
            if order.order_status in ACTIVE_ORDER_STATUSES:
                remaining = max(0, order.ordered_quantity - ProcurementService._received_total(order))
                open_qty_by_pair[(order.facility_id, order.medicine_id)] += remaining
                active_order_id_by_pair.setdefault(
                    (order.facility_id, order.medicine_id), order.procurement_id
                )

        # Batch expiry context
        batches = list(db.scalars(select(MedicineBatch)).all())
        expired_batches_by_pair: Dict[Tuple[int, int], int] = defaultdict(int)
        near_expiry_units_by_med: Dict[int, int] = defaultdict(int)
        for b in batches:
            days_left, status_label = ExpiryService.classify_expiry(b.expiry_date, ref_date)
            if status_label == "Expired":
                expired_batches_by_pair[(b.facility_id, b.medicine_id)] += 1
            elif days_left is not None and 0 <= days_left <= 60 and b.quantity > 0:
                near_expiry_units_by_med[b.medicine_id] += b.quantity

        recommendations: List[ProcurementRecommendationItem] = []
        total_redistribution_offset = 0

        for pred in pred_result.predictions:
            adc = pred.average_daily_consumption
            target_stock = (
                max(pred.minimum_stock_level, ceil(adc * coverage_days))
                if adc > 0
                else pred.minimum_stock_level
            )
            gross_shortfall = max(0, target_stock - pred.available_quantity)

            # Include items with shortage risk or below target stock
            if gross_shortfall == 0 and pred.risk_level not in {"Critical", "High"}:
                continue

            red_match = red_by_target.get((pred.facility_id, pred.medicine_id))
            red_offset = red_match.recommended_transfer_quantity if red_match else 0
            pending_qty = open_qty_by_pair.get((pred.facility_id, pred.medicine_id), 0)
            active_order_id = active_order_id_by_pair.get((pred.facility_id, pred.medicine_id))

            net_reorder = max(0, gross_shortfall - red_offset - pending_qty)
            total_redistribution_offset += min(gross_shortfall, red_offset)

            if net_reorder == 0:
                rec_priority: ReorderPriority = "Low"
            elif pred.risk_level == "Critical":
                rec_priority = "Critical"
            elif pred.risk_level == "High":
                rec_priority = "High"
            elif pred.risk_level == "Medium":
                rec_priority = "Medium"
            else:
                rec_priority = "Low"

            sup_match = matched_supplier_by_med.get(pred.medicine_id)
            if sup_match is not None:
                sup_id, sup_name, hist_count = sup_match
                sup_note = f"Matched via {hist_count} historical procurement order(s) in SQLite."
            else:
                sup_id, sup_name = None, None
                sup_note = "No prior supplier order history recorded for this medicine; choose from registered suppliers."

            expired_cnt = expired_batches_by_pair.get((pred.facility_id, pred.medicine_id), 0)
            near_exp_med_units = near_expiry_units_by_med.get(pred.medicine_id, 0)

            explanation_parts = [
                f"{pred.facility_name} holds {pred.available_quantity} {pred.unit}s against a {coverage_days}-day target of {target_stock} {pred.unit}s (min threshold {pred.minimum_stock_level})."
            ]
            if red_offset > 0 and red_match:
                explanation_parts.append(
                    f"Safe redistribution from {red_match.donor_facility_name} can cover {red_offset} {pred.unit}s."
                )
            if pending_qty > 0:
                explanation_parts.append(
                    f"Active procurement order (#PO-{active_order_id}) already covers {pending_qty} incoming {pred.unit}s."
                )
            if net_reorder > 0:
                explanation_parts.append(
                    f"Recommended net external order: {net_reorder} {pred.unit}s ({rec_priority} priority)."
                )
            else:
                explanation_parts.append(
                    "No external order required right now; shortfall is offset by redistribution and/or incoming orders."
                )
            if expired_cnt > 0:
                explanation_parts.append(
                    f"Excluded {expired_cnt} expired batch(es) from usable stock."
                )
            if near_exp_med_units > 0:
                explanation_parts.append(
                    f"Note: {near_exp_med_units} near-expiry {pred.unit}s exist elsewhere in the network."
                )

            formula = (
                f"Target = max(min={pred.minimum_stock_level}, ceil({adc:.2f} x {coverage_days}d)) = {target_stock}; "
                f"Gross Shortfall = {gross_shortfall}; Net Reorder = max(0, {gross_shortfall} - {red_offset} red - {pending_qty} open) = {net_reorder}"
            )

            recommendations.append(
                ProcurementRecommendationItem(
                    facility_id=pred.facility_id,
                    facility_name=pred.facility_name,
                    medicine_id=pred.medicine_id,
                    medicine_name=pred.medicine_name,
                    generic_name=pred.generic_name,
                    category=pred.category,
                    unit=pred.unit,
                    available_quantity=pred.available_quantity,
                    minimum_stock_level=pred.minimum_stock_level,
                    average_daily_consumption=adc,
                    estimated_days_remaining=pred.estimated_days_remaining,
                    stockout_risk_level=pred.risk_level,
                    coverage_days=coverage_days,
                    target_stock_level=target_stock,
                    gross_shortfall_quantity=gross_shortfall,
                    redistribution_offset_quantity=red_offset,
                    redistribution_donor_facility=(
                        red_match.donor_facility_name if red_match else None
                    ),
                    pending_order_quantity=pending_qty,
                    existing_active_order_id=active_order_id,
                    recommended_reorder_quantity=net_reorder,
                    priority=rec_priority,
                    matched_supplier_id=sup_id,
                    matched_supplier_name=sup_name,
                    supplier_match_note=sup_note,
                    expired_batches_at_facility=expired_cnt,
                    near_expiry_network_units=near_exp_med_units,
                    estimated_cost=None,
                    price_data_available=False,
                    data_sufficiency=pred.data_sufficiency,
                    is_simulated_data=pred.is_simulated_data,
                    explanation=" ".join(explanation_parts),
                    formula_breakdown=formula,
                )
            )

        priority_rank = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
        recommendations.sort(
            key=lambda item: (
                priority_rank[item.priority],
                -item.recommended_reorder_quantity,
                item.facility_name,
            )
        )

        # Build summary across all orders & recommendations before filtering priority
        summary = ProcurementSummaryResponse(
            total_orders=len(orders),
            draft_pending_count=sum(
                1 for o in orders if o.order_status in {"draft", "pending"}
            ),
            ordered_count=sum(
                1 for o in orders if o.order_status in {"ordered", "approved", "in_transit"}
            ),
            partially_received_count=sum(
                1 for o in orders if o.order_status == "partially_received"
            ),
            received_count=sum(
                1 for o in orders if o.order_status in {"received", "delivered"}
            ),
            cancelled_count=sum(1 for o in orders if o.order_status == "cancelled"),
            recommended_count=sum(1 for r in recommendations if r.recommended_reorder_quantity > 0),
            critical_priority_count=sum(
                1 for r in recommendations if r.priority == "Critical" and r.recommended_reorder_quantity > 0
            ),
            high_priority_count=sum(
                1 for r in recommendations if r.priority == "High" and r.recommended_reorder_quantity > 0
            ),
            total_recommended_units=sum(r.recommended_reorder_quantity for r in recommendations),
            total_redistribution_offset_units=total_redistribution_offset,
            simulated_records_count=sum(1 for r in recommendations if r.is_simulated_data),
            price_data_available=False,
            cost_note=COST_UNAVAILABLE_NOTE,
            generated_at=now_utc,
        )

        if priority is not None:
            recommendations = [r for r in recommendations if r.priority == priority]

        return ProcurementRecommendationsResponse(
            summary=summary,
            recommendations=recommendations,
            suppliers=suppliers,
        )

    @staticmethod
    def get_summary(
        db: Session,
        coverage_days: int = 30,
        reference_date: Optional[date] = None,
    ) -> ProcurementSummaryResponse:
        return ProcurementService.get_recommendations(
            db=db,
            coverage_days=coverage_days,
            reference_date=reference_date,
        ).summary

    @staticmethod
    def get_insights(
        db: Session,
        coverage_days: int = 30,
        reference_date: Optional[date] = None,
    ) -> ProcurementInsightsResponse:
        ref_date = reference_date or date.today()
        now_utc = datetime.now(timezone.utc)
        rec_res = ProcurementService.get_recommendations(
            db=db,
            coverage_days=coverage_days,
            reference_date=ref_date,
        )
        expiry_res = ExpiryService.get_expiry_batches(db=db, reference_date=ref_date)
        cons_rows = list(
            db.scalars(
                select(StockConsumptionHistory).options(
                    joinedload(StockConsumptionHistory.medicine)
                )
            ).all()
        )

        insights: List[CalculatedInsightItem] = []

        # 1. Why top medicine should be reordered
        actionable = [r for r in rec_res.recommendations if r.recommended_reorder_quantity > 0]
        if actionable:
            top = actionable[0]
            insights.append(
                CalculatedInsightItem(
                    id="insight-reorder-driver",
                    category="reorder_driver",
                    title=f"Top Reorder Priority: {top.medicine_name} at {top.facility_name}",
                    severity="Critical" if top.priority == "Critical" else "High",
                    summary=top.explanation,
                    evidence=(
                        f"Available: {top.available_quantity} {top.unit}s · Target ({coverage_days}d): "
                        f"{top.target_stock_level} · Net Reorder: {top.recommended_reorder_quantity}"
                    ),
                    recommended_action=(
                        f"Create a {top.priority}-priority procurement order for {top.recommended_reorder_quantity} {top.unit}s."
                    ),
                    route="/procurement",
                )
            )

        # 2. Which facility needs procurement first
        fac_urgency: Dict[str, Tuple[int, int, int]] = defaultdict(lambda: (0, 0, 0))
        for r in actionable:
            crit, high, units = fac_urgency[r.facility_name]
            fac_urgency[r.facility_name] = (
                crit + (1 if r.priority == "Critical" else 0),
                high + (1 if r.priority == "High" else 0),
                units + r.recommended_reorder_quantity,
            )

        priority_facility_name: Optional[str] = None
        if fac_urgency:
            priority_facility_name, (crit_c, high_c, tot_u) = max(
                fac_urgency.items(), key=lambda kv: kv[1]
            )
            insights.append(
                CalculatedInsightItem(
                    id="insight-facility-priority",
                    category="facility_priority",
                    title=f"Facility Needing Procurement First: {priority_facility_name}",
                    severity="Critical" if crit_c > 0 else "High",
                    summary=(
                        f"{priority_facility_name} has the highest immediate replenishment urgency "
                        f"with {crit_c} Critical and {high_c} High priority shortfall(s) totaling {tot_u} net units."
                    ),
                    evidence=f"Critical items: {crit_c} · High items: {high_c} · Net units needed: {tot_u}",
                    recommended_action="Prioritize supplier dispatches and open purchase orders for this facility first.",
                    route="/facilities",
                )
            )

        # 3. Whether redistribution reduces purchase requirement
        offset_units = rec_res.summary.total_redistribution_offset_units
        if offset_units > 0:
            offset_items = [r for r in rec_res.recommendations if r.redistribution_offset_quantity > 0]
            insights.append(
                CalculatedInsightItem(
                    id="insight-redistribution-savings",
                    category="redistribution_savings",
                    title=f"Redistribution Offsets {offset_units} Units of External Procurement",
                    severity="Medium",
                    summary=(
                        f"Before placing external orders, {offset_units} units across {len(offset_items)} "
                        "shortage(s) can be safely transferred from surplus facilities in the network."
                    ),
                    evidence=", ".join(
                        f"{i.medicine_name} ({i.redistribution_offset_quantity} from {i.redistribution_donor_facility})"
                        for i in offset_items[:3]
                    ),
                    recommended_action="Execute recommended transfers in Smart Redistribution before finalizing external PO quantities.",
                    route="/redistribution",
                )
            )

        # 4. Recurring shortage patterns (medicines below min at >= 2 facilities OR >= 2 consumption logs + shortfall)
        shortage_fac_count: Dict[str, int] = defaultdict(int)
        for r in rec_res.recommendations:
            if r.gross_shortfall_quantity > 0:
                shortage_fac_count[r.medicine_name] += 1
        cons_count_by_med: Dict[str, int] = defaultdict(int)
        for c in cons_rows:
            if c.medicine:
                cons_count_by_med[c.medicine.medicine_name] += 1

        recurring_meds = sorted(
            [
                med
                for med, fac_cnt in shortage_fac_count.items()
                if fac_cnt >= 2 or cons_count_by_med.get(med, 0) >= 2
            ]
        )
        if recurring_meds:
            insights.append(
                CalculatedInsightItem(
                    id="insight-recurring-shortages",
                    category="recurring_shortage",
                    title=f"Recurring Shortage Pattern: {', '.join(recurring_meds[:3])}",
                    severity="High",
                    summary=(
                        f"{len(recurring_meds)} medicine(s) show repeated multi-facility deficits or high "
                        "dispensing velocity alongside low buffer coverage."
                    ),
                    evidence=", ".join(
                        f"{m} ({shortage_fac_count[m]} facility deficit(s), {cons_count_by_med[m]} consumption log(s))"
                        for m in recurring_meds[:4]
                    ),
                    recommended_action="Increase safety stock thresholds or establish scheduled recurring procurement contracts.",
                    route="/stockout-prediction",
                )
            )

        # 5. Waste-preventing procurement decisions (near-expiry stock exists for medicines also needing reorder)
        near_expiry_by_med: Dict[str, int] = defaultdict(int)
        for b in expiry_res.batches:
            if not b.is_expired and b.days_remaining is not None and b.days_remaining <= 60 and b.quantity > 0:
                near_expiry_by_med[b.medicine_name] += b.quantity

        overlap_waste = [
            (r.medicine_name, near_expiry_by_med[r.medicine_name], r.recommended_reorder_quantity)
            for r in rec_res.recommendations
            if near_expiry_by_med.get(r.medicine_name, 0) > 0
        ]
        if overlap_waste or near_expiry_by_med:
            top_med_name, top_near_qty = max(near_expiry_by_med.items(), key=lambda kv: kv[1])
            insights.append(
                CalculatedInsightItem(
                    id="insight-waste-prevention",
                    category="waste_prevention",
                    title=f"Waste-Aware Ordering: {top_near_qty} Near-Expiry Units of {top_med_name}",
                    severity="Medium",
                    summary=(
                        f"{top_near_qty} usable units of {top_med_name} expire within 60 days. "
                        "Aligning FEFO redistribution with procurement avoids over-ordering while stock is still usable."
                    ),
                    evidence=(
                        f"Near-expiry network batches (<=60d): "
                        + ", ".join(f"{k} ({v} units)" for k, v in list(near_expiry_by_med.items())[:3])
                    ),
                    recommended_action="Consume or transfer near-expiry batches first under FEFO before receiving new supplier shipments.",
                    route="/expiry-intelligence",
                )
            )

        return ProcurementInsightsResponse(
            methodology_disclaimer=INSIGHTS_DISCLAIMER,
            insights=insights,
            priority_facility_name=priority_facility_name,
            total_redistribution_offset_units=offset_units,
            recurring_shortage_medicines=recurring_meds,
            generated_at=now_utc,
        )
