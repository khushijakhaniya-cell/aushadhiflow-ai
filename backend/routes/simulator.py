from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database.connection import get_db
from schemas.simulator import (
    AnalyticsOverviewResponse,
    CrisisScenarioPreset,
    CrisisSimulationRequest,
    CrisisSimulationResponse,
    SimulatorHealthResponse,
)
from services.simulator_service import SimulatorService

router = APIRouter(prefix="/api/simulator", tags=["Crisis Simulator"])


@router.get(
    "/health",
    response_model=SimulatorHealthResponse,
    summary="Check Crisis Simulator isolation status and readiness",
)
def get_simulator_health(db: Session = Depends(get_db)) -> SimulatorHealthResponse:
    return SimulatorService.get_health(db)


@router.get(
    "/scenarios",
    response_model=List[CrisisScenarioPreset],
    summary="List predefined crisis simulation scenarios",
)
def get_simulator_scenarios() -> List[CrisisScenarioPreset]:
    return SimulatorService.get_scenarios()


@router.post(
    "/run",
    response_model=CrisisSimulationResponse,
    summary="Run an isolated in-memory crisis simulation without modifying live database records",
)
def run_crisis_simulation(
    payload: CrisisSimulationRequest,
    db: Session = Depends(get_db),
) -> CrisisSimulationResponse:
    return SimulatorService.run_simulation(db=db, payload=payload)


analytics_router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@analytics_router.get(
    "/overview",
    response_model=AnalyticsOverviewResponse,
    summary="Get historical and operational analytics aggregated from SQLite",
)
def get_analytics_overview(db: Session = Depends(get_db)) -> AnalyticsOverviewResponse:
    return SimulatorService.get_analytics_overview(db)
