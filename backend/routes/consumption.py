from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.consumption import ConsumptionCreate, ConsumptionResponse, ConsumptionUpdate
from services.consumption_service import ConsumptionService

router = APIRouter(prefix="/api/consumption", tags=["Stock Consumption History"])


@router.get("", response_model=List[ConsumptionResponse], summary="List consumption history")
def list_consumption(
    facility_id: Optional[int] = Query(None, gt=0),
    medicine_id: Optional[int] = Query(None, gt=0),
    db: Session = Depends(get_db),
) -> List[ConsumptionResponse]:
    return ConsumptionService.list_consumptions(db, facility_id, medicine_id)


@router.get("/{consumption_id}", response_model=ConsumptionResponse, summary="Get a consumption record")
def get_consumption(consumption_id: int, db: Session = Depends(get_db)) -> ConsumptionResponse:
    return ConsumptionService.get_consumption(db, consumption_id)


@router.post(
    "",
    response_model=ConsumptionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record medicine consumption (validates and deducts available inventory)",
)
def create_consumption(
    payload: ConsumptionCreate,
    db: Session = Depends(get_db),
) -> ConsumptionResponse:
    return ConsumptionService.record_consumption(db, payload)


@router.put("/{consumption_id}", response_model=ConsumptionResponse, summary="Update a consumption record")
def update_consumption(
    consumption_id: int,
    payload: ConsumptionUpdate,
    db: Session = Depends(get_db),
) -> ConsumptionResponse:
    return ConsumptionService.update_consumption(db, consumption_id, payload)


@router.delete(
    "/{consumption_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a consumption record",
)
def delete_consumption(consumption_id: int, db: Session = Depends(get_db)) -> Response:
    ConsumptionService.delete_consumption(db, consumption_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
