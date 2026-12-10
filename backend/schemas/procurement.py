from datetime import date, datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator

OrderStatus = Literal[
    "draft",
    "pending",
    "ordered",
    "approved",
    "in_transit",
    "partially_received",
    "received",
    "delivered",
    "cancelled",
]

ReorderPriority = Literal["Critical", "High", "Medium", "Low"]


class ProcurementBase(BaseModel):
    facility_id: int = Field(..., gt=0)
    medicine_id: int = Field(..., gt=0)
    supplier_id: int = Field(..., gt=0)
    ordered_quantity: int = Field(..., gt=0)
    order_status: OrderStatus = "pending"
    order_date: date
    expected_delivery_date: date

    @model_validator(mode="after")
    def validate_delivery_date(self) -> "ProcurementBase":
        if self.expected_delivery_date < self.order_date:
            raise ValueError("expected_delivery_date cannot be earlier than order_date")
        return self


class ProcurementCreate(ProcurementBase):
    pass


class ProcurementOrderCreate(BaseModel):
    facility_id: int = Field(..., gt=0)
    medicine_id: int = Field(..., gt=0)
    supplier_id: int = Field(..., gt=0)
    ordered_quantity: int = Field(..., gt=0)
    order_status: Literal["draft", "ordered"] = "draft"
    order_date: Optional[date] = None
    expected_delivery_date: date

    @model_validator(mode="after")
    def validate_dates(self) -> "ProcurementOrderCreate":
        effective_order_date = self.order_date or date.today()
        if self.expected_delivery_date < effective_order_date:
            raise ValueError("expected_delivery_date cannot be earlier than order_date")
        return self


class ProcurementUpdate(BaseModel):
    ordered_quantity: Optional[int] = Field(None, gt=0)
    order_status: Optional[OrderStatus] = None
    expected_delivery_date: Optional[date] = None
    received_quantity: Optional[int] = Field(None, gt=0)


class ProcurementStatusUpdate(BaseModel):
    order_status: OrderStatus
    received_quantity: Optional[int] = Field(
        None,
        gt=0,
        description="Confirmed units received (required for partially_received).",
    )


class ProcurementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    procurement_id: int
    facility_id: int
    medicine_id: int
    supplier_id: int
    ordered_quantity: int
    received_quantity_total: int = 0
    remaining_quantity: int = 0
    order_status: str
    order_date: date
    expected_delivery_date: date
    facility_name: Optional[str] = None
    medicine_name: Optional[str] = None
    medicine_category: Optional[str] = None
    unit: Optional[str] = None
    supplier_name: Optional[str] = None
    supplier_contact: Optional[str] = None
    is_simulated_data: bool = False


class SupplierComparisonItem(BaseModel):
    supplier_id: int
    supplier_name: str
    contact_info: str
    location: str
    total_orders_count: int
    completed_orders_count: int
    active_orders_count: int
    supplied_medicines: List[str]
    price_data_available: bool = False
    lead_time_data_available: bool = False
    reliability_data_available: bool = False
    unit_price: Optional[float] = None
    average_lead_time_days: Optional[float] = None
    reliability_score: Optional[float] = None
    data_availability_note: str
    is_simulated_data: bool


class ProcurementRecommendationItem(BaseModel):
    facility_id: int
    facility_name: str
    medicine_id: int
    medicine_name: str
    generic_name: str
    category: str
    unit: str
    available_quantity: int
    minimum_stock_level: int
    average_daily_consumption: float
    estimated_days_remaining: Optional[float] = None
    stockout_risk_level: str
    coverage_days: int
    target_stock_level: int
    gross_shortfall_quantity: int
    redistribution_offset_quantity: int
    redistribution_donor_facility: Optional[str] = None
    pending_order_quantity: int
    existing_active_order_id: Optional[int] = None
    recommended_reorder_quantity: int
    priority: ReorderPriority
    matched_supplier_id: Optional[int] = None
    matched_supplier_name: Optional[str] = None
    supplier_match_note: str
    expired_batches_at_facility: int = 0
    near_expiry_network_units: int = 0
    estimated_cost: Optional[float] = None
    price_data_available: bool = False
    data_sufficiency: str
    is_simulated_data: bool
    explanation: str
    formula_breakdown: str


class ProcurementSummaryResponse(BaseModel):
    total_orders: int
    draft_pending_count: int
    ordered_count: int
    partially_received_count: int
    received_count: int
    cancelled_count: int
    recommended_count: int
    critical_priority_count: int
    high_priority_count: int
    total_recommended_units: int
    total_redistribution_offset_units: int
    simulated_records_count: int
    price_data_available: bool = False
    cost_note: str
    generated_at: datetime


class ProcurementRecommendationsResponse(BaseModel):
    summary: ProcurementSummaryResponse
    recommendations: List[ProcurementRecommendationItem]
    suppliers: List[SupplierComparisonItem]


class CalculatedInsightItem(BaseModel):
    id: str
    category: Literal[
        "reorder_driver",
        "facility_priority",
        "redistribution_savings",
        "recurring_shortage",
        "waste_prevention",
    ]
    title: str
    severity: Literal["Critical", "High", "Medium", "Info"]
    summary: str
    evidence: str
    recommended_action: str
    route: str
    is_calculated_rule: bool = True


class ProcurementInsightsResponse(BaseModel):
    methodology_disclaimer: str
    insights: List[CalculatedInsightItem]
    priority_facility_name: Optional[str] = None
    total_redistribution_offset_units: int
    recurring_shortage_medicines: List[str]
    generated_at: datetime
