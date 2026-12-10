from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.inventory import (
    InventoryAvailabilityCheck,
    InventoryCreate,
    InventoryResponse,
    InventoryUpdate,
)
from services.inventory_service import InventoryService

router = APIRouter(prefix="/api/inventory", tags=["Inventory"])


@router.get("", response_model=List[InventoryResponse], summary="List facility inventory records")
def list_inventory(
    facility_id: Optional[int] = Query(None, gt=0),
    medicine_id: Optional[int] = Query(None, gt=0),
    low_stock_only: bool = Query(False, description="Only show stock below minimum_stock_level"),
    db: Session = Depends(get_db),
) -> List[InventoryResponse]:
    return InventoryService.list_inventory(db, facility_id, medicine_id, low_stock_only)


@router.get(
    "/check",
    response_model=InventoryAvailabilityCheck,
    summary="Check available inventory for a facility and medicine",
)
def check_available_inventory(
    facility_id: int = Query(..., gt=0),
    medicine_id: int = Query(..., gt=0),
    db: Session = Depends(get_db),
) -> InventoryAvailabilityCheck:
    return InventoryService.check_available_inventory(db, facility_id, medicine_id)


@router.get("/{inventory_id}", response_model=InventoryResponse, summary="Get an inventory record")
def get_inventory(inventory_id: int, db: Session = Depends(get_db)) -> InventoryResponse:
    return InventoryService.get_inventory(db, inventory_id)


@router.post(
    "",
    response_model=InventoryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an inventory record",
)
def create_inventory(
    payload: InventoryCreate,
    db: Session = Depends(get_db),
) -> InventoryResponse:
    return InventoryService.create_inventory(db, payload)


@router.put("/{inventory_id}", response_model=InventoryResponse, summary="Update inventory quantities")
def update_inventory(
    inventory_id: int,
    payload: InventoryUpdate,
    db: Session = Depends(get_db),
) -> InventoryResponse:
    return InventoryService.update_inventory(db, inventory_id, payload)


@router.delete(
    "/{inventory_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an inventory record",
)
def delete_inventory(inventory_id: int, db: Session = Depends(get_db)) -> Response:
    InventoryService.delete_inventory(db, inventory_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
