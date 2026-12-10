from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import get_settings
from database.connection import SessionLocal, init_db
from database.seed import seed_demo_if_empty
from routes import (
    analytics_router,
    batches_router,
    consumption_router,
    expiry_router,
    facilities_router,
    health_router,
    inventory_router,
    medicines_router,
    predictions_router,
    procurement_router,
    redistribution_router,
    simulator_router,
    suppliers_router,
)

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    current_settings = get_settings()
    if current_settings.auto_seed_demo:
        with SessionLocal() as db:
            seed_demo_if_empty(db, enabled=current_settings.auto_seed_demo)
    yield


app = FastAPI(
    title=settings.app_name,
    description=(
        f"{settings.app_tagline} — Core REST API for Healthcare Facilities, Medicines, "
        "Inventory, Batches, Suppliers, Procurement, Consumption, and Redistribution."
    ),
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(facilities_router)
app.include_router(medicines_router)
app.include_router(inventory_router)
app.include_router(batches_router)
app.include_router(suppliers_router)
app.include_router(procurement_router)
app.include_router(consumption_router)
app.include_router(redistribution_router)
app.include_router(predictions_router)
app.include_router(expiry_router)
app.include_router(simulator_router)
app.include_router(analytics_router)


@app.get("/", tags=["Root"])
def read_root() -> dict[str, str]:
    return {
        "name": settings.app_name,
        "tagline": settings.app_tagline,
        "version": settings.app_version,
        "docs": "/docs",
        "health": "/api/health",
    }
