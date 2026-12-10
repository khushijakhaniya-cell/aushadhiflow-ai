from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.redistribution import (
    RedistributionCreate,
    RedistributionProposalCreate,
    RedistributionRecommendationsResponse,
    RedistributionResponse,
    RedistributionStatusUpdate,
    RedistributionSummaryResponse,
    RedistributionUpdate,
)
from services.redistribution_service import RedistributionService

router = APIRouter(prefix="/api/redistribution", tags=["Smart Redistribution"])


@router.get(
    "/recommendations",
    response_model=RedistributionRecommendationsResponse,
    summary="Compute safe donor-receiver redistribution recommendations using FEFO and stockout risk",
)
def get_redistribution_recommendations(
    facility_id: Optional[int] = Query(None, gt=0),
    medicine_id: Optional[int] = Query(None, gt=0),
    db: Session = Depends(get_db),
) -> RedistributionRecommendationsResponse:
    return RedistributionService.get_recommendations(
        db=db,
        facility_id=facility_id,
        medicine_id=medicine_id,
    )


@router.get(
    "/summary",
    response_model=RedistributionSummaryResponse,
    summary="Get redistribution workflow counts and safe match summary",
)
def get_redistribution_summary(
    db: Session = Depends(get_db),
) -> RedistributionSummaryResponse:
    return RedistributionService.get_summary(db=db)


@router.get(
    "/records",
    response_model=List[RedistributionResponse],
    summary="List redistribution records with facility, stock, and FEFO batch context",
)
def list_redistribution_records(
    transfer_status: Optional[str] = Query(None),
    medicine_id: Optional[int] = Query(None, gt=0),
    facility_id: Optional[int] = Query(None, gt=0),
    db: Session = Depends(get_db),
) -> List[RedistributionResponse]:
    return RedistributionService.list_redistributions(
        db=db,
        transfer_status=transfer_status,
        medicine_id=medicine_id,
        facility_id=facility_id,
    )


@router.post(
    "/proposals",
    response_model=RedistributionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new redistribution transfer proposal preserving donor minimum stock",
)
def create_redistribution_proposal(
    payload: RedistributionProposalCreate,
    db: Session = Depends(get_db),
) -> RedistributionResponse:
    return RedistributionService.create_proposal(db=db, payload=payload)


@router.put(
    "/{redistribution_id}/status",
    response_model=RedistributionResponse,
    summary="Advance or update controlled redistribution transfer workflow status",
)
def update_redistribution_status(
    redistribution_id: int,
    payload: RedistributionStatusUpdate,
    db: Session = Depends(get_db),
) -> RedistributionResponse:
    return RedistributionService.update_redistribution(
        db=db,
        redistribution_id=redistribution_id,
        payload=RedistributionUpdate(transfer_status=payload.transfer_status),
    )


@router.get("", response_model=List[RedistributionResponse], summary="List redistribution records")
def list_redistributions(
    transfer_status: Optional[str] = Query(None),
    medicine_id: Optional[int] = Query(None, gt=0),
    db: Session = Depends(get_db),
) -> List[RedistributionResponse]:
    return RedistributionService.list_redistributions(db, transfer_status, medicine_id)


@router.get(
    "/{redistribution_id}",
    response_model=RedistributionResponse,
    summary="Get a redistribution record",
)
def get_redistribution(
    redistribution_id: int,
    db: Session = Depends(get_db),
) -> RedistributionResponse:
    return RedistributionService.get_redistribution(db, redistribution_id)


@router.post(
    "",
    response_model=RedistributionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record a redistribution transaction",
)
def create_redistribution(
    payload: RedistributionCreate,
    db: Session = Depends(get_db),
) -> RedistributionResponse:
    return RedistributionService.record_redistribution(db, payload)


@router.put(
    "/{redistribution_id}",
    response_model=RedistributionResponse,
    summary="Update a redistribution transaction",
)
def update_redistribution(
    redistribution_id: int,
    payload: RedistributionUpdate,
    db: Session = Depends(get_db),
) -> RedistributionResponse:
    return RedistributionService.update_redistribution(db, redistribution_id, payload)


@router.delete(
    "/{redistribution_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a redistribution record",
)
def delete_redistribution(redistribution_id: int, db: Session = Depends(get_db)) -> Response:
    RedistributionService.delete_redistribution(db, redistribution_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
