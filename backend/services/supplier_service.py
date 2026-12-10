from typing import List, Optional
from sqlalchemy import select
from sqlalchemy.orm import Session

from models.supplier import Supplier
from schemas.supplier import SupplierCreate, SupplierUpdate
from services.validators import commit_or_rollback, require_supplier


class SupplierService:
    """CRUD operations for pharmaceutical suppliers."""

    @staticmethod
    def list_suppliers(db: Session, search: Optional[str] = None) -> List[Supplier]:
        stmt = select(Supplier).order_by(Supplier.supplier_id)
        if search:
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(
                Supplier.supplier_name.ilike(pattern) | Supplier.location.ilike(pattern)
            )
        return list(db.scalars(stmt).all())

    @staticmethod
    def get_supplier(db: Session, supplier_id: int) -> Supplier:
        return require_supplier(db, supplier_id)

    @staticmethod
    def create_supplier(db: Session, payload: SupplierCreate) -> Supplier:
        supplier = Supplier(**payload.model_dump())
        db.add(supplier)
        commit_or_rollback(
            db,
            conflict_detail=f"Supplier '{payload.supplier_name}' already exists.",
        )
        db.refresh(supplier)
        return supplier

    @staticmethod
    def update_supplier(
        db: Session,
        supplier_id: int,
        payload: SupplierUpdate,
    ) -> Supplier:
        supplier = require_supplier(db, supplier_id)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(supplier, field, value)
        commit_or_rollback(
            db,
            conflict_detail="Updated supplier name conflicts with an existing supplier.",
        )
        db.refresh(supplier)
        return supplier

    @staticmethod
    def delete_supplier(db: Session, supplier_id: int) -> None:
        supplier = require_supplier(db, supplier_id)
        db.delete(supplier)
        commit_or_rollback(
            db,
            conflict_detail="Cannot delete supplier because it is referenced by procurement records.",
        )
