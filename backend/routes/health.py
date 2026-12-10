from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from config import Settings, get_settings
from database.connection import get_db
from schemas.health import HealthResponse, PlatformInfoResponse
from services.health_service import HealthService

router = APIRouter(prefix="/api", tags=["Platform Health"])


@router.get("/health", response_model=HealthResponse, summary="Check API and SQLite status")
def get_health(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> HealthResponse:
    return HealthService.check_health(db=db, settings=settings)


@router.get("/platform", response_model=PlatformInfoResponse, summary="Get platform module registry")
def get_platform_info(
    settings: Settings = Depends(get_settings),
) -> PlatformInfoResponse:
    return HealthService.get_platform_info(settings=settings)
