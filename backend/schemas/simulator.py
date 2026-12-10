from datetime import date, datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field

SupplyDisruptionType = Literal["none", "supplier_delay", "supplier_halt"]


class CrisisScenarioPreset(BaseModel):
    scenario_id: str
    title: str
    description: str
    default_demand_increase_pct: float
    default_duration_days: int
    default_supply_disruption: SupplyDisruptionType
    severity_tag: Literal["Critical", "High", "Moderate"]


class CrisisSimulationRequest(BaseModel):
    scenario_id: Optional[str] = "custom"
    facility_id: Optional[int] = Field(
        None,
        gt=0,
        description="Target facility ID; omit to simulate network-wide crisis for the selected medicine.",
    )
    medicine_id: int = Field(..., gt=0)
    demand_increase_pct: float = Field(..., ge=0.0, le=500.0)
    crisis_duration_days: int = Field(..., ge=1, le=90)
    supply_disruption: SupplyDisruptionType = "none"


class SimulationDonorMatch(BaseModel):
    donor_facility_id: int
    donor_facility_name: str
    receiver_facility_id: int
    receiver_facility_name: str
    donor_initial_stock: int
    donor_minimum_stock: int
    donor_safe_surplus: int
    allocated_transfer_quantity: int
    donor_stock_after_transfer: int
    fefo_batch_number: Optional[str] = None
    fefo_expiry_date: Optional[date] = None
    fefo_days_remaining: Optional[int] = None
    explanation: str


class SimulationAffectedFacility(BaseModel):
    facility_id: int
    facility_name: str
    facility_type: str
    initial_stock: int
    minimum_stock_level: int
    baseline_daily_consumption: float
    projected_daily_demand: float
    projected_total_demand: int
    days_until_stockout_without_intervention: Optional[float] = None
    estimated_stockout_date: Optional[date] = None
    projected_shortage_without_intervention: int
    recommended_redistribution_in: int
    remaining_shortage_after_redistribution: int
    additional_procurement_needed: int
    baseline_source: Literal["historical_consumption", "network_average_fallback", "minimum_stock_fallback"]
    protected_by_redistribution: bool


class SimulationProjectionPoint(BaseModel):
    day: int
    label: str
    stock_without_intervention: int
    stock_with_redistribution: int
    stock_with_full_response: int
    cumulative_demand: int


class SimulationWorkflowStep(BaseModel):
    step_number: int
    stage: str
    title: str
    status: Literal["completed", "alert", "fallback_needed"]
    detail: str


class CrisisImpactSummary(BaseModel):
    initial_total_stock: int
    baseline_daily_consumption: float
    projected_daily_demand: float
    projected_total_demand: int
    projected_shortage_without_intervention: int
    recommended_redistribution_units: int
    remaining_shortage_after_redistribution: int
    additional_procurement_required: int
    blocked_open_procurement_units: int
    redistribution_coverage_pct: float
    estimated_risk_reduction_pct: float
    facilities_affected_count: int
    facilities_protected_count: int
    earliest_stockout_date: Optional[date] = None


class CrisisSimulationResponse(BaseModel):
    simulation_id: str
    scenario_id: str
    scenario_title: str
    medicine_id: int
    medicine_name: str
    generic_name: str
    category: str
    unit: str
    target_scope: str
    demand_increase_pct: float
    crisis_duration_days: int
    supply_disruption: SupplyDisruptionType
    is_simulated_outcome: bool = True
    database_mutated: bool = False
    simulation_disclaimer: str
    impact: CrisisImpactSummary
    affected_facilities: List[SimulationAffectedFacility]
    donor_matches: List[SimulationDonorMatch]
    projection_timeline: List[SimulationProjectionPoint]
    workflow_steps: List[SimulationWorkflowStep]
    warnings: List[str]
    generated_at: datetime


class SimulatorHealthResponse(BaseModel):
    status: str
    isolation_mode: str
    presets_available: int
    database_connected: bool
    timestamp: datetime


class CategoryHealthPoint(BaseModel):
    category: str
    available_units: int
    minimum_required_units: int
    sku_records: int
    health_pct: float


class ConsumptionTrendPoint(BaseModel):
    date: str
    total_consumed: int
    records_count: int


class FacilityComparisonPoint(BaseModel):
    facility_id: int
    facility_name: str
    facility_type: str
    tracked_skus: int
    total_available: int
    critical_count: int
    low_count: int
    adequate_count: int
    health_pct: float


class RiskDistributionPoint(BaseModel):
    risk_level: str
    count: int


class AnalyticsOverviewResponse(BaseModel):
    data_source_note: str
    inventory_health_by_category: List[CategoryHealthPoint]
    stockout_risk_distribution: List[RiskDistributionPoint]
    expiry_distribution: List[dict]
    consumption_trends: List[ConsumptionTrendPoint]
    redistribution_status_counts: dict
    procurement_status_counts: dict
    facility_comparisons: List[FacilityComparisonPoint]
    generated_at: datetime
