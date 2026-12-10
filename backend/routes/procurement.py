from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.procurement import (
    ProcurementCreate,
    ProcurementInsightsResponse,
    ProcurementOrderCreate,
    ProcurementRecommendationsResponse,
    ProcurementResponse,
    ProcurementStatusUpdate,
    ProcurementSummaryResponse,
    ProcurementUpdate,
    ReorderPriority,
)
from services.procurement_service import ProcurementService

router = APIRouter(prefix="/api/procurement", tags=["Procurement Planning"])


@router.get(
    "/recommendations",
    response_model=ProcurementRecommendationsResponse,
    summary="Compute redistribution-aware procurement recommendations and supplier intelligence",
)
def get_procurement_recommendations(
    facility_id: Optional[int] = Query(None, gt=0),
    medicine_id: Optional[int] = Query(None, gt=0),
    priority: Optional[ReorderPriority] = Query(None),
    coverage_days: int = Query(30, ge=7, le=180),
    db: Session = Depends(get_db),
) -> ProcurementRecommendationsResponse:
    return ProcurementService.get_recommendations(
        db=db,
        facility_id=facility_id,
        medicine_id=medicine_id,
        priority=priority,
        coverage_days=coverage_days,
    )


@router.get(
    "/summary",
    response_model=ProcurementSummaryResponse,
    summary="Get procurement workflow and recommendation summary",
)
def get_procurement_summary(
    coverage_days: int = Query(30, ge=7, le=180),
    db: Session = Depends(get_db),
) -> ProcurementSummaryResponse:
    return ProcurementService.get_summary(db=db, coverage_days=coverage_days)


@router.get(
    "/insights",
    response_model=ProcurementInsightsResponse,
    summary="Generate deterministic explainable procurement & supply-chain insights",
)
def get_procurement_insights(
    coverage_days: int = Query(30, ge=7, le=180),
    db: Session = Depends(get_db),
) -> ProcurementInsightsResponse:
    return ProcurementService.get_insights(db=db, coverage_days=coverage_days)


@router.post(
    "/orders",
    response_model=ProcurementResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new planned procurement order with duplicate-order protection",
)
def create_planned_procurement_order(
    payload: ProcurementOrderCreate,
    db: Session = Depends(get_db),
) -> ProcurementResponse:
    return ProcurementService.create_planned_order(db=db, payload=payload)


@router.put(
    "/{procurement_id}/status",
    response_model=ProcurementResponse,
    summary="Update procurement order status and atomically confirm received stock",
)
def update_procurement_order_status(
    procurement_id: int,
    payload: ProcurementStatusUpdate,
    db: Session = Depends(get_db),
) -> ProcurementResponse:
    return ProcurementService.update_order(
        db=db,
        procurement_id=procurement_id,
        payload=ProcurementUpdate(
            order_status=payload.order_status,
            received_quantity=payload.received_quantity,
        ),
    )


@router.get("", response_model=List[ProcurementResponse], summary="List procurement orders")
def list_procurement_orders(
    facility_id: Optional[int] = Query(None, gt=0),
    order_status: Optional[str] = Query(None),
    medicine_id: Optional[int] = Query(None, gt=0),
    db: Session = Depends(get_db),
) -> List[ProcurementResponse]:
    return ProcurementService.list_orders(db, facility_id, order_status, medicine_id)


@router.get("/{procurement_id}", response_model=ProcurementResponse, summary="Get a procurement order")
def get_procurement_order(
    procurement_id: int,
    db: Session = Depends(get_db),
) -> ProcurementResponse:
    return ProcurementService.get_order(db, procurement_id)


@router.post(
    "",
    response_model=ProcurementResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a procurement order",
)
def create_procurement_order(
    payload: ProcurementCreate,
    db: Session = Depends(get_db),
) -> ProcurementResponse:
    return ProcurementService.create_order(db, payload)


@router.put("/{procurement_id}", response_model=ProcurementResponse, summary="Update a procurement order")
def update_procurement_order(
    procurement_id: int,
    payload: ProcurementUpdate,
    db: Session = Depends(get_db),
) -> ProcurementResponse:
    return ProcurementService.update_order(db, procurement_id, payload)


@router.delete(
    "/{procurement_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a procurement order",
)
def delete_procurement_order(procurement_id: int, db: Session = Depends(get_db)) -> Response:
    ProcurementService.delete_order(db, procurement_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
