from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.expiry import (
    ExpiryBatchItem,
    ExpiryBatchListResponse,
    ExpiryStatusLabel,
    ExpirySummaryResponse,
    FefoRecommendationsResponse,
)
from services.expiry_service import ExpiryService

router = APIRouter(prefix="/api/expiry", tags=["Expiry Intelligence"])


@router.get(
    "/summary",
    response_model=ExpirySummaryResponse,
    summary="Get dynamic expiry risk summary, window counts, and timeline distribution",
)
def get_expiry_summary(
    facility_id: Optional[int] = Query(None, gt=0),
    medicine_id: Optional[int] = Query(None, gt=0),
    db: Session = Depends(get_db),
) -> ExpirySummaryResponse:
    return ExpiryService.get_expiry_summary(
        db=db,
        facility_id=facility_id,
        medicine_id=medicine_id,
    )


@router.get(
    "/batches",
    response_model=ExpiryBatchListResponse,
    summary="List batches with expiry classification, days remaining, and FEFO rank",
)
def get_expiry_batches(
    facility_id: Optional[int] = Query(None, gt=0),
    medicine_id: Optional[int] = Query(None, gt=0),
    expiry_status: Optional[ExpiryStatusLabel] = Query(None),
    within_days: Optional[int] = Query(None, ge=0),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    include_zero_quantity: bool = Query(True),
    db: Session = Depends(get_db),
) -> ExpiryBatchListResponse:
    return ExpiryService.get_expiry_batches(
        db=db,
        facility_id=facility_id,
        medicine_id=medicine_id,
        expiry_status=expiry_status,
        within_days=within_days,
        start_date=start_date,
        end_date=end_date,
        include_zero_quantity=include_zero_quantity,
    )


@router.get(
    "/batches/{batch_id}",
    response_model=ExpiryBatchItem,
    summary="Get detailed expiry intelligence and FEFO explanation for a batch",
)
def get_expiry_batch_detail(
    batch_id: int,
    db: Session = Depends(get_db),
) -> ExpiryBatchItem:
    return ExpiryService.get_expiry_batch_detail(db=db, batch_id=batch_id)


@router.get(
    "/fefo-recommendations",
    response_model=FefoRecommendationsResponse,
    summary="Get FEFO (First Expiry, First Out) usable-stock recommendations and expired quarantine flags",
)
def get_fefo_recommendations(
    facility_id: Optional[int] = Query(None, gt=0),
    medicine_id: Optional[int] = Query(None, gt=0),
    db: Session = Depends(get_db),
) -> FefoRecommendationsResponse:
    return ExpiryService.get_fefo_recommendations(
        db=db,
        facility_id=facility_id,
        medicine_id=medicine_id,
    )
