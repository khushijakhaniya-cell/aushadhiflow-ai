from datetime import date
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator


class BatchBase(BaseModel):
    medicine_id: int = Field(..., gt=0)
    facility_id: int = Field(..., gt=0)
    batch_number: str = Field(..., min_length=2, max_length=80)
    quantity: int = Field(..., ge=0)
    manufacturing_date: date
    expiry_date: date

    @model_validator(mode="after")
    def validate_dates(self) -> "BatchBase":
        if self.expiry_date <= self.manufacturing_date:
            raise ValueError("expiry_date must be later than manufacturing_date")
        return self


class BatchCreate(BatchBase):
    pass


class BatchUpdate(BaseModel):
    batch_number: Optional[str] = Field(None, min_length=2, max_length=80)
    quantity: Optional[int] = Field(None, ge=0)
    manufacturing_date: Optional[date] = None
    expiry_date: Optional[date] = None


class BatchResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    batch_id: int
    medicine_id: int
    facility_id: int
    batch_number: str
    quantity: int
    manufacturing_date: date
    expiry_date: date
    medicine_name: Optional[str] = None
    facility_name: Optional[str] = None


class BatchExpiryInfo(BaseModel):
    batch_id: int
    batch_number: str
    medicine_id: int
    medicine_name: str
    facility_id: int
    facility_name: str
    quantity: int
    manufacturing_date: date
    expiry_date: date
    days_until_expiry: int
    expiry_status: Literal["expired", "critical", "warning", "healthy"]
