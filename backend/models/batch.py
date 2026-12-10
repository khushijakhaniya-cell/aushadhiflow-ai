from datetime import date
from typing import TYPE_CHECKING
from sqlalchemy import CheckConstraint, Date, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.connection import Base

if TYPE_CHECKING:
    from models.facility import HealthcareFacility
    from models.medicine import Medicine


class MedicineBatch(Base):
    """Batch-level tracking with manufacturing and expiry dates."""

    __tablename__ = "medicine_batches"
    __table_args__ = (
        UniqueConstraint(
            "facility_id",
            "medicine_id",
            "batch_number",
            name="uq_batch_facility_medicine_number",
        ),
        CheckConstraint("quantity >= 0", name="ck_batch_quantity_non_negative"),
        CheckConstraint("expiry_date > manufacturing_date", name="ck_batch_expiry_after_mfg"),
    )

    batch_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    medicine_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("medicines.medicine_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    facility_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("healthcare_facilities.facility_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    batch_number: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    manufacturing_date: Mapped[date] = mapped_column(Date, nullable=False)
    expiry_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)

    medicine: Mapped["Medicine"] = relationship(back_populates="batches")
    facility: Mapped["HealthcareFacility"] = relationship(back_populates="batches")
