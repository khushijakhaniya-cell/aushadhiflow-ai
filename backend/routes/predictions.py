from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.prediction import (
    RiskLevel,
    StockoutPredictionItem,
    StockoutPredictionListResponse,
    StockoutPredictionSummary,
)
from services.prediction_service import PredictionService

router = APIRouter(prefix="/api/predictions", tags=["Stockout Predictions"])


@router.get(
    "/summary",
    response_model=StockoutPredictionSummary,
    summary="Get stockout risk summary and methodology metadata",
)
def get_prediction_summary(
    lookback_days: int = Query(30, ge=7, le=365, description="Historical consumption lookback window in days"),
    db: Session = Depends(get_db),
) -> StockoutPredictionSummary:
    return PredictionService.get_prediction_summary(db=db, lookback_days=lookback_days)


@router.get(
    "/stockout",
    response_model=StockoutPredictionListResponse,
    summary="Compute explainable stockout predictions across inventory records",
)
def get_stockout_predictions(
    facility_id: Optional[int] = Query(None, gt=0),
    medicine_id: Optional[int] = Query(None, gt=0),
    risk_level: Optional[RiskLevel] = Query(None),
    lookback_days: int = Query(30, ge=7, le=365),
    db: Session = Depends(get_db),
) -> StockoutPredictionListResponse:
    return PredictionService.get_stockout_predictions(
        db=db,
        facility_id=facility_id,
        medicine_id=medicine_id,
        risk_level=risk_level,
        lookback_days=lookback_days,
    )


@router.get(
    "/stockout/{inventory_id}",
    response_model=StockoutPredictionItem,
    summary="Get detailed explainable stockout prediction for a single inventory record",
)
def get_stockout_prediction_by_inventory(
    inventory_id: int,
    lookback_days: int = Query(30, ge=7, le=365),
    db: Session = Depends(get_db),
) -> StockoutPredictionItem:
    return PredictionService.get_prediction_by_inventory(
        db=db,
        inventory_id=inventory_id,
        lookback_days=lookback_days,
    )
