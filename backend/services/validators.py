from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from models.facility import HealthcareFacility
from models.medicine import Medicine
from models.supplier import Supplier


def require_facility(db: Session, facility_id: int, label: str = "Facility") -> HealthcareFacility:
    """Return a HealthcareFacility or raise HTTP 404."""
    facility = db.get(HealthcareFacility, facility_id)
    if facility is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{label} with id {facility_id} was not found.",
        )
    return facility


def require_medicine(db: Session, medicine_id: int) -> Medicine:
    """Return a Medicine or raise HTTP 404."""
    medicine = db.get(Medicine, medicine_id)
    if medicine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Medicine with id {medicine_id} was not found.",
        )
    return medicine


def require_supplier(db: Session, supplier_id: int) -> Supplier:
    """Return a Supplier or raise HTTP 404."""
    supplier = db.get(Supplier, supplier_id)
    if supplier is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Supplier with id {supplier_id} was not found.",
        )
    return supplier


def commit_or_rollback(
    db: Session,
    conflict_detail: str = "Operation violates uniqueness or database constraints.",
) -> None:
    """Commit the current transaction or roll back with a clean HTTP error."""
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=conflict_detail,
        ) from exc
    except Exception:
        db.rollback()
        raise
