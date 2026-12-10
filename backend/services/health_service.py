from datetime import datetime, timezone
from sqlalchemy import text
from sqlalchemy.orm import Session

from config import Settings
from schemas.health import HealthResponse, ModuleStatus, PlatformInfoResponse


PLATFORM_MODULES: list[ModuleStatus] = [
    ModuleStatus(id="dashboard", name="Dashboard", route="/", phase=1, status="foundation_ready"),
    ModuleStatus(id="inventory", name="Medicine Inventory", route="/inventory", phase=2, status="planned"),
    ModuleStatus(id="stockout", name="Stockout Prediction", route="/stockout-prediction", phase=3, status="planned"),
    ModuleStatus(id="expiry", name="Expiry Intelligence", route="/expiry-intelligence", phase=3, status="planned"),
    ModuleStatus(id="redistribution", name="Smart Redistribution", route="/redistribution", phase=4, status="planned"),
    ModuleStatus(id="procurement", name="Procurement Planning", route="/procurement", phase=4, status="planned"),
    ModuleStatus(id="ai-insights", name="AI Insights", route="/ai-insights", phase=5, status="planned"),
    ModuleStatus(id="facilities", name="Healthcare Facilities", route="/facilities", phase=2, status="planned"),
    ModuleStatus(id="reports", name="Reports & Analytics", route="/reports", phase=5, status="planned"),
    ModuleStatus(id="notifications", name="Notifications", route="/notifications", phase=2, status="planned"),
    ModuleStatus(id="crisis", name="Crisis Simulator", route="/crisis-simulator", phase=5, status="planned"),
]


class HealthService:
    """Provides system health and platform foundation metadata."""

    @staticmethod
    def check_health(db: Session, settings: Settings) -> HealthResponse:
        db_status = "connected"
        try:
            db.execute(text("SELECT 1"))
        except Exception:
            db_status = "disconnected"

        return HealthResponse(
            status="healthy" if db_status == "connected" else "degraded",
            app_name=settings.app_name,
            tagline=settings.app_tagline,
            version=settings.app_version,
            environment=settings.environment,
            database_status=db_status,
            timestamp=datetime.now(timezone.utc),
        )

    @staticmethod
    def get_platform_info(settings: Settings) -> PlatformInfoResponse:
        return PlatformInfoResponse(
            app_name=settings.app_name,
            tagline=settings.app_tagline,
            version=settings.app_version,
            modules=PLATFORM_MODULES,
        )
