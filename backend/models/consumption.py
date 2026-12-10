from datetime import date
from typing import TYPE_CHECKING
from sqlalchemy import CheckConstraint, Date, ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.connection import Base

if TYPE_CHECKING:
    from models.facility import HealthcareFacility
    from models.medicine import Medicine


class StockConsumptionHistory(Base):
    """Historical medicine dispensing / consumption log per facility."""

    __tablename__ = "stock_consumption_history"
    __table_args__ = (
        CheckConstraint("consumed_quantity > 0", name="ck_consumption_qty_positive"),
    )

    consumption_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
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
    consumed_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    consumption_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)

    facility: Mapped["HealthcareFacility"] = relationship(back_populates="consumptions")
    medicine: Mapped["Medicine"] = relationship(back_populates="consumptions")
