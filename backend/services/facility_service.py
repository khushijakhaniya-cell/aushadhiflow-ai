from typing import List, Optional
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from models.facility import HealthcareFacility
from models.inventory import Inventory
from schemas.facility import FacilityCreate, FacilityStockSummary, FacilityUpdate
from services.validators import commit_or_rollback, require_facility


class FacilityService:
    """CRUD and stock aggregation operations for healthcare facilities."""

    @staticmethod
    def list_facilities(
        db: Session,
        facility_type: Optional[str] = None,
        search: Optional[str] = None,
    ) -> List[HealthcareFacility]:
        stmt = select(HealthcareFacility).order_by(HealthcareFacility.facility_id)
        if facility_type:
            stmt = stmt.where(HealthcareFacility.facility_type.ilike(f"%{facility_type.strip()}%"))
        if search:
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(
                HealthcareFacility.facility_name.ilike(pattern)
                | HealthcareFacility.location.ilike(pattern)
            )
        return list(db.scalars(stmt).all())

    @staticmethod
    def get_facility(db: Session, facility_id: int) -> HealthcareFacility:
        return require_facility(db, facility_id)

    @staticmethod
    def create_facility(db: Session, payload: FacilityCreate) -> HealthcareFacility:
        facility = HealthcareFacility(**payload.model_dump())
        db.add(facility)
        commit_or_rollback(
            db,
            conflict_detail=(
                f"Facility '{payload.facility_name}' at '{payload.location}' already exists."
            ),
        )
        db.refresh(facility)
        return facility

    @staticmethod
    def update_facility(
        db: Session,
        facility_id: int,
        payload: FacilityUpdate,
    ) -> HealthcareFacility:
        facility = require_facility(db, facility_id)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(facility, field, value)
        commit_or_rollback(
            db,
            conflict_detail="Updated facility name and location conflict with an existing facility.",
        )
        db.refresh(facility)
        return facility

    @staticmethod
    def delete_facility(db: Session, facility_id: int) -> None:
        facility = require_facility(db, facility_id)
        db.delete(facility)
        commit_or_rollback(
            db,
            conflict_detail=(
                "Cannot delete facility because it is referenced by procurement, "
                "consumption, or redistribution records."
            ),
        )

    @staticmethod
    def calculate_total_stock_per_facility(
        db: Session,
        facility_id: int,
    ) -> FacilityStockSummary:
        facility = require_facility(db, facility_id)
        items = list(
            db.scalars(
                select(Inventory)
                .options(joinedload(Inventory.medicine))
                .where(Inventory.facility_id == facility_id)
            ).all()
        )

        total_available = sum(item.available_quantity for item in items)
        total_reserved = sum(item.reserved_quantity for item in items)
        critical_stock_skus = 0
        warning_stock_skus = 0
        adequate_stock_skus = 0

        for item in items:
            if item.medicine is None:
                continue
            min_level = item.medicine.minimum_stock_level
            if item.available_quantity <= 0 or item.available_quantity < min_level * 0.5:
                critical_stock_skus += 1
            elif item.available_quantity < min_level:
                warning_stock_skus += 1
            else:
                adequate_stock_skus += 1

        low_stock_skus = critical_stock_skus + warning_stock_skus

        return FacilityStockSummary(
            facility_id=facility.facility_id,
            facility_name=facility.facility_name,
            total_skus=len(items),
            total_available_quantity=total_available,
            total_reserved_quantity=total_reserved,
            total_stock_quantity=total_available + total_reserved,
            low_stock_skus=low_stock_skus,
            critical_stock_skus=critical_stock_skus,
            warning_stock_skus=warning_stock_skus,
            adequate_stock_skus=adequate_stock_skus,
        )
