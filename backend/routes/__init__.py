from routes.batches import router as batches_router
from routes.consumption import router as consumption_router
from routes.expiry import router as expiry_router
from routes.facilities import router as facilities_router
from routes.health import router as health_router
from routes.inventory import router as inventory_router
from routes.medicines import router as medicines_router
from routes.predictions import router as predictions_router
from routes.procurement import router as procurement_router
from routes.redistribution import router as redistribution_router
from routes.simulator import analytics_router, router as simulator_router
from routes.suppliers import router as suppliers_router

__all__ = [
    "analytics_router",
    "batches_router",
    "consumption_router",
    "expiry_router",
    "facilities_router",
    "health_router",
    "inventory_router",
    "medicines_router",
    "predictions_router",
    "procurement_router",
    "redistribution_router",
    "simulator_router",
    "suppliers_router",
]
