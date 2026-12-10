from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.medicine import MedicineCreate, MedicineResponse, MedicineUpdate
from services.medicine_service import MedicineService

router = APIRouter(prefix="/api/medicines", tags=["Medicines"])


@router.get("", response_model=List[MedicineResponse], summary="List tracked medicines")
def list_medicines(
    category: Optional[str] = Query(None, description="Filter by medicine category"),
    search: Optional[str] = Query(None, description="Search by brand or generic name"),
    db: Session = Depends(get_db),
) -> List[MedicineResponse]:
    return [MedicineResponse.model_validate(m) for m in MedicineService.list_medicines(db, category, search)]


@router.get("/{medicine_id}", response_model=MedicineResponse, summary="Get a medicine by ID")
def get_medicine(medicine_id: int, db: Session = Depends(get_db)) -> MedicineResponse:
    return MedicineResponse.model_validate(MedicineService.get_medicine(db, medicine_id))


@router.post(
    "",
    response_model=MedicineResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a medicine catalog entry",
)
def create_medicine(
    payload: MedicineCreate,
    db: Session = Depends(get_db),
) -> MedicineResponse:
    return MedicineResponse.model_validate(MedicineService.create_medicine(db, payload))


@router.put("/{medicine_id}", response_model=MedicineResponse, summary="Update a medicine entry")
def update_medicine(
    medicine_id: int,
    payload: MedicineUpdate,
    db: Session = Depends(get_db),
) -> MedicineResponse:
    return MedicineResponse.model_validate(MedicineService.update_medicine(db, medicine_id, payload))


@router.delete(
    "/{medicine_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a medicine entry",
)
def delete_medicine(medicine_id: int, db: Session = Depends(get_db)) -> Response:
    MedicineService.delete_medicine(db, medicine_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
