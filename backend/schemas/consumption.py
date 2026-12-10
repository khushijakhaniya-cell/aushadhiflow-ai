from datetime import date
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class ConsumptionBase(BaseModel):
    facility_id: int = Field(..., gt=0)
    medicine_id: int = Field(..., gt=0)
    consumed_quantity: int = Field(..., gt=0)
    consumption_date: date


class ConsumptionCreate(ConsumptionBase):
    deduct_inventory: bool = Field(
        default=True,
        description="When true, deducts consumed_quantity from facility inventory.",
    )


class ConsumptionUpdate(BaseModel):
    consumed_quantity: Optional[int] = Field(None, gt=0)
    consumption_date: Optional[date] = None


class ConsumptionResponse(ConsumptionBase):
    model_config = ConfigDict(from_attributes=True)

    consumption_id: int
    facility_name: Optional[str] = None
    medicine_name: Optional[str] = None
