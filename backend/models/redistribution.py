from datetime import datetime, timezone
from typing import TYPE_CHECKING
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.connection import Base

if TYPE_CHECKING:
    from models.facility import HealthcareFacility
    from models.medicine import Medicine


class RedistributionRecord(Base):
    """Inter-facility medicine stock transfer record."""

    __tablename__ = "redistribution_records"
    __table_args__ = (
        CheckConstraint("transfer_quantity > 0", name="ck_redistribution_qty_positive"),
        CheckConstraint(
            "source_facility_id != destination_facility_id",
            name="ck_redistribution_distinct_facilities",
        ),
    )

    redistribution_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    source_facility_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("healthcare_facilities.facility_id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    destination_facility_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("healthcare_facilities.facility_id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    medicine_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("medicines.medicine_id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    transfer_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    transfer_status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="pending",
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    source_facility: Mapped["HealthcareFacility"] = relationship(
        foreign_keys=[source_facility_id],
        back_populates="outgoing_redistributions",
    )
    destination_facility: Mapped["HealthcareFacility"] = relationship(
        foreign_keys=[destination_facility_id],
        back_populates="incoming_redistributions",
    )
    medicine: Mapped["Medicine"] = relationship(back_populates="redistributions")
