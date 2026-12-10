"""
Isolated Crisis Simulation & Advanced Analytics Service for AushadhiFlow AI.

SAFETY GUARANTEE:
- Strictly read-only against SQLite. Never creates, updates, or deletes
  Inventory, MedicineBatch, ProcurementRecord, or RedistributionRecord rows.
- All outputs are ephemeral, in-memory projections explicitly labelled as
  SIMULATED outcomes.
"""

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from math import ceil
from typing import Dict, List, Optional, Tuple
from uuid import uuid4
from sqlalchemy import select, text
from sqlalchemy.orm import Session, joinedload

from models.batch import MedicineBatch
from models.consumption import StockConsumptionHistory
from models.facility import HealthcareFacility
from models.inventory import Inventory
from models.medicine import Medicine
from models.procurement import ProcurementRecord
from schemas.simulator import (
    AnalyticsOverviewResponse,
    CategoryHealthPoint,
    ConsumptionTrendPoint,
    CrisisImpactSummary,
    CrisisScenarioPreset,
    CrisisSimulationRequest,
    CrisisSimulationResponse,
    FacilityComparisonPoint,
    RiskDistributionPoint,
    SimulationAffectedFacility,
    SimulationDonorMatch,
    SimulationProjectionPoint,
    SimulationWorkflowStep,
    SimulatorHealthResponse,
)
from services.expiry_service import ExpiryService
from services.prediction_service import PredictionService
from services.procurement_service import ACTIVE_ORDER_STATUSES, ProcurementService
from services.redistribution_service import RedistributionService
from services.validators import require_facility, require_medicine

SIMULATION_DISCLAIMER = (
    "SIMULATED OUTCOME ONLY: Calculations ran in memory against read-only SQLite baselines. "
    "No live inventory, redistribution, or procurement records were modified, and no intervention has been executed."
)

PRESET_SCENARIOS: List[CrisisScenarioPreset] = [
    CrisisScenarioPreset(
        scenario_id="disease_outbreak",
        title="Sudden Disease Outbreak",
        description="Rapid infectious surge doubling daily antibiotic/essential consumption across emergency wards.",
        default_demand_increase_pct=120.0,
        default_duration_days=14,
        default_supply_disruption="none",
        severity_tag="Critical",
    ),
    CrisisScenarioPreset(
        scenario_id="seasonal_surge",
        title="Seasonal Demand Surge",
        description="Sustained +60% outpatient utilization over 3 weeks due to seasonal respiratory or vector-borne illness.",
        default_demand_increase_pct=60.0,
        default_duration_days=21,
        default_supply_disruption="none",
        severity_tag="Moderate",
    ),
    CrisisScenarioPreset(
        scenario_id="supplier_disruption",
        title="Supplier Delivery Disruption",
        description="External vendor halt blocking incoming purchase orders alongside +30% buffer strain over 30 days.",
        default_demand_increase_pct=30.0,
        default_duration_days=30,
        default_supply_disruption="supplier_halt",
        severity_tag="High",
    ),
    CrisisScenarioPreset(
        scenario_id="emergency_shortage",
        title="Emergency Facility Shortage",
        description="Acute local emergency causing +150% demand spike and delayed vendor replenishment over 10 days.",
        default_demand_increase_pct=150.0,
        default_duration_days=10,
        default_supply_disruption="supplier_delay",
        severity_tag="Critical",
    ),
]


class SimulatorService:
    """Read-only, in-memory crisis simulation and historical analytics engine."""

    @staticmethod
    def get_scenarios() -> List[CrisisScenarioPreset]:
        return PRESET_SCENARIOS

    @staticmethod
    def get_health(db: Session) -> SimulatorHealthResponse:
        db_ok = True
        try:
            db.execute(text("SELECT 1"))
        except Exception:
            db_ok = False
        return SimulatorHealthResponse(
            status="operational" if db_ok else "degraded",
            isolation_mode="read_only_in_memory",
            presets_available=len(PRESET_SCENARIOS),
            database_connected=db_ok,
            timestamp=datetime.now(timezone.utc),
        )

    @staticmethod
    def run_simulation(
        db: Session,
        payload: CrisisSimulationRequest,
        reference_date: Optional[date] = None,
    ) -> CrisisSimulationResponse:
        ref_date = reference_date or date.today()
        now_utc = datetime.now(timezone.utc)

        medicine = require_medicine(db, payload.medicine_id)
        target_facility: Optional[HealthcareFacility] = None
        if payload.facility_id is not None:
            target_facility = require_facility(db, payload.facility_id)

        preset_map = {p.scenario_id: p for p in PRESET_SCENARIOS}
        preset = preset_map.get(payload.scenario_id or "")
        scenario_title = preset.title if preset else "Custom Crisis Scenario"

        # Read-only snapshot of inventories, consumption, batches, and open POs for medicine_id
        inventories = list(
            db.scalars(
                select(Inventory)
                .options(joinedload(Inventory.facility))
                .where(Inventory.medicine_id == payload.medicine_id)
            ).all()
        )
        inv_by_fac: Dict[int, Inventory] = {inv.facility_id: inv for inv in inventories}

        cutoff = ref_date - timedelta(days=30)
        logs = list(
            db.scalars(
                select(StockConsumptionHistory).where(
                    StockConsumptionHistory.medicine_id == payload.medicine_id,
                    StockConsumptionHistory.consumption_date >= cutoff,
                    StockConsumptionHistory.consumption_date <= ref_date,
                )
            ).all()
        )
        logs_by_fac: Dict[int, List[StockConsumptionHistory]] = defaultdict(list)
        for log in logs:
            logs_by_fac[log.facility_id].append(log)

        # Network average ADC fallback if a target facility lacks consumption history
        fac_adcs: Dict[int, float] = {}
        for fid, f_logs in logs_by_fac.items():
            _, adc, _, _, _ = PredictionService._compute_consumption_metrics(
                f_logs, ref_date, 30
            )
            if adc > 0:
                fac_adcs[fid] = adc
        network_avg_adc = (
            round(sum(fac_adcs.values()) / len(fac_adcs), 2) if fac_adcs else 0.0
        )

        # Open procurement orders for this medicine
        open_orders = list(
            db.scalars(
                select(ProcurementRecord)
                .options(joinedload(ProcurementRecord.receipts))
                .where(
                    ProcurementRecord.medicine_id == payload.medicine_id,
                    ProcurementRecord.order_status.in_(list(ACTIVE_ORDER_STATUSES)),
                )
            )
            .unique()
            .all()
        )
        open_po_by_fac: Dict[int, int] = defaultdict(int)
        for order in open_orders:
            rem = max(0, order.ordered_quantity - ProcurementService._received_total(order))
            open_po_by_fac[order.facility_id] += rem

        # Batches at all facilities for this medicine (for donor FEFO & expired exclusion)
        batches = list(
            db.scalars(
                select(MedicineBatch).where(MedicineBatch.medicine_id == payload.medicine_id)
            ).all()
        )
        batches_by_fac: Dict[int, List[MedicineBatch]] = defaultdict(list)
        for b in batches:
            batches_by_fac[b.facility_id].append(b)

        # Determine target affected facilities
        if target_facility is not None:
            target_facilities = [target_facility]
            scope_label = f"{target_facility.facility_name}"
        else:
            target_facilities = [
                inv.facility for inv in inventories if inv.facility is not None
            ]
            if not target_facilities:
                target_facilities = list(
                    db.scalars(
                        select(HealthcareFacility).order_by(HealthcareFacility.facility_id)
                    ).all()
                )[:3]
            scope_label = f"Network-Wide ({len(target_facilities)} facility/facilities)"

        multiplier = 1.0 + (payload.demand_increase_pct / 100.0)
        warnings: List[str] = []
        blocked_po_units = 0
        affected_rows: List[SimulationAffectedFacility] = []
        fallback_used_count = 0

        for fac in target_facilities:
            inv = inv_by_fac.get(fac.facility_id)
            initial_stock = inv.available_quantity if inv else 0

            if fac.facility_id in fac_adcs:
                base_adc = fac_adcs[fac.facility_id]
                base_source = "historical_consumption"
            elif network_avg_adc > 0:
                base_adc = network_avg_adc
                base_source = "network_average_fallback"
                fallback_used_count += 1
            else:
                base_adc = max(1.0, round(medicine.minimum_stock_level / 30.0, 2))
                base_source = "minimum_stock_fallback"
                fallback_used_count += 1

            proj_daily = round(base_adc * multiplier, 2)
            proj_total_demand = ceil(proj_daily * payload.crisis_duration_days)

            fac_open_po = open_po_by_fac.get(fac.facility_id, 0)
            if payload.supply_disruption == "none":
                effective_stock = initial_stock + fac_open_po
            else:
                effective_stock = initial_stock
                blocked_po_units += fac_open_po

            days_until_out = (
                0.0
                if initial_stock <= 0
                else round(initial_stock / proj_daily, 1)
                if proj_daily > 0
                else None
            )
            stockout_dt = (
                ref_date + timedelta(days=int(round(days_until_out)))
                if days_until_out is not None
                else None
            )
            shortage = max(0, proj_total_demand - effective_stock)

            affected_rows.append(
                SimulationAffectedFacility(
                    facility_id=fac.facility_id,
                    facility_name=fac.facility_name,
                    facility_type=fac.facility_type,
                    initial_stock=initial_stock,
                    minimum_stock_level=medicine.minimum_stock_level,
                    baseline_daily_consumption=base_adc,
                    projected_daily_demand=proj_daily,
                    projected_total_demand=proj_total_demand,
                    days_until_stockout_without_intervention=days_until_out,
                    estimated_stockout_date=stockout_dt,
                    projected_shortage_without_intervention=shortage,
                    recommended_redistribution_in=0,
                    remaining_shortage_after_redistribution=shortage,
                    additional_procurement_needed=shortage,
                    baseline_source=base_source,  # type: ignore[arg-type]
                    protected_by_redistribution=(shortage == 0),
                )
            )

        if fallback_used_count > 0:
            warnings.append(
                f"{fallback_used_count} facility/facilities lacked direct consumption logs for "
                f"{medicine.medicine_name}; baseline demand used network average or minimum-threshold fallback."
            )
        if blocked_po_units > 0:
            warnings.append(
                f"Supply disruption ({payload.supply_disruption.replace('_', ' ')}) delayed/blocked "
                f"{blocked_po_units} incoming open PO {medicine.unit}(s) during the {payload.crisis_duration_days}-day window."
            )

        # Build isolated in-memory donor pool (excluding affected facilities that have shortages)
        shortage_fac_ids = {
            row.facility_id
            for row in affected_rows
            if row.projected_shortage_without_intervention > 0
        }

        donor_pool: List[dict] = []
        expired_excluded_donors = 0
        for inv in inventories:
            if inv.facility is None or inv.facility_id in shortage_fac_ids:
                continue
            # Also if target_facility was selected, exclude target itself
            if target_facility is not None and inv.facility_id == target_facility.facility_id:
                continue

            safe_surplus = inv.available_quantity - medicine.minimum_stock_level
            if safe_surplus <= 0:
                continue

            fac_batches = batches_by_fac.get(inv.facility_id, [])
            valid_batches: List[Tuple[MedicineBatch, int]] = []
            for b in fac_batches:
                days_left, label = ExpiryService.classify_expiry(b.expiry_date, ref_date)
                if days_left is not None and label != "Expired" and b.quantity > 0:
                    valid_batches.append((b, days_left))

            if fac_batches and not valid_batches:
                expired_excluded_donors += 1
                continue

            valid_batches.sort(key=lambda pair: (pair[0].expiry_date, pair[0].batch_id))
            lead_batch = valid_batches[0] if valid_batches else None
            valid_total = sum(b.quantity for b, _ in valid_batches)
            usable_surplus = min(safe_surplus, valid_total) if valid_batches else safe_surplus
            if usable_surplus <= 0:
                continue

            donor_pool.append(
                {
                    "facility_id": inv.facility_id,
                    "facility_name": inv.facility.facility_name,
                    "initial_stock": inv.available_quantity,
                    "remaining_surplus": usable_surplus,
                    "lead_batch": lead_batch,
                    "fefo_urgency": max(0, 120 - lead_batch[1]) if lead_batch else 0,
                }
            )

        if expired_excluded_donors > 0:
            warnings.append(
                f"Excluded {expired_excluded_donors} potential donor facility/facilities whose tracked batches are expired."
            )

        # Rank donors by FEFO urgency then surplus size
        donor_pool.sort(key=lambda d: (d["fefo_urgency"], d["remaining_surplus"]), reverse=True)

        donor_matches: List[SimulationDonorMatch] = []
        # Allocate donors greedily to highest-shortage affected facilities in memory
        affected_rows.sort(
            key=lambda r: r.projected_shortage_without_intervention,
            reverse=True,
        )

        for row in affected_rows:
            need = row.projected_shortage_without_intervention
            if need <= 0:
                continue

            allocated_total = 0
            for donor in donor_pool:
                if donor["remaining_surplus"] <= 0 or need <= 0:
                    continue
                alloc = min(need, donor["remaining_surplus"])
                donor["remaining_surplus"] -= alloc
                need -= alloc
                allocated_total += alloc

                lead_b = donor["lead_batch"]
                donor_matches.append(
                    SimulationDonorMatch(
                        donor_facility_id=donor["facility_id"],
                        donor_facility_name=donor["facility_name"],
                        receiver_facility_id=row.facility_id,
                        receiver_facility_name=row.facility_name,
                        donor_initial_stock=donor["initial_stock"],
                        donor_minimum_stock=medicine.minimum_stock_level,
                        donor_safe_surplus=donor["initial_stock"] - medicine.minimum_stock_level,
                        allocated_transfer_quantity=alloc,
                        donor_stock_after_transfer=donor["initial_stock"] - alloc,
                        fefo_batch_number=lead_b[0].batch_number if lead_b else None,
                        fefo_expiry_date=lead_b[0].expiry_date if lead_b else None,
                        fefo_days_remaining=lead_b[1] if lead_b else None,
                        explanation=(
                            f"Allocated {alloc} {medicine.unit}(s) from {donor['facility_name']} "
                            f"while preserving its {medicine.minimum_stock_level}-unit minimum buffer"
                            + (
                                f" (FEFO lot {lead_b[0].batch_number}, {lead_b[1]}d remaining)."
                                if lead_b
                                else "."
                            )
                        ),
                    )
                )

            row.recommended_redistribution_in = allocated_total
            row.remaining_shortage_after_redistribution = need
            row.additional_procurement_needed = need
            row.protected_by_redistribution = need == 0

        # Aggregate impact summary
        total_initial = sum(r.initial_stock for r in affected_rows)
        total_base_adc = round(sum(r.baseline_daily_consumption for r in affected_rows), 2)
        total_proj_daily = round(sum(r.projected_daily_demand for r in affected_rows), 2)
        total_proj_demand = sum(r.projected_total_demand for r in affected_rows)
        total_shortage_no_int = sum(r.projected_shortage_without_intervention for r in affected_rows)
        total_redistribution = sum(r.recommended_redistribution_in for r in affected_rows)
        total_remaining_shortage = sum(
            r.remaining_shortage_after_redistribution for r in affected_rows
        )
        total_procurement_needed = sum(r.additional_procurement_needed for r in affected_rows)

        red_cov_pct = (
            round((total_redistribution / total_shortage_no_int) * 100.0, 1)
            if total_shortage_no_int > 0
            else 100.0
        )
        # Full response eliminates redistribution + procurement gap (unless supplier_halt warns of sourcing lead time)
        risk_reduction_pct = (
            round(
                ((total_redistribution + total_procurement_needed) / total_shortage_no_int) * 100.0,
                1,
            )
            if total_shortage_no_int > 0
            else 100.0
        )
        if payload.supply_disruption == "supplier_halt" and total_procurement_needed > 0:
            # With supplier halt, immediate risk reduction reflects redistribution coverage until emergency alternate vendor activates
            risk_reduction_pct = red_cov_pct
            warnings.append(
                f"No safe donor fully covers the remaining {total_remaining_shortage} {medicine.unit}(s) and primary supplier delivery is halted — emergency alternate-vendor procurement is required."
            )
        elif total_shortage_no_int > 0 and total_redistribution == 0:
            warnings.append(
                "No safe donor match found above minimum stock thresholds; full shortage requires external procurement fallback."
            )

        stockout_dates = [r.estimated_stockout_date for r in affected_rows if r.estimated_stockout_date]
        earliest_out = min(stockout_dates) if stockout_dates else None

        facilities_protected = sum(
            1
            for r in affected_rows
            if r.projected_shortage_without_intervention > 0 and r.protected_by_redistribution
        )

        # Build projection timeline (Day 0 .. crisis_duration_days)
        timeline: List[SimulationProjectionPoint] = []
        step = 1 if payload.crisis_duration_days <= 15 else max(1, payload.crisis_duration_days // 10)
        days_to_plot = sorted(
            set(list(range(0, payload.crisis_duration_days + 1, step)) + [payload.crisis_duration_days])
        )
        for d in days_to_plot:
            cum_demand = ceil(total_proj_daily * d)
            stock_no_int = max(0, total_initial - cum_demand)
            # Simulated redistribution arrives by Day 2; procurement fallback arrives mid-window (Day 4 or half-duration)
            red_arrived = total_redistribution if d >= min(2, payload.crisis_duration_days) else 0
            proc_day = max(3, payload.crisis_duration_days // 2)
            proc_arrived = (
                total_procurement_needed
                if (d >= proc_day and payload.supply_disruption != "supplier_halt")
                else 0
            )
            stock_with_red = max(0, total_initial + red_arrived - cum_demand)
            stock_with_full = max(0, total_initial + red_arrived + proc_arrived - cum_demand)

            timeline.append(
                SimulationProjectionPoint(
                    day=d,
                    label=f"Day {d}",
                    stock_without_intervention=stock_no_int,
                    stock_with_redistribution=stock_with_red,
                    stock_with_full_response=stock_with_full,
                    cumulative_demand=cum_demand,
                )
            )

        # Crisis workflow steps
        workflow_steps = [
            SimulationWorkflowStep(
                step_number=1,
                stage="Crisis Detection",
                title="Demand Shock & Disruption Applied",
                status="alert",
                detail=(
                    f"+{payload.demand_increase_pct:.0f}% demand over {payload.crisis_duration_days} days "
                    f"({total_proj_daily:.1f} {medicine.unit}s/day projected across {len(affected_rows)} facility/facilities)."
                ),
            ),
            SimulationWorkflowStep(
                step_number=2,
                stage="Risk Analysis",
                title="Stock Depletion & Shortage Forecast",
                status="alert" if total_shortage_no_int > 0 else "completed",
                detail=(
                    f"Initial usable stock: {total_initial} {medicine.unit}s. "
                    f"Projected unmitigated shortage: {total_shortage_no_int} {medicine.unit}s."
                ),
            ),
            SimulationWorkflowStep(
                step_number=3,
                stage="Donor Identification",
                title="FEFO & Surplus Screening",
                status="completed" if donor_matches else "fallback_needed",
                detail=(
                    f"Found {len(donor_matches)} donor allocation(s) preserving minimum thresholds and excluding expired batches."
                    if donor_matches
                    else "No donor facility holds valid non-expired surplus above its minimum stock threshold."
                ),
            ),
            SimulationWorkflowStep(
                step_number=4,
                stage="Redistribution Proposal",
                title="Simulated Network Transfer",
                status="completed" if total_redistribution > 0 else "fallback_needed",
                detail=(
                    f"Simulated redistribution supplies {total_redistribution} {medicine.unit}(s) "
                    f"({red_cov_pct}% of crisis shortfall)."
                ),
            ),
            SimulationWorkflowStep(
                step_number=5,
                stage="Procurement Fallback",
                title="External Replenishment Requirement",
                status="fallback_needed" if total_procurement_needed > 0 else "completed",
                detail=(
                    f"Additional {total_procurement_needed} {medicine.unit}(s) required via procurement."
                    if total_procurement_needed > 0
                    else "No external procurement needed; redistribution covers the simulated shortfall."
                ),
            ),
            SimulationWorkflowStep(
                step_number=6,
                stage="Impact Analysis",
                title="Projected Crisis Outcome",
                status="completed",
                detail=(
                    f"Estimated {risk_reduction_pct}% shortage risk reduction; "
                    f"{facilities_protected} of {len(affected_rows)} facility/facilities fully protected by redistribution."
                ),
            ),
        ]

        return CrisisSimulationResponse(
            simulation_id=f"SIM-{uuid4().hex[:8].upper()}",
            scenario_id=payload.scenario_id or "custom",
            scenario_title=scenario_title,
            medicine_id=medicine.medicine_id,
            medicine_name=medicine.medicine_name,
            generic_name=medicine.generic_name,
            category=medicine.category,
            unit=medicine.unit,
            target_scope=scope_label,
            demand_increase_pct=payload.demand_increase_pct,
            crisis_duration_days=payload.crisis_duration_days,
            supply_disruption=payload.supply_disruption,
            is_simulated_outcome=True,
            database_mutated=False,
            simulation_disclaimer=SIMULATION_DISCLAIMER,
            impact=CrisisImpactSummary(
                initial_total_stock=total_initial,
                baseline_daily_consumption=total_base_adc,
                projected_daily_demand=total_proj_daily,
                projected_total_demand=total_proj_demand,
                projected_shortage_without_intervention=total_shortage_no_int,
                recommended_redistribution_units=total_redistribution,
                remaining_shortage_after_redistribution=total_remaining_shortage,
                additional_procurement_required=total_procurement_needed,
                blocked_open_procurement_units=blocked_po_units,
                redistribution_coverage_pct=red_cov_pct,
                estimated_risk_reduction_pct=risk_reduction_pct,
                facilities_affected_count=len(affected_rows),
                facilities_protected_count=facilities_protected,
                earliest_stockout_date=earliest_out,
            ),
            affected_facilities=affected_rows,
            donor_matches=donor_matches,
            projection_timeline=timeline,
            workflow_steps=workflow_steps,
            warnings=warnings,
            generated_at=now_utc,
        )

    @staticmethod
    def get_analytics_overview(db: Session) -> AnalyticsOverviewResponse:
        now_utc = datetime.now(timezone.utc)

        # 1. Category health from live Inventory + Medicine
        inventories = list(
            db.scalars(
                select(Inventory).options(
                    joinedload(Inventory.facility),
                    joinedload(Inventory.medicine),
                )
            ).all()
        )
        cat_agg: Dict[str, List[int]] = defaultdict(lambda: [0, 0, 0])  # avail, min, count
        fac_agg: Dict[int, dict] = {}

        for inv in inventories:
            if inv.medicine is None or inv.facility is None:
                continue
            cat = inv.medicine.category
            cat_agg[cat][0] += inv.available_quantity
            cat_agg[cat][1] += inv.medicine.minimum_stock_level
            cat_agg[cat][2] += 1

            fid = inv.facility_id
            if fid not in fac_agg:
                fac_agg[fid] = {
                    "facility_id": fid,
                    "facility_name": inv.facility.facility_name,
                    "facility_type": inv.facility.facility_type,
                    "tracked_skus": 0,
                    "total_available": 0,
                    "critical": 0,
                    "low": 0,
                    "adequate": 0,
                }
            entry = fac_agg[fid]
            entry["tracked_skus"] += 1
            entry["total_available"] += inv.available_quantity
            min_lvl = inv.medicine.minimum_stock_level
            if inv.available_quantity <= 0 or inv.available_quantity < min_lvl * 0.5:
                entry["critical"] += 1
            elif inv.available_quantity < min_lvl:
                entry["low"] += 1
            else:
                entry["adequate"] += 1

        category_points = [
            CategoryHealthPoint(
                category=cat,
                available_units=vals[0],
                minimum_required_units=vals[1],
                sku_records=vals[2],
                health_pct=round(min(100.0, (vals[0] / vals[1]) * 100.0), 1)
                if vals[1] > 0
                else 100.0,
            )
            for cat, vals in sorted(cat_agg.items())
        ]

        facility_points: List[FacilityComparisonPoint] = []
        for f in fac_agg.values():
            skus = f["tracked_skus"]
            score = (
                round((f["adequate"] * 100 + f["low"] * 55 + f["critical"] * 15) / skus, 1)
                if skus > 0
                else 0.0
            )
            facility_points.append(
                FacilityComparisonPoint(
                    facility_id=f["facility_id"],
                    facility_name=f["facility_name"],
                    facility_type=f["facility_type"],
                    tracked_skus=skus,
                    total_available=f["total_available"],
                    critical_count=f["critical"],
                    low_count=f["low"],
                    adequate_count=f["adequate"],
                    health_pct=score,
                )
            )
        facility_points.sort(key=lambda x: x.health_pct)

        # 2. Stockout risk distribution
        pred_summary = PredictionService.get_prediction_summary(db=db, lookback_days=30)
        risk_dist = [
            RiskDistributionPoint(risk_level="Critical", count=pred_summary.critical_count),
            RiskDistributionPoint(risk_level="High", count=pred_summary.high_count),
            RiskDistributionPoint(risk_level="Medium", count=pred_summary.medium_count),
            RiskDistributionPoint(risk_level="Low", count=pred_summary.low_count),
        ]

        # 3. Expiry distribution
        exp_summary = ExpiryService.get_expiry_summary(db=db)
        expiry_dist = [p.model_dump() for p in exp_summary.timeline_distribution]

        # 4. Historical consumption trends
        cons_rows = list(
            db.scalars(
                select(StockConsumptionHistory).order_by(StockConsumptionHistory.consumption_date)
            ).all()
        )
        cons_by_date: Dict[str, List[int]] = defaultdict(lambda: [0, 0])
        for row in cons_rows:
            key = row.consumption_date.isoformat()
            cons_by_date[key][0] += row.consumed_quantity
            cons_by_date[key][1] += 1
        consumption_trends = [
            ConsumptionTrendPoint(date=dt, total_consumed=vals[0], records_count=vals[1])
            for dt, vals in sorted(cons_by_date.items())
        ]

        # 5. Redistribution & Procurement summaries
        red_sum = RedistributionService.get_summary(db=db)
        proc_sum = ProcurementService.get_summary(db=db)

        return AnalyticsOverviewResponse(
            data_source_note=(
                "Historical & operational metrics below are queried directly from SQLite tables "
                "(Inventory, StockConsumptionHistory, MedicineBatch, RedistributionRecord, ProcurementRecord). "
                "Any crisis scenario charts are explicitly labelled as Simulated."
            ),
            inventory_health_by_category=category_points,
            stockout_risk_distribution=risk_dist,
            expiry_distribution=expiry_dist,
            consumption_trends=consumption_trends,
            redistribution_status_counts={
                "proposed": red_sum.proposed_count,
                "approved": red_sum.approved_count,
                "in_transit": red_sum.in_transit_count,
                "completed": red_sum.completed_count,
                "rejected": red_sum.rejected_count,
                "cancelled": red_sum.cancelled_count,
                "total_completed_units": red_sum.total_completed_units,
            },
            procurement_status_counts={
                "draft_pending": proc_sum.draft_pending_count,
                "ordered": proc_sum.ordered_count,
                "partially_received": proc_sum.partially_received_count,
                "received": proc_sum.received_count,
                "cancelled": proc_sum.cancelled_count,
                "recommended_units": proc_sum.total_recommended_units,
                "redistribution_offset": proc_sum.total_redistribution_offset_units,
            },
            facility_comparisons=facility_points,
            generated_at=now_utc,
        )
