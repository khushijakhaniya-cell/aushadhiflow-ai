from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.batch import BatchCreate, BatchExpiryInfo, BatchResponse, BatchUpdate
from services.batch_service import BatchService

router = APIRouter(prefix="/api/batches", tags=["Medicine Batches"])


@router.get("", response_model=List[BatchResponse], summary="List medicine batches")
def list_batches(
    facility_id: Optional[int] = Query(None, gt=0),
    medicine_id: Optional[int] = Query(None, gt=0),
    db: Session = Depends(get_db),
) -> List[BatchResponse]:
    return BatchService.list_batches(db, facility_id, medicine_id)


@router.get(
    "/expiry-info",
    response_model=List[BatchExpiryInfo],
    summary="Retrieve medicine batch expiry status and remaining days",
)
def get_batch_expiry_info(
    within_days: Optional[int] = Query(90, ge=0, description="Return batches expiring within N days"),
    facility_id: Optional[int] = Query(None, gt=0),
    include_expired: bool = Query(True),
    db: Session = Depends(get_db),
) -> List[BatchExpiryInfo]:
    return BatchService.get_batch_expiry_info(db, within_days, facility_id, include_expired)


@router.get("/{batch_id}", response_model=BatchResponse, summary="Get a medicine batch")
def get_batch(batch_id: int, db: Session = Depends(get_db)) -> BatchResponse:
    return BatchService.get_batch(db, batch_id)


@router.post(
    "",
    response_model=BatchResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a medicine batch",
)
def create_batch(payload: BatchCreate, db: Session = Depends(get_db)) -> BatchResponse:
    return BatchService.create_batch(db, payload)


@router.put("/{batch_id}", response_model=BatchResponse, summary="Update a medicine batch")
def update_batch(
    batch_id: int,
    payload: BatchUpdate,
    db: Session = Depends(get_db),
) -> BatchResponse:
    return BatchService.update_batch(db, batch_id, payload)


@router.delete(
    "/{batch_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a medicine batch",
)
def delete_batch(batch_id: int, db: Session = Depends(get_db)) -> Response:
    BatchService.delete_batch(db, batch_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
