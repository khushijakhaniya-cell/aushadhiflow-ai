from typing import List, Optional
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from models.inventory import Inventory
from schemas.inventory import (
    InventoryAvailabilityCheck,
    InventoryCreate,
    InventoryResponse,
    InventoryUpdate,
)
from services.validators import commit_or_rollback, require_facility, require_medicine


class InventoryService:
    """Manages per-facility medicine inventory with strict non-negative guards."""

    @staticmethod
    def _to_response(item: Inventory) -> InventoryResponse:
        return InventoryResponse(
            inventory_id=item.inventory_id,
            facility_id=item.facility_id,
            medicine_id=item.medicine_id,
            available_quantity=item.available_quantity,
            reserved_quantity=item.reserved_quantity,
            last_updated=item.last_updated,
            facility_name=item.facility.facility_name if item.facility else None,
            medicine_name=item.medicine.medicine_name if item.medicine else None,
            generic_name=item.medicine.generic_name if item.medicine else None,
            category=item.medicine.category if item.medicine else None,
            unit=item.medicine.unit if item.medicine else None,
            minimum_stock_level=item.medicine.minimum_stock_level if item.medicine else None,
        )

    @staticmethod
    def list_inventory(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
        low_stock_only: bool = False,
    ) -> List[InventoryResponse]:
        stmt = (
            select(Inventory)
            .options(joinedload(Inventory.facility), joinedload(Inventory.medicine))
            .order_by(Inventory.inventory_id)
        )
        if facility_id is not None:
            stmt = stmt.where(Inventory.facility_id == facility_id)
        if medicine_id is not None:
            stmt = stmt.where(Inventory.medicine_id == medicine_id)

        items = list(db.scalars(stmt).all())
        if low_stock_only:
            items = [
                item
                for item in items
                if item.medicine is not None
                and item.available_quantity < item.medicine.minimum_stock_level
            ]
        return [InventoryService._to_response(item) for item in items]

    @staticmethod
    def get_inventory(db: Session, inventory_id: int) -> InventoryResponse:
        item = db.scalar(
            select(Inventory)
            .options(joinedload(Inventory.facility), joinedload(Inventory.medicine))
            .where(Inventory.inventory_id == inventory_id)
        )
        if item is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Inventory record with id {inventory_id} was not found.",
            )
        return InventoryService._to_response(item)

    @staticmethod
    def create_inventory(db: Session, payload: InventoryCreate) -> InventoryResponse:
        require_facility(db, payload.facility_id)
        require_medicine(db, payload.medicine_id)

        existing = db.scalar(
            select(Inventory).where(
                Inventory.facility_id == payload.facility_id,
                Inventory.medicine_id == payload.medicine_id,
            )
        )
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Inventory record already exists for facility_id={payload.facility_id} "
                    f"and medicine_id={payload.medicine_id}."
                ),
            )

        item = Inventory(**payload.model_dump())
        db.add(item)
        commit_or_rollback(db, conflict_detail="Duplicate or invalid inventory record.")
        return InventoryService.get_inventory(db, item.inventory_id)

    @staticmethod
    def update_inventory(
        db: Session,
        inventory_id: int,
        payload: InventoryUpdate,
    ) -> InventoryResponse:
        item = db.get(Inventory, inventory_id)
        if item is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Inventory record with id {inventory_id} was not found.",
            )

        updates = payload.model_dump(exclude_unset=True)
        for field, value in updates.items():
            if value is not None and value < 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"{field} cannot be negative.",
                )
            setattr(item, field, value)

        commit_or_rollback(db, conflict_detail="Failed to update inventory record.")
        return InventoryService.get_inventory(db, inventory_id)

    @staticmethod
    def delete_inventory(db: Session, inventory_id: int) -> None:
        item = db.get(Inventory, inventory_id)
        if item is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Inventory record with id {inventory_id} was not found.",
            )
        db.delete(item)
        commit_or_rollback(db, conflict_detail="Failed to delete inventory record.")

    @staticmethod
    def check_available_inventory(
        db: Session,
        facility_id: int,
        medicine_id: int,
    ) -> InventoryAvailabilityCheck:
        require_facility(db, facility_id)
        medicine = require_medicine(db, medicine_id)

        item = db.scalar(
            select(Inventory).where(
                Inventory.facility_id == facility_id,
                Inventory.medicine_id == medicine_id,
            )
        )
        if item is None:
            return InventoryAvailabilityCheck(
                facility_id=facility_id,
                medicine_id=medicine_id,
                exists=False,
                available_quantity=0,
                reserved_quantity=0,
                minimum_stock_level=medicine.minimum_stock_level,
                is_below_minimum=True,
            )

        return InventoryAvailabilityCheck(
            facility_id=facility_id,
            medicine_id=medicine_id,
            exists=True,
            available_quantity=item.available_quantity,
            reserved_quantity=item.reserved_quantity,
            minimum_stock_level=medicine.minimum_stock_level,
            is_below_minimum=item.available_quantity < medicine.minimum_stock_level,
        )
