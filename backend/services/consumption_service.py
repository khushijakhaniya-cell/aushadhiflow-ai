from datetime import datetime, timezone
from typing import List, Optional
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from models.consumption import StockConsumptionHistory
from models.inventory import Inventory
from schemas.consumption import ConsumptionCreate, ConsumptionResponse, ConsumptionUpdate
from services.validators import commit_or_rollback, require_facility, require_medicine


class ConsumptionService:
    """Records and queries medicine consumption with non-negative stock enforcement."""

    @staticmethod
    def _to_response(record: StockConsumptionHistory) -> ConsumptionResponse:
        return ConsumptionResponse(
            consumption_id=record.consumption_id,
            facility_id=record.facility_id,
            medicine_id=record.medicine_id,
            consumed_quantity=record.consumed_quantity,
            consumption_date=record.consumption_date,
            facility_name=record.facility.facility_name if record.facility else None,
            medicine_name=record.medicine.medicine_name if record.medicine else None,
        )

    @staticmethod
    def list_consumptions(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
    ) -> List[ConsumptionResponse]:
        stmt = (
            select(StockConsumptionHistory)
            .options(
                joinedload(StockConsumptionHistory.facility),
                joinedload(StockConsumptionHistory.medicine),
            )
            .order_by(
                StockConsumptionHistory.consumption_date.desc(),
                StockConsumptionHistory.consumption_id.desc(),
            )
        )
        if facility_id is not None:
            stmt = stmt.where(StockConsumptionHistory.facility_id == facility_id)
        if medicine_id is not None:
            stmt = stmt.where(StockConsumptionHistory.medicine_id == medicine_id)
        return [ConsumptionService._to_response(r) for r in db.scalars(stmt).all()]

    @staticmethod
    def get_consumption(db: Session, consumption_id: int) -> ConsumptionResponse:
        record = db.scalar(
            select(StockConsumptionHistory)
            .options(
                joinedload(StockConsumptionHistory.facility),
                joinedload(StockConsumptionHistory.medicine),
            )
            .where(StockConsumptionHistory.consumption_id == consumption_id)
        )
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Consumption record with id {consumption_id} was not found.",
            )
        return ConsumptionService._to_response(record)

    @staticmethod
    def record_consumption(db: Session, payload: ConsumptionCreate) -> ConsumptionResponse:
        require_facility(db, payload.facility_id)
        require_medicine(db, payload.medicine_id)

        if payload.deduct_inventory:
            inventory = db.scalar(
                select(Inventory).where(
                    Inventory.facility_id == payload.facility_id,
                    Inventory.medicine_id == payload.medicine_id,
                )
            )
            if inventory is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"No inventory record exists for facility_id={payload.facility_id} "
                        f"and medicine_id={payload.medicine_id}."
                    ),
                )
            if inventory.available_quantity < payload.consumed_quantity:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Insufficient available inventory ({inventory.available_quantity}) "
                        f"to consume {payload.consumed_quantity} units."
                    ),
                )
            inventory.available_quantity -= payload.consumed_quantity
            inventory.last_updated = datetime.now(timezone.utc)

        record = StockConsumptionHistory(
            facility_id=payload.facility_id,
            medicine_id=payload.medicine_id,
            consumed_quantity=payload.consumed_quantity,
            consumption_date=payload.consumption_date,
        )
        db.add(record)
        commit_or_rollback(db, conflict_detail="Failed to record medicine consumption.")
        return ConsumptionService.get_consumption(db, record.consumption_id)

    @staticmethod
    def update_consumption(
        db: Session,
        consumption_id: int,
        payload: ConsumptionUpdate,
    ) -> ConsumptionResponse:
        record = db.get(StockConsumptionHistory, consumption_id)
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Consumption record with id {consumption_id} was not found.",
            )
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(record, field, value)
        commit_or_rollback(db, conflict_detail="Failed to update consumption record.")
        return ConsumptionService.get_consumption(db, consumption_id)

    @staticmethod
    def delete_consumption(db: Session, consumption_id: int) -> None:
        record = db.get(StockConsumptionHistory, consumption_id)
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Consumption record with id {consumption_id} was not found.",
            )
        db.delete(record)
        commit_or_rollback(db, conflict_detail="Failed to delete consumption record.")
