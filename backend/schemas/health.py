from datetime import datetime
from typing import List
from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    app_name: str
    tagline: str
    version: str
    environment: str
    database_status: str
    timestamp: datetime


class ModuleStatus(BaseModel):
    id: str
    name: str
    route: str
    phase: int
    status: str


class PlatformInfoResponse(BaseModel):
    app_name: str
    tagline: str
    version: str
    modules: List[ModuleStatus]
