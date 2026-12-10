from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class MedicineBase(BaseModel):
    medicine_name: str = Field(..., min_length=2, max_length=150)
    generic_name: str = Field(..., min_length=2, max_length=150)
    category: str = Field(..., min_length=2, max_length=100)
    unit: str = Field(..., min_length=1, max_length=50)
    minimum_stock_level: int = Field(default=50, ge=0)


class MedicineCreate(MedicineBase):
    pass


class MedicineUpdate(BaseModel):
    medicine_name: Optional[str] = Field(None, min_length=2, max_length=150)
    generic_name: Optional[str] = Field(None, min_length=2, max_length=150)
    category: Optional[str] = Field(None, min_length=2, max_length=100)
    unit: Optional[str] = Field(None, min_length=1, max_length=50)
    minimum_stock_level: Optional[int] = Field(None, ge=0)


class MedicineResponse(MedicineBase):
    model_config = ConfigDict(from_attributes=True)

    medicine_id: int
