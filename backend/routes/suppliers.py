from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.supplier import SupplierCreate, SupplierResponse, SupplierUpdate
from services.supplier_service import SupplierService

router = APIRouter(prefix="/api/suppliers", tags=["Suppliers"])


@router.get("", response_model=List[SupplierResponse], summary="List pharmaceutical suppliers")
def list_suppliers(
    search: Optional[str] = Query(None, description="Search by supplier name or location"),
    db: Session = Depends(get_db),
) -> List[SupplierResponse]:
    return [SupplierResponse.model_validate(s) for s in SupplierService.list_suppliers(db, search)]


@router.get("/{supplier_id}", response_model=SupplierResponse, summary="Get a supplier")
def get_supplier(supplier_id: int, db: Session = Depends(get_db)) -> SupplierResponse:
    return SupplierResponse.model_validate(SupplierService.get_supplier(db, supplier_id))


@router.post(
    "",
    response_model=SupplierResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a supplier",
)
def create_supplier(payload: SupplierCreate, db: Session = Depends(get_db)) -> SupplierResponse:
    return SupplierResponse.model_validate(SupplierService.create_supplier(db, payload))


@router.put("/{supplier_id}", response_model=SupplierResponse, summary="Update a supplier")
def update_supplier(
    supplier_id: int,
    payload: SupplierUpdate,
    db: Session = Depends(get_db),
) -> SupplierResponse:
    return SupplierResponse.model_validate(SupplierService.update_supplier(db, supplier_id, payload))


@router.delete(
    "/{supplier_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a supplier",
)
def delete_supplier(supplier_id: int, db: Session = Depends(get_db)) -> Response:
    SupplierService.delete_supplier(db, supplier_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
