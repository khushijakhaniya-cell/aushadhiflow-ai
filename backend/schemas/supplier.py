from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class SupplierBase(BaseModel):
    supplier_name: str = Field(..., min_length=2, max_length=150)
    contact_info: str = Field(..., min_length=3, max_length=200)
    location: str = Field(..., min_length=2, max_length=200)


class SupplierCreate(SupplierBase):
    pass


class SupplierUpdate(BaseModel):
    supplier_name: Optional[str] = Field(None, min_length=2, max_length=150)
    contact_info: Optional[str] = Field(None, min_length=3, max_length=200)
    location: Optional[str] = Field(None, min_length=2, max_length=200)


class SupplierResponse(SupplierBase):
    model_config = ConfigDict(from_attributes=True)

    supplier_id: int
