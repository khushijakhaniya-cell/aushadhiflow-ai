"""
Explainable Stockout Prediction Service for AushadhiFlow AI.

Methodology & Formulas (Deterministic, Rule-Based — NOT a trained ML model):
1. Average Daily Consumption (ADC):
   Given historical consumption entries inside [today - lookback_days, today]:
   - If count == 0: ADC = 0.0 (data_sufficiency = "insufficient").
   - If count >= 1:
       observation_span_days = max(1, (today - earliest_log_date).days + 1), capped at lookback_days
       ADC = total_consumed_in_window / observation_span_days
   - Consumption trend compares the latest entry against the prior average when count >= 2
     ("rising" if > +15%, "easing" if < -15%, else "stable").

2. Estimated Days Remaining (DOR) & Expected Stockout Date:
   - If available_quantity <= 0: DOR = 0.0, expected_stockout_date = today.
   - Else if ADC > 0: DOR = round(available_quantity / ADC, 1),
       expected_stockout_date = today + round(DOR) days.
   - Else (ADC == 0 and available_quantity > 0): DOR = None, expected_stockout_date = None.

3. Risk Classification:
   - Critical: available <= 0, OR (DOR is not None and DOR <= 7.0),
               OR (minimum_stock_level > 0 and available < 0.5 * minimum_stock_level)
   - High:     Not Critical, AND ((DOR is not None and DOR <= 14.0)
               OR (minimum_stock_level > 0 and available < minimum_stock_level))
   - Medium:   Not Critical/High, AND ((DOR is not None and DOR <= 30.0)
               OR (minimum_stock_level > 0 and available < 1.25 * minimum_stock_level))
   - Low:      Otherwise.

4. Confidence Indicator:
   - High:   >= 4 consumption records spanning >= 3 distinct dates
   - Medium: 2 to 3 consumption records (or >= 4 on < 3 dates)
   - Low:    0 or 1 consumption record
"""

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from models.consumption import StockConsumptionHistory
from models.inventory import Inventory
from schemas.prediction import (
    ConfidenceLevel,
    DataSufficiency,
    RiskLevel,
    StockoutPredictionItem,
    StockoutPredictionListResponse,
    StockoutPredictionSummary,
    TrendDirection,
)

METHODOLOGY_NOTE = (
    "Predictions are computed deterministically from SQLite inventory balances, "
    "minimum stock thresholds, and historical consumption velocity "
    "(ADC = total_consumed / observation_days; DOR = available_quantity / ADC). "
    "Records with 0 or 1 consumption logs are flagged as limited-confidence."
)


class PredictionService:
    """Computes explainable stockout predictions from live SQLite inventory and consumption data."""

    @staticmethod
    def _compute_consumption_metrics(
        logs: List[StockConsumptionHistory],
        reference_date: date,
        lookback_days: int,
    ) -> Tuple[int, float, TrendDirection, ConfidenceLevel, DataSufficiency]:
        count = len(logs)
        if count == 0:
            return 0, 0.0, "insufficient_data", "Low", "insufficient"

        ordered = sorted(logs, key=lambda item: (item.consumption_date, item.consumption_id))
        total_consumed = sum(item.consumed_quantity for item in ordered)
        earliest_date = ordered[0].consumption_date
        raw_span = (reference_date - earliest_date).days + 1
        observation_span = max(1, min(lookback_days, raw_span))
        adc = round(total_consumed / observation_span, 2)

        distinct_dates = len({item.consumption_date for item in ordered})
        if count >= 4 and distinct_dates >= 3:
            confidence: ConfidenceLevel = "High"
            sufficiency: DataSufficiency = "sufficient"
        elif count >= 2:
            confidence = "Medium"
            sufficiency = "sufficient"
        else:
            confidence = "Low"
            sufficiency = "limited"

        if count < 2:
            trend: TrendDirection = "insufficient_data"
        else:
            latest_qty = ordered[-1].consumed_quantity
            prior_avg = sum(item.consumed_quantity for item in ordered[:-1]) / (count - 1)
            if prior_avg <= 0:
                trend = "stable"
            elif latest_qty > prior_avg * 1.15:
                trend = "rising"
            elif latest_qty < prior_avg * 0.85:
                trend = "easing"
            else:
                trend = "stable"

        return total_consumed, adc, trend, confidence, sufficiency

    @staticmethod
    def _classify_risk(
        available: int,
        min_stock: int,
        days_remaining: Optional[float],
        trend: TrendDirection,
    ) -> Tuple[RiskLevel, int]:
        # Determine categorical risk level
        if (
            available <= 0
            or (days_remaining is not None and days_remaining <= 7.0)
            or (min_stock > 0 and available < min_stock * 0.5)
        ):
            risk_level: RiskLevel = "Critical"
        elif (days_remaining is not None and days_remaining <= 14.0) or (
            min_stock > 0 and available < min_stock
        ):
            risk_level = "High"
        elif (days_remaining is not None and days_remaining <= 30.0) or (
            min_stock > 0 and available < min_stock * 1.25
        ):
            risk_level = "Medium"
        else:
            risk_level = "Low"

        # Compute transparent 0-100 risk score for ordering
        if available <= 0:
            depletion_pts = 60
        elif days_remaining is None:
            depletion_pts = 15
        elif days_remaining <= 7.0:
            depletion_pts = 60
        elif days_remaining <= 14.0:
            depletion_pts = 45
        elif days_remaining <= 30.0:
            depletion_pts = 25
        else:
            depletion_pts = 8

        if min_stock <= 0:
            buffer_pts = 0 if available > 0 else 40
        else:
            deficit_ratio = max(0.0, min(1.0, (min_stock - available) / min_stock))
            buffer_pts = round(deficit_ratio * 40)

        trend_adj = 5 if trend == "rising" and risk_level != "Low" else 0
        risk_score = max(0, min(100, depletion_pts + buffer_pts + trend_adj))
        return risk_level, risk_score

    @staticmethod
    def _build_explanation(
        available: int,
        min_stock: int,
        unit: str,
        adc: float,
        count: int,
        total_consumed: int,
        days_remaining: Optional[float],
        expected_date: Optional[date],
        risk_level: RiskLevel,
        sufficiency: DataSufficiency,
        surplus_facilities_count: int,
        surplus_units: int,
    ) -> Tuple[str, str, str]:
        if sufficiency == "insufficient":
            why = (
                f"No consumption logs recorded in the lookback window; stockout velocity cannot be "
                f"extrapolated. Current available stock ({available} {unit}s) is compared directly "
                f"against minimum threshold ({min_stock} {unit}s)."
            )
            formula = f"ADC = 0 (0 logs); Buffer ratio = {available}/{min_stock if min_stock > 0 else 'N/A'}"
        else:
            days_txt = f"{days_remaining:.1f} days" if days_remaining is not None else "N/A"
            date_txt = expected_date.isoformat() if expected_date is not None else "N/A"
            threshold_note = (
                "below minimum threshold"
                if available < min_stock
                else "at or above minimum threshold"
            )
            why = (
                f"Available stock ({available} {unit}s) is {threshold_note} ({min_stock} {unit}s). "
                f"Average daily consumption is {adc:.2f} {unit}s/day across {count} log(s) "
                f"({total_consumed} {unit}s consumed), leaving ~{days_txt} of cover "
                f"(estimated stockout: {date_txt})."
            )
            formula = (
                f"ADC = {total_consumed} units / observation span = {adc:.2f}/day; "
                f"DOR = {available} / {adc:.2f} = {days_txt}"
            )

        if risk_level in {"Critical", "High"}:
            if surplus_facilities_count > 0 and surplus_units > 0:
                action = (
                    f"Urgent: Check Smart Redistribution ({surplus_units} surplus {unit}s available "
                    f"across {surplus_facilities_count} facility/facilities) and initiate "
                    f"expedited procurement replenishment."
                )
            else:
                action = (
                    "Urgent: Initiate supplier procurement order immediately and prioritize "
                    "clinical rationing / buffer review."
                )
            if sufficiency != "sufficient":
                action += " Record daily dispensing logs to improve forecast confidence."
        elif risk_level == "Medium":
            if surplus_facilities_count > 0 and surplus_units > 0:
                action = (
                    f"Monitor consumption velocity closely; consider preventive redistribution "
                    f"({surplus_units} surplus {unit}s in network) or schedule standard replenishment."
                )
            else:
                action = "Schedule routine procurement replenishment before stock crosses minimum threshold."
        else:
            if sufficiency == "insufficient":
                action = (
                    "Stock is above minimum threshold, but consumption history is missing. "
                    "Log dispensing activity to enable time-based forecasting."
                )
            else:
                action = "Stock coverage is healthy. Continue standard FEFO monitoring."

        return why, action, formula

    @staticmethod
    def _evaluate_record(
        inv: Inventory,
        logs: List[StockConsumptionHistory],
        surplus_by_medicine: Dict[int, List[Tuple[int, int]]],
        reference_date: date,
        lookback_days: int,
        now_utc: datetime,
    ) -> StockoutPredictionItem:
        facility = inv.facility
        medicine = inv.medicine
        assert facility is not None and medicine is not None

        total_consumed, adc, trend, confidence, sufficiency = (
            PredictionService._compute_consumption_metrics(logs, reference_date, lookback_days)
        )

        if inv.available_quantity <= 0:
            days_remaining: Optional[float] = 0.0
            expected_date: Optional[date] = reference_date
        elif adc > 0:
            days_remaining = round(inv.available_quantity / adc, 1)
            expected_date = reference_date + timedelta(days=int(round(days_remaining)))
        else:
            days_remaining = None
            expected_date = None

        risk_level, risk_score = PredictionService._classify_risk(
            available=inv.available_quantity,
            min_stock=medicine.minimum_stock_level,
            days_remaining=days_remaining,
            trend=trend,
        )

        other_surplus = [
            (fac_id, surplus_qty)
            for fac_id, surplus_qty in surplus_by_medicine.get(inv.medicine_id, [])
            if fac_id != inv.facility_id and surplus_qty > 0
        ]
        surplus_fac_count = len(other_surplus)
        surplus_units = sum(qty for _, qty in other_surplus)

        why, action, formula = PredictionService._build_explanation(
            available=inv.available_quantity,
            min_stock=medicine.minimum_stock_level,
            unit=medicine.unit,
            adc=adc,
            count=len(logs),
            total_consumed=total_consumed,
            days_remaining=days_remaining,
            expected_date=expected_date,
            risk_level=risk_level,
            sufficiency=sufficiency,
            surplus_facilities_count=surplus_fac_count,
            surplus_units=surplus_units,
        )

        is_simulated = "(Demo)" in facility.facility_name

        return StockoutPredictionItem(
            inventory_id=inv.inventory_id,
            facility_id=facility.facility_id,
            facility_name=facility.facility_name,
            facility_type=facility.facility_type,
            location=facility.location,
            medicine_id=medicine.medicine_id,
            medicine_name=medicine.medicine_name,
            generic_name=medicine.generic_name,
            category=medicine.category,
            unit=medicine.unit,
            available_quantity=inv.available_quantity,
            reserved_quantity=inv.reserved_quantity,
            minimum_stock_level=medicine.minimum_stock_level,
            lookback_days=lookback_days,
            consumption_records_count=len(logs),
            total_consumed_in_window=total_consumed,
            average_daily_consumption=adc,
            consumption_trend=trend,
            estimated_days_remaining=days_remaining,
            expected_stockout_date=expected_date,
            risk_score=risk_score,
            risk_level=risk_level,
            confidence_level=confidence,
            data_sufficiency=sufficiency,
            is_simulated_data=is_simulated,
            surplus_facilities_count=surplus_fac_count,
            surplus_units_available=surplus_units,
            why_at_risk=why,
            recommended_action=action,
            formula_breakdown=formula,
            generated_at=now_utc,
        )

    @staticmethod
    def _load_surplus_map(db: Session) -> Dict[int, List[Tuple[int, int]]]:
        all_items = list(
            db.scalars(select(Inventory).options(joinedload(Inventory.medicine))).all()
        )
        surplus_map: Dict[int, List[Tuple[int, int]]] = defaultdict(list)
        for item in all_items:
            if item.medicine is None:
                continue
            surplus = item.available_quantity - item.medicine.minimum_stock_level
            if surplus > 0:
                surplus_map[item.medicine_id].append((item.facility_id, surplus))
        return surplus_map

    @staticmethod
    def _build_summary(
        items: List[StockoutPredictionItem],
        lookback_days: int,
        now_utc: datetime,
    ) -> StockoutPredictionSummary:
        critical = sum(1 for i in items if i.risk_level == "Critical")
        high = sum(1 for i in items if i.risk_level == "High")
        medium = sum(1 for i in items if i.risk_level == "Medium")
        low = sum(1 for i in items if i.risk_level == "Low")
        insufficient = sum(1 for i in items if i.data_sufficiency == "insufficient")
        limited = sum(1 for i in items if i.data_sufficiency == "limited")
        simulated = sum(1 for i in items if i.is_simulated_data)

        dor_values = [
            i.estimated_days_remaining for i in items if i.estimated_days_remaining is not None
        ]
        avg_dor = round(sum(dor_values) / len(dor_values), 1) if dor_values else None

        return StockoutPredictionSummary(
            total_analyzed=len(items),
            critical_count=critical,
            high_count=high,
            medium_count=medium,
            low_count=low,
            insufficient_data_count=insufficient,
            limited_data_count=limited,
            simulated_records_count=simulated,
            average_days_remaining=avg_dor,
            lookback_days=lookback_days,
            methodology_note=METHODOLOGY_NOTE,
            generated_at=now_utc,
        )

    @staticmethod
    def get_stockout_predictions(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
        risk_level: Optional[str] = None,
        lookback_days: int = 30,
        reference_date: Optional[date] = None,
    ) -> StockoutPredictionListResponse:
        ref_date = reference_date or date.today()
        now_utc = datetime.now(timezone.utc)
        cutoff = ref_date - timedelta(days=lookback_days)

        inv_stmt = (
            select(Inventory)
            .options(joinedload(Inventory.facility), joinedload(Inventory.medicine))
            .order_by(Inventory.inventory_id)
        )
        if facility_id is not None:
            inv_stmt = inv_stmt.where(Inventory.facility_id == facility_id)
        if medicine_id is not None:
            inv_stmt = inv_stmt.where(Inventory.medicine_id == medicine_id)

        inventories = list(db.scalars(inv_stmt).all())

        cons_stmt = select(StockConsumptionHistory).where(
            StockConsumptionHistory.consumption_date >= cutoff,
            StockConsumptionHistory.consumption_date <= ref_date,
        )
        if facility_id is not None:
            cons_stmt = cons_stmt.where(StockConsumptionHistory.facility_id == facility_id)
        if medicine_id is not None:
            cons_stmt = cons_stmt.where(StockConsumptionHistory.medicine_id == medicine_id)

        logs = list(db.scalars(cons_stmt).all())
        logs_by_pair: Dict[Tuple[int, int], List[StockConsumptionHistory]] = defaultdict(list)
        for log in logs:
            logs_by_pair[(log.facility_id, log.medicine_id)].append(log)

        surplus_map = PredictionService._load_surplus_map(db)

        all_predictions = [
            PredictionService._evaluate_record(
                inv=inv,
                logs=logs_by_pair.get((inv.facility_id, inv.medicine_id), []),
                surplus_by_medicine=surplus_map,
                reference_date=ref_date,
                lookback_days=lookback_days,
                now_utc=now_utc,
            )
            for inv in inventories
            if inv.facility is not None and inv.medicine is not None
        ]

        # Summary reflects full analyzed scope (for facility/medicine filter) before risk filter
        summary = PredictionService._build_summary(all_predictions, lookback_days, now_utc)

        filtered = all_predictions
        if risk_level:
            filtered = [p for p in all_predictions if p.risk_level.lower() == risk_level.lower()]

        filtered.sort(
            key=lambda p: (
                -p.risk_score,
                p.estimated_days_remaining if p.estimated_days_remaining is not None else 9999.0,
                p.facility_name,
            )
        )

        return StockoutPredictionListResponse(summary=summary, predictions=filtered)

    @staticmethod
    def get_prediction_by_inventory(
        db: Session,
        inventory_id: int,
        lookback_days: int = 30,
        reference_date: Optional[date] = None,
    ) -> StockoutPredictionItem:
        inv = db.scalar(
            select(Inventory)
            .options(joinedload(Inventory.facility), joinedload(Inventory.medicine))
            .where(Inventory.inventory_id == inventory_id)
        )
        if inv is None or inv.facility is None or inv.medicine is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Inventory record with id {inventory_id} was not found.",
            )

        ref_date = reference_date or date.today()
        now_utc = datetime.now(timezone.utc)
        cutoff = ref_date - timedelta(days=lookback_days)

        logs = list(
            db.scalars(
                select(StockConsumptionHistory).where(
                    StockConsumptionHistory.facility_id == inv.facility_id,
                    StockConsumptionHistory.medicine_id == inv.medicine_id,
                    StockConsumptionHistory.consumption_date >= cutoff,
                    StockConsumptionHistory.consumption_date <= ref_date,
                )
            ).all()
        )
        surplus_map = PredictionService._load_surplus_map(db)

        return PredictionService._evaluate_record(
            inv=inv,
            logs=logs,
            surplus_by_medicine=surplus_map,
            reference_date=ref_date,
            lookback_days=lookback_days,
            now_utc=now_utc,
        )

    @staticmethod
    def get_prediction_summary(
        db: Session,
        lookback_days: int = 30,
        reference_date: Optional[date] = None,
    ) -> StockoutPredictionSummary:
        response = PredictionService.get_stockout_predictions(
            db=db,
            lookback_days=lookback_days,
            reference_date=reference_date,
        )
        return response.summary
