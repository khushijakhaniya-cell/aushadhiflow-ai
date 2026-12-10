from datetime import date, datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator

TransferStatus = Literal[
    "proposed",
    "pending",
    "approved",
    "in_transit",
    "completed",
    "rejected",
    "cancelled",
]


class RedistributionBase(BaseModel):
    source_facility_id: int = Field(..., gt=0)
    destination_facility_id: int = Field(..., gt=0)
    medicine_id: int = Field(..., gt=0)
    transfer_quantity: int = Field(..., gt=0)
    transfer_status: TransferStatus = "pending"

    @model_validator(mode="after")
    def validate_distinct_facilities(self) -> "RedistributionBase":
        if self.source_facility_id == self.destination_facility_id:
            raise ValueError("source_facility_id and destination_facility_id must be different")
        return self


class RedistributionCreate(RedistributionBase):
    pass


class RedistributionProposalCreate(BaseModel):
    source_facility_id: int = Field(..., gt=0)
    destination_facility_id: int = Field(..., gt=0)
    medicine_id: int = Field(..., gt=0)
    transfer_quantity: int = Field(..., gt=0)

    @model_validator(mode="after")
    def validate_distinct_facilities(self) -> "RedistributionProposalCreate":
        if self.source_facility_id == self.destination_facility_id:
            raise ValueError("source_facility_id and destination_facility_id must be different")
        return self


class RedistributionUpdate(BaseModel):
    transfer_quantity: Optional[int] = Field(None, gt=0)
    transfer_status: Optional[TransferStatus] = None


class RedistributionStatusUpdate(BaseModel):
    transfer_status: TransferStatus


class RedistributionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    redistribution_id: int
    source_facility_id: int
    destination_facility_id: int
    medicine_id: int
    transfer_quantity: int
    transfer_status: str
    created_at: datetime
    source_facility_name: Optional[str] = None
    destination_facility_name: Optional[str] = None
    medicine_name: Optional[str] = None
    medicine_category: Optional[str] = None
    unit: Optional[str] = None
    source_available_stock: Optional[int] = None
    source_minimum_stock: Optional[int] = None
    destination_available_stock: Optional[int] = None
    destination_minimum_stock: Optional[int] = None
    fefo_batch_number: Optional[str] = None
    fefo_expiry_date: Optional[date] = None
    fefo_days_remaining: Optional[int] = None
    is_simulated_data: bool = False


class RedistributionRecommendationItem(BaseModel):
    medicine_id: int
    medicine_name: str
    generic_name: str
    category: str
    unit: str
    receiver_facility_id: int
    receiver_facility_name: str
    receiver_current_stock: int
    receiver_minimum_stock: int
    receiver_stockout_risk: str
    receiver_days_remaining: Optional[float] = None
    has_safe_match: bool
    donor_facility_id: Optional[int] = None
    donor_facility_name: Optional[str] = None
    donor_current_stock: Optional[int] = None
    donor_minimum_stock: Optional[int] = None
    donor_available_surplus: Optional[int] = None
    recommended_transfer_quantity: int = Field(default=0, ge=0)
    receiver_stock_after_transfer: int
    donor_stock_after_transfer: Optional[int] = None
    fefo_batch_number: Optional[str] = None
    fefo_expiry_date: Optional[date] = None
    fefo_days_remaining: Optional[int] = None
    confidence_level: Literal["High", "Medium", "Low"]
    existing_active_transfer_id: Optional[int] = None
    is_simulated_data: bool
    explanation: str


class RedistributionSummaryResponse(BaseModel):
    total_records: int
    proposed_count: int
    approved_count: int
    in_transit_count: int
    completed_count: int
    rejected_count: int
    cancelled_count: int
    total_completed_units: int
    safe_recommendations_count: int
    unmatched_shortages_count: int
    simulated_records_count: int
    generated_at: datetime


class RedistributionRecommendationsResponse(BaseModel):
    summary: RedistributionSummaryResponse
    recommendations: List[RedistributionRecommendationItem]
    unmatched_shortages: List[RedistributionRecommendationItem]
