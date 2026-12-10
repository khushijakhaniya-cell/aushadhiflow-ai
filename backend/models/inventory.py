from datetime import datetime, timezone
from typing import TYPE_CHECKING
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.connection import Base

if TYPE_CHECKING:
    from models.facility import HealthcareFacility
    from models.medicine import Medicine


class Inventory(Base):
    """Current available and reserved stock per facility and medicine."""

    __tablename__ = "inventory"
    __table_args__ = (
        UniqueConstraint("facility_id", "medicine_id", name="uq_inventory_facility_medicine"),
        CheckConstraint("available_quantity >= 0", name="ck_inventory_available_non_negative"),
        CheckConstraint("reserved_quantity >= 0", name="ck_inventory_reserved_non_negative"),
    )

    inventory_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    facility_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("healthcare_facilities.facility_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    medicine_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("medicines.medicine_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    available_quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    reserved_quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_updated: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    facility: Mapped["HealthcareFacility"] = relationship(back_populates="inventory_items")
    medicine: Mapped["Medicine"] = relationship(back_populates="inventory_items")
