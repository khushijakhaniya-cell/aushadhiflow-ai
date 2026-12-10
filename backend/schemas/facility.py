from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class FacilityBase(BaseModel):
    facility_name: str = Field(..., min_length=2, max_length=150)
    facility_type: str = Field(..., min_length=2, max_length=80)
    location: str = Field(..., min_length=2, max_length=200)
    contact_info: str = Field(..., min_length=3, max_length=200)


class FacilityCreate(FacilityBase):
    pass


class FacilityUpdate(BaseModel):
    facility_name: Optional[str] = Field(None, min_length=2, max_length=150)
    facility_type: Optional[str] = Field(None, min_length=2, max_length=80)
    location: Optional[str] = Field(None, min_length=2, max_length=200)
    contact_info: Optional[str] = Field(None, min_length=3, max_length=200)


class FacilityResponse(FacilityBase):
    model_config = ConfigDict(from_attributes=True)

    facility_id: int


class FacilityStockSummary(BaseModel):
    facility_id: int
    facility_name: str
    total_skus: int
    total_available_quantity: int
    total_reserved_quantity: int
    total_stock_quantity: int
    low_stock_skus: int
    critical_stock_skus: int = 0
    warning_stock_skus: int = 0
    adequate_stock_skus: int = 0
