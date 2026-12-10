from typing import TYPE_CHECKING, List
from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.connection import Base

if TYPE_CHECKING:
    from models.procurement import ProcurementRecord


class Supplier(Base):
    """Pharmaceutical vendor or regional wholesaler."""

    __tablename__ = "suppliers"

    supplier_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    supplier_name: Mapped[str] = mapped_column(String(150), unique=True, nullable=False, index=True)
    contact_info: Mapped[str] = mapped_column(String(200), nullable=False)
    location: Mapped[str] = mapped_column(String(200), nullable=False)

    procurements: Mapped[List["ProcurementRecord"]] = relationship(back_populates="supplier")
