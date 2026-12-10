from datetime import date, datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field

ExpiryStatusLabel = Literal["Expired", "Critical", "Warning", "Safe", "Unknown"]


class ExpiryBucketPoint(BaseModel):
    bucket: str
    batch_count: int = Field(..., ge=0)
    total_units: int = Field(..., ge=0)


class ExpiryBatchItem(BaseModel):
    batch_id: int
    batch_number: str
    medicine_id: int
    medicine_name: str
    generic_name: str
    category: str
    unit: str
    facility_id: int
    facility_name: str
    facility_type: str
    quantity: int = Field(..., ge=0)
    manufacturing_date: Optional[date] = None
    expiry_date: Optional[date] = None
    days_remaining: Optional[int] = None
    expiry_status: ExpiryStatusLabel
    is_expired: bool
    is_within_7_days: bool
    is_within_30_days: bool
    is_within_60_days: bool
    is_within_90_days: bool
    fefo_rank: Optional[int] = None
    is_fefo_priority: bool
    facility_available_inventory: Optional[int] = None
    active_redistribution_count: int = Field(default=0, ge=0)
    estimated_value_at_risk: Optional[float] = None
    is_simulated_data: bool
    explanation: str
    recommended_action: str


class ExpirySummaryResponse(BaseModel):
    total_batches: int
    total_units: int
    expired_count: int
    expired_units: int
    critical_count: int
    critical_units: int
    warning_count: int
    warning_units: int
    safe_count: int
    safe_units: int
    unknown_count: int
    zero_quantity_count: int
    expiring_7_days_count: int
    expiring_7_days_units: int
    expiring_30_days_count: int
    expiring_30_days_units: int
    expiring_60_days_count: int
    expiring_60_days_units: int
    expiring_90_days_count: int
    expiring_90_days_units: int
    simulated_batches_count: int
    reliable_cost_data_available: bool
    estimated_value_at_risk: Optional[float] = None
    cost_data_note: str
    timeline_distribution: List[ExpiryBucketPoint]
    generated_at: datetime


class ExpiryBatchListResponse(BaseModel):
    summary: ExpirySummaryResponse
    batches: List[ExpiryBatchItem]


class FefoBatchCandidate(BaseModel):
    batch_id: int
    batch_number: str
    quantity: int
    expiry_date: date
    days_remaining: int
    expiry_status: ExpiryStatusLabel
    fefo_rank: int


class FefoRecommendationItem(BaseModel):
    facility_id: int
    facility_name: str
    medicine_id: int
    medicine_name: str
    category: str
    unit: str
    priority_batch: FefoBatchCandidate
    subsequent_batches: List[FefoBatchCandidate]
    total_usable_batches: int
    total_usable_units: int
    expired_batches_excluded_count: int
    active_redistribution_count: int
    is_simulated_data: bool
    recommendation_note: str


class ExpiredQuarantineFlag(BaseModel):
    batch_id: int
    batch_number: str
    facility_id: int
    facility_name: str
    medicine_id: int
    medicine_name: str
    quantity: int
    unit: str
    expiry_date: Optional[date] = None
    days_overdue: Optional[int] = None
    quarantine_note: str


class FefoRecommendationsResponse(BaseModel):
    recommendations: List[FefoRecommendationItem]
    excluded_expired_batches: List[ExpiredQuarantineFlag]
    total_usable_groups: int
    total_excluded_expired_count: int
    generated_at: datetime
