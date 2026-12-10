from typing import List, Optional
from sqlalchemy import select
from sqlalchemy.orm import Session

from models.medicine import Medicine
from schemas.medicine import MedicineCreate, MedicineUpdate
from services.validators import commit_or_rollback, require_medicine


class MedicineService:
    """CRUD and catalog queries for medicines."""

    @staticmethod
    def list_medicines(
        db: Session,
        category: Optional[str] = None,
        search: Optional[str] = None,
    ) -> List[Medicine]:
        stmt = select(Medicine).order_by(Medicine.medicine_id)
        if category:
            stmt = stmt.where(Medicine.category.ilike(f"%{category.strip()}%"))
        if search:
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(
                Medicine.medicine_name.ilike(pattern) | Medicine.generic_name.ilike(pattern)
            )
        return list(db.scalars(stmt).all())

    @staticmethod
    def get_medicine(db: Session, medicine_id: int) -> Medicine:
        return require_medicine(db, medicine_id)

    @staticmethod
    def create_medicine(db: Session, payload: MedicineCreate) -> Medicine:
        medicine = Medicine(**payload.model_dump())
        db.add(medicine)
        commit_or_rollback(
            db,
            conflict_detail=(
                f"Medicine '{payload.medicine_name}' ({payload.generic_name}, {payload.unit}) "
                "already exists."
            ),
        )
        db.refresh(medicine)
        return medicine

    @staticmethod
    def update_medicine(
        db: Session,
        medicine_id: int,
        payload: MedicineUpdate,
    ) -> Medicine:
        medicine = require_medicine(db, medicine_id)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(medicine, field, value)
        commit_or_rollback(
            db,
            conflict_detail="Updated medicine details conflict with an existing catalog record.",
        )
        db.refresh(medicine)
        return medicine

    @staticmethod
    def delete_medicine(db: Session, medicine_id: int) -> None:
        medicine = require_medicine(db, medicine_id)
        db.delete(medicine)
        commit_or_rollback(
            db,
            conflict_detail=(
                "Cannot delete medicine because it is referenced by procurement, "
                "consumption, or redistribution history."
            ),
        )
