from datetime import date, datetime, timezone
from typing import TYPE_CHECKING, List
from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.connection import Base

if TYPE_CHECKING:
    from models.facility import HealthcareFacility
    from models.medicine import Medicine
    from models.supplier import Supplier


class ProcurementRecord(Base):
    """Purchase orders placed with suppliers for healthcare facilities."""

    __tablename__ = "procurement_records"
    __table_args__ = (
        CheckConstraint("ordered_quantity > 0", name="ck_procurement_qty_positive"),
        CheckConstraint(
            "expected_delivery_date >= order_date",
            name="ck_procurement_delivery_after_order",
        ),
    )

    procurement_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    facility_id: Mapped[int] = mapped_column(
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
    supplier_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("suppliers.supplier_id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    ordered_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    order_status: Mapped[str] = mapped_column(String(40), nullable=False, default="pending", index=True)
    order_date: Mapped[date] = mapped_column(Date, nullable=False)
    expected_delivery_date: Mapped[date] = mapped_column(Date, nullable=False)

    facility: Mapped["HealthcareFacility"] = relationship(back_populates="procurements")
    medicine: Mapped["Medicine"] = relationship(back_populates="procurements")
    supplier: Mapped["Supplier"] = relationship(back_populates="procurements")
    receipts: Mapped[List["ProcurementReceipt"]] = relationship(
        back_populates="procurement",
        cascade="all, delete-orphan",
    )


class ProcurementReceipt(Base):
    """Tracks confirmed partial and final received quantities per procurement order."""

    __tablename__ = "procurement_receipts"
    __table_args__ = (
        CheckConstraint("received_quantity > 0", name="ck_procurement_receipt_qty_positive"),
    )

    receipt_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    procurement_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("procurement_records.procurement_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    received_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    procurement: Mapped["ProcurementRecord"] = relationship(back_populates="receipts")
