from datetime import date, datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field

RiskLevel = Literal["Critical", "High", "Medium", "Low"]
ConfidenceLevel = Literal["High", "Medium", "Low"]
DataSufficiency = Literal["sufficient", "limited", "insufficient"]
TrendDirection = Literal["rising", "stable", "easing", "insufficient_data"]


class StockoutPredictionItem(BaseModel):
    inventory_id: int
    facility_id: int
    facility_name: str
    facility_type: str
    location: str
    medicine_id: int
    medicine_name: str
    generic_name: str
    category: str
    unit: str
    available_quantity: int = Field(..., ge=0)
    reserved_quantity: int = Field(..., ge=0)
    minimum_stock_level: int = Field(..., ge=0)
    lookback_days: int
    consumption_records_count: int = Field(..., ge=0)
    total_consumed_in_window: int = Field(..., ge=0)
    average_daily_consumption: float = Field(..., ge=0.0)
    consumption_trend: TrendDirection
    estimated_days_remaining: Optional[float] = None
    expected_stockout_date: Optional[date] = None
    risk_score: int = Field(..., ge=0, le=100)
    risk_level: RiskLevel
    confidence_level: ConfidenceLevel
    data_sufficiency: DataSufficiency
    is_simulated_data: bool
    surplus_facilities_count: int = Field(default=0, ge=0)
    surplus_units_available: int = Field(default=0, ge=0)
    why_at_risk: str
    recommended_action: str
    formula_breakdown: str
    generated_at: datetime


class StockoutPredictionSummary(BaseModel):
    total_analyzed: int
    critical_count: int
    high_count: int
    medium_count: int
    low_count: int
    insufficient_data_count: int
    limited_data_count: int
    simulated_records_count: int
    average_days_remaining: Optional[float] = None
    lookback_days: int
    methodology_note: str
    generated_at: datetime


class StockoutPredictionListResponse(BaseModel):
    summary: StockoutPredictionSummary
    predictions: List[StockoutPredictionItem]
