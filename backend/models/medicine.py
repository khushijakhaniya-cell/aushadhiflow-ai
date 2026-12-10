from typing import TYPE_CHECKING, List
from sqlalchemy import CheckConstraint, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.connection import Base

if TYPE_CHECKING:
    from models.batch import MedicineBatch
    from models.consumption import StockConsumptionHistory
    from models.inventory import Inventory
    from models.procurement import ProcurementRecord
    from models.redistribution import RedistributionRecord


class Medicine(Base):
    """Catalog entry for a tracked medicine SKU."""

    __tablename__ = "medicines"
    __table_args__ = (
        UniqueConstraint("medicine_name", "generic_name", "unit", name="uq_medicine_identity"),
        CheckConstraint("minimum_stock_level >= 0", name="ck_medicine_min_stock_non_negative"),
    )

    medicine_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    medicine_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    generic_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    unit: Mapped[str] = mapped_column(String(50), nullable=False)
    minimum_stock_level: Mapped[int] = mapped_column(Integer, nullable=False, default=50)

    inventory_items: Mapped[List["Inventory"]] = relationship(
        back_populates="medicine",
        cascade="all, delete-orphan",
    )
    batches: Mapped[List["MedicineBatch"]] = relationship(
        back_populates="medicine",
        cascade="all, delete-orphan",
    )
    procurements: Mapped[List["ProcurementRecord"]] = relationship(
        back_populates="medicine",
    )
    consumptions: Mapped[List["StockConsumptionHistory"]] = relationship(
        back_populates="medicine",
    )
    redistributions: Mapped[List["RedistributionRecord"]] = relationship(
        back_populates="medicine",
    )
