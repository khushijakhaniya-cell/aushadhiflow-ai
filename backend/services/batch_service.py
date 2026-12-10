from datetime import date, timedelta
from typing import List, Literal, Optional
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from models.batch import MedicineBatch
from schemas.batch import BatchCreate, BatchExpiryInfo, BatchResponse, BatchUpdate
from services.validators import commit_or_rollback, require_facility, require_medicine


class BatchService:
    """CRUD and expiry intelligence retrieval for medicine batches."""

    @staticmethod
    def _to_response(batch: MedicineBatch) -> BatchResponse:
        return BatchResponse(
            batch_id=batch.batch_id,
            medicine_id=batch.medicine_id,
            facility_id=batch.facility_id,
            batch_number=batch.batch_number,
            quantity=batch.quantity,
            manufacturing_date=batch.manufacturing_date,
            expiry_date=batch.expiry_date,
            medicine_name=batch.medicine.medicine_name if batch.medicine else None,
            facility_name=batch.facility.facility_name if batch.facility else None,
        )

    @staticmethod
    def list_batches(
        db: Session,
        facility_id: Optional[int] = None,
        medicine_id: Optional[int] = None,
    ) -> List[BatchResponse]:
        stmt = (
            select(MedicineBatch)
            .options(joinedload(MedicineBatch.facility), joinedload(MedicineBatch.medicine))
            .order_by(MedicineBatch.expiry_date, MedicineBatch.batch_id)
        )
        if facility_id is not None:
            stmt = stmt.where(MedicineBatch.facility_id == facility_id)
        if medicine_id is not None:
            stmt = stmt.where(MedicineBatch.medicine_id == medicine_id)
        return [BatchService._to_response(b) for b in db.scalars(stmt).all()]

    @staticmethod
    def get_batch(db: Session, batch_id: int) -> BatchResponse:
        batch = db.scalar(
            select(MedicineBatch)
            .options(joinedload(MedicineBatch.facility), joinedload(MedicineBatch.medicine))
            .where(MedicineBatch.batch_id == batch_id)
        )
        if batch is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Medicine batch with id {batch_id} was not found.",
            )
        return BatchService._to_response(batch)

    @staticmethod
    def create_batch(db: Session, payload: BatchCreate) -> BatchResponse:
        require_facility(db, payload.facility_id)
        require_medicine(db, payload.medicine_id)

        batch = MedicineBatch(**payload.model_dump())
        db.add(batch)
        commit_or_rollback(
            db,
            conflict_detail=(
                f"Batch '{payload.batch_number}' already exists for facility_id={payload.facility_id} "
                f"and medicine_id={payload.medicine_id}."
            ),
        )
        return BatchService.get_batch(db, batch.batch_id)

    @staticmethod
    def update_batch(
        db: Session,
        batch_id: int,
        payload: BatchUpdate,
    ) -> BatchResponse:
        batch = db.get(MedicineBatch, batch_id)
        if batch is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Medicine batch with id {batch_id} was not found.",
            )

        updates = payload.model_dump(exclude_unset=True)
        new_mfg = updates.get("manufacturing_date", batch.manufacturing_date)
        new_exp = updates.get("expiry_date", batch.expiry_date)
        if new_exp <= new_mfg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="expiry_date must be later than manufacturing_date.",
            )

        for field, value in updates.items():
            setattr(batch, field, value)

        commit_or_rollback(
            db,
            conflict_detail="Updated batch conflicts with an existing batch number at this facility.",
        )
        return BatchService.get_batch(db, batch_id)

    @staticmethod
    def delete_batch(db: Session, batch_id: int) -> None:
        batch = db.get(MedicineBatch, batch_id)
        if batch is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Medicine batch with id {batch_id} was not found.",
            )
        db.delete(batch)
        commit_or_rollback(db, conflict_detail="Failed to delete medicine batch.")

    @staticmethod
    def get_batch_expiry_info(
        db: Session,
        within_days: Optional[int] = 90,
        facility_id: Optional[int] = None,
        include_expired: bool = True,
    ) -> List[BatchExpiryInfo]:
        today = date.today()
        stmt = (
            select(MedicineBatch)
            .options(joinedload(MedicineBatch.facility), joinedload(MedicineBatch.medicine))
            .order_by(MedicineBatch.expiry_date, MedicineBatch.batch_id)
        )
        if facility_id is not None:
            require_facility(db, facility_id)
            stmt = stmt.where(MedicineBatch.facility_id == facility_id)
        if within_days is not None:
            cutoff = today + timedelta(days=within_days)
            stmt = stmt.where(MedicineBatch.expiry_date <= cutoff)
        if not include_expired:
            stmt = stmt.where(MedicineBatch.expiry_date >= today)

        batches = list(db.scalars(stmt).all())
        results: List[BatchExpiryInfo] = []
        for batch in batches:
            days_left = (batch.expiry_date - today).days
            expiry_status: Literal["expired", "critical", "warning", "healthy"]
            if days_left < 0:
                expiry_status = "expired"
            elif days_left <= 30:
                expiry_status = "critical"
            elif days_left <= 60:
                expiry_status = "warning"
            else:
                expiry_status = "healthy"

            results.append(
                BatchExpiryInfo(
                    batch_id=batch.batch_id,
                    batch_number=batch.batch_number,
                    medicine_id=batch.medicine_id,
                    medicine_name=batch.medicine.medicine_name if batch.medicine else "",
                    facility_id=batch.facility_id,
                    facility_name=batch.facility.facility_name if batch.facility else "",
                    quantity=batch.quantity,
                    manufacturing_date=batch.manufacturing_date,
                    expiry_date=batch.expiry_date,
                    days_until_expiry=days_left,
                    expiry_status=expiry_status,
                )
            )
        return results
