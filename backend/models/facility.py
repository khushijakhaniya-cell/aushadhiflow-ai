from typing import TYPE_CHECKING, List
from sqlalchemy import Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.connection import Base

if TYPE_CHECKING:
    from models.batch import MedicineBatch
    from models.consumption import StockConsumptionHistory
    from models.inventory import Inventory
    from models.procurement import ProcurementRecord
    from models.redistribution import RedistributionRecord


class HealthcareFacility(Base):
    """Represents a hospital, clinic, PHC, or regional medicine depot."""

    __tablename__ = "healthcare_facilities"
    __table_args__ = (
        UniqueConstraint("facility_name", "location", name="uq_facility_name_location"),
    )

    facility_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    facility_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    facility_type: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    location: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    contact_info: Mapped[str] = mapped_column(String(200), nullable=False)

    inventory_items: Mapped[List["Inventory"]] = relationship(
        back_populates="facility",
        cascade="all, delete-orphan",
    )
    batches: Mapped[List["MedicineBatch"]] = relationship(
        back_populates="facility",
        cascade="all, delete-orphan",
    )
    procurements: Mapped[List["ProcurementRecord"]] = relationship(
        back_populates="facility",
    )
    consumptions: Mapped[List["StockConsumptionHistory"]] = relationship(
        back_populates="facility",
    )
    outgoing_redistributions: Mapped[List["RedistributionRecord"]] = relationship(
        foreign_keys="RedistributionRecord.source_facility_id",
        back_populates="source_facility",
    )
    incoming_redistributions: Mapped[List["RedistributionRecord"]] = relationship(
        foreign_keys="RedistributionRecord.destination_facility_id",
        back_populates="destination_facility",
    )
