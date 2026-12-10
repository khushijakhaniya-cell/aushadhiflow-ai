from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class InventoryBase(BaseModel):
    facility_id: int = Field(..., gt=0)
    medicine_id: int = Field(..., gt=0)
    available_quantity: int = Field(default=0, ge=0)
    reserved_quantity: int = Field(default=0, ge=0)


class InventoryCreate(InventoryBase):
    pass


class InventoryUpdate(BaseModel):
    available_quantity: Optional[int] = Field(None, ge=0)
    reserved_quantity: Optional[int] = Field(None, ge=0)


class InventoryResponse(InventoryBase):
    model_config = ConfigDict(from_attributes=True)

    inventory_id: int
    last_updated: datetime
    facility_name: Optional[str] = None
    medicine_name: Optional[str] = None
    generic_name: Optional[str] = None
    category: Optional[str] = None
    unit: Optional[str] = None
    minimum_stock_level: Optional[int] = None


class InventoryAvailabilityCheck(BaseModel):
    facility_id: int
    medicine_id: int
    exists: bool
    available_quantity: int
    reserved_quantity: int
    minimum_stock_level: int
    is_below_minimum: bool
