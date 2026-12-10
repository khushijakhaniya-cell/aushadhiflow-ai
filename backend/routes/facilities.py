from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.facility import (
    FacilityCreate,
    FacilityResponse,
    FacilityStockSummary,
    FacilityUpdate,
)
from services.facility_service import FacilityService

router = APIRouter(prefix="/api/facilities", tags=["Healthcare Facilities"])


@router.get("", response_model=List[FacilityResponse], summary="List healthcare facilities")
def list_facilities(
    facility_type: Optional[str] = Query(None, description="Filter by facility type"),
    search: Optional[str] = Query(None, description="Search by facility name or location"),
    db: Session = Depends(get_db),
) -> List[FacilityResponse]:
    return [FacilityResponse.model_validate(f) for f in FacilityService.list_facilities(db, facility_type, search)]


@router.get(
    "/{facility_id}/stock-summary",
    response_model=FacilityStockSummary,
    summary="Calculate total stock summary for a facility",
)
def get_facility_stock_summary(
    facility_id: int,
    db: Session = Depends(get_db),
) -> FacilityStockSummary:
    return FacilityService.calculate_total_stock_per_facility(db, facility_id)


@router.get("/{facility_id}", response_model=FacilityResponse, summary="Get a healthcare facility")
def get_facility(facility_id: int, db: Session = Depends(get_db)) -> FacilityResponse:
    return FacilityResponse.model_validate(FacilityService.get_facility(db, facility_id))


@router.post(
    "",
    response_model=FacilityResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a healthcare facility",
)
def create_facility(
    payload: FacilityCreate,
    db: Session = Depends(get_db),
) -> FacilityResponse:
    return FacilityResponse.model_validate(FacilityService.create_facility(db, payload))


@router.put("/{facility_id}", response_model=FacilityResponse, summary="Update a healthcare facility")
def update_facility(
    facility_id: int,
    payload: FacilityUpdate,
    db: Session = Depends(get_db),
) -> FacilityResponse:
    return FacilityResponse.model_validate(FacilityService.update_facility(db, facility_id, payload))


@router.delete(
    "/{facility_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a healthcare facility",
)
def delete_facility(facility_id: int, db: Session = Depends(get_db)) -> Response:
    FacilityService.delete_facility(db, facility_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
