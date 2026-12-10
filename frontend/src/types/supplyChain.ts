export interface Facility {
  facility_id: number;
  facility_name: string;
  facility_type: string;
  location: string;
  contact_info: string;
}

export interface FacilityPayload {
  facility_name: string;
  facility_type: string;
  location: string;
  contact_info: string;
}

export interface FacilityStockSummary {
  facility_id: number;
  facility_name: string;
  total_skus: number;
  total_available_quantity: number;
  total_reserved_quantity: number;
  total_stock_quantity: number;
  low_stock_skus: number;
  critical_stock_skus: number;
  warning_stock_skus: number;
  adequate_stock_skus: number;
}

export interface Medicine {
  medicine_id: number;
  medicine_name: string;
  generic_name: string;
  category: string;
  unit: string;
  minimum_stock_level: number;
}

export interface MedicinePayload {
  medicine_name: string;
  generic_name: string;
  category: string;
  unit: string;
  minimum_stock_level: number;
}

export interface InventoryRecord {
  inventory_id: number;
  facility_id: number;
  medicine_id: number;
  available_quantity: number;
  reserved_quantity: number;
  last_updated: string;
  facility_name?: string | null;
  medicine_name?: string | null;
  generic_name?: string | null;
  category?: string | null;
  unit?: string | null;
  minimum_stock_level?: number | null;
}

export interface InventoryCreatePayload {
  facility_id: number;
  medicine_id: number;
  available_quantity: number;
  reserved_quantity: number;
}

export interface InventoryUpdatePayload {
  available_quantity?: number;
  reserved_quantity?: number;
}

export interface InventoryAvailabilityCheck {
  facility_id: number;
  medicine_id: number;
  exists: boolean;
  available_quantity: number;
  reserved_quantity: number;
  minimum_stock_level: number;
  is_below_minimum: boolean;
}

export interface MedicineBatch {
  batch_id: number;
  medicine_id: number;
  facility_id: number;
  batch_number: string;
  quantity: number;
  manufacturing_date: string;
  expiry_date: string;
  medicine_name?: string | null;
  facility_name?: string | null;
}

export interface MedicineBatchPayload {
  medicine_id: number;
  facility_id: number;
  batch_number: string;
  quantity: number;
  manufacturing_date: string;
  expiry_date: string;
}

export interface BatchExpiryInfo {
  batch_id: number;
  batch_number: string;
  medicine_id: number;
  medicine_name: string;
  facility_id: number;
  facility_name: string;
  quantity: number;
  manufacturing_date: string;
  expiry_date: string;
  days_until_expiry: number;
  expiry_status: 'expired' | 'critical' | 'warning' | 'healthy';
}

export type PredictionRiskLevel = 'Critical' | 'High' | 'Medium' | 'Low';
export type PredictionConfidenceLevel = 'High' | 'Medium' | 'Low';
export type PredictionDataSufficiency = 'sufficient' | 'limited' | 'insufficient';
export type ConsumptionTrendDirection = 'rising' | 'stable' | 'easing' | 'insufficient_data';

export interface StockoutPredictionItem {
  inventory_id: number;
  facility_id: number;
  facility_name: string;
  facility_type: string;
  location: string;
  medicine_id: number;
  medicine_name: string;
  generic_name: string;
  category: string;
  unit: string;
  available_quantity: number;
  reserved_quantity: number;
  minimum_stock_level: number;
  lookback_days: number;
  consumption_records_count: number;
  total_consumed_in_window: number;
  average_daily_consumption: number;
  consumption_trend: ConsumptionTrendDirection;
  estimated_days_remaining: number | null;
  expected_stockout_date: string | null;
  risk_score: number;
  risk_level: PredictionRiskLevel;
  confidence_level: PredictionConfidenceLevel;
  data_sufficiency: PredictionDataSufficiency;
  is_simulated_data: boolean;
  surplus_facilities_count: number;
  surplus_units_available: number;
  why_at_risk: string;
  recommended_action: string;
  formula_breakdown: string;
  generated_at: string;
}

export interface StockoutPredictionSummary {
  total_analyzed: number;
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  insufficient_data_count: number;
  limited_data_count: number;
  simulated_records_count: number;
  average_days_remaining: number | null;
  lookback_days: number;
  methodology_note: string;
  generated_at: string;
}

export interface StockoutPredictionListResponse {
  summary: StockoutPredictionSummary;
  predictions: StockoutPredictionItem[];
}

export type ExpiryStatusLabel = 'Expired' | 'Critical' | 'Warning' | 'Safe' | 'Unknown';

export interface ExpiryBucketPoint {
  bucket: string;
  batch_count: number;
  total_units: number;
}

export interface ExpiryBatchItem {
  batch_id: number;
  batch_number: string;
  medicine_id: number;
  medicine_name: string;
  generic_name: string;
  category: string;
  unit: string;
  facility_id: number;
  facility_name: string;
  facility_type: string;
  quantity: number;
  manufacturing_date: string | null;
  expiry_date: string | null;
  days_remaining: number | null;
  expiry_status: ExpiryStatusLabel;
  is_expired: boolean;
  is_within_7_days: boolean;
  is_within_30_days: boolean;
  is_within_60_days: boolean;
  is_within_90_days: boolean;
  fefo_rank: number | null;
  is_fefo_priority: boolean;
  facility_available_inventory: number | null;
  active_redistribution_count: number;
  estimated_value_at_risk: number | null;
  is_simulated_data: boolean;
  explanation: string;
  recommended_action: string;
}

export interface ExpirySummaryResponse {
  total_batches: number;
  total_units: number;
  expired_count: number;
  expired_units: number;
  critical_count: number;
  critical_units: number;
  warning_count: number;
  warning_units: number;
  safe_count: number;
  safe_units: number;
  unknown_count: number;
  zero_quantity_count: number;
  expiring_7_days_count: number;
  expiring_7_days_units: number;
  expiring_30_days_count: number;
  expiring_30_days_units: number;
  expiring_60_days_count: number;
  expiring_60_days_units: number;
  expiring_90_days_count: number;
  expiring_90_days_units: number;
  simulated_batches_count: number;
  reliable_cost_data_available: boolean;
  estimated_value_at_risk: number | null;
  cost_data_note: string;
  timeline_distribution: ExpiryBucketPoint[];
  generated_at: string;
}

export interface ExpiryBatchListResponse {
  summary: ExpirySummaryResponse;
  batches: ExpiryBatchItem[];
}

export interface FefoBatchCandidate {
  batch_id: number;
  batch_number: string;
  quantity: number;
  expiry_date: string;
  days_remaining: number;
  expiry_status: ExpiryStatusLabel;
  fefo_rank: number;
}

export interface FefoRecommendationItem {
  facility_id: number;
  facility_name: string;
  medicine_id: number;
  medicine_name: string;
  category: string;
  unit: string;
  priority_batch: FefoBatchCandidate;
  subsequent_batches: FefoBatchCandidate[];
  total_usable_batches: number;
  total_usable_units: number;
  expired_batches_excluded_count: number;
  active_redistribution_count: number;
  is_simulated_data: boolean;
  recommendation_note: string;
}

export interface ExpiredQuarantineFlag {
  batch_id: number;
  batch_number: string;
  facility_id: number;
  facility_name: string;
  medicine_id: number;
  medicine_name: string;
  quantity: number;
  unit: string;
  expiry_date: string | null;
  days_overdue: number | null;
  quarantine_note: string;
}

export interface FefoRecommendationsResponse {
  recommendations: FefoRecommendationItem[];
  excluded_expired_batches: ExpiredQuarantineFlag[];
  total_usable_groups: number;
  total_excluded_expired_count: number;
  generated_at: string;
}

export type TransferStatus =
  | 'proposed'
  | 'pending'
  | 'approved'
  | 'in_transit'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export interface RedistributionRecord {
  redistribution_id: number;
  source_facility_id: number;
  destination_facility_id: number;
  medicine_id: number;
  transfer_quantity: number;
  transfer_status: TransferStatus;
  created_at: string;
  source_facility_name?: string | null;
  destination_facility_name?: string | null;
  medicine_name?: string | null;
  medicine_category?: string | null;
  unit?: string | null;
  source_available_stock?: number | null;
  source_minimum_stock?: number | null;
  destination_available_stock?: number | null;
  destination_minimum_stock?: number | null;
  fefo_batch_number?: string | null;
  fefo_expiry_date?: string | null;
  fefo_days_remaining?: number | null;
  is_simulated_data: boolean;
}

export interface RedistributionProposalPayload {
  source_facility_id: number;
  destination_facility_id: number;
  medicine_id: number;
  transfer_quantity: number;
}

export interface RedistributionRecommendationItem {
  medicine_id: number;
  medicine_name: string;
  generic_name: string;
  category: string;
  unit: string;
  receiver_facility_id: number;
  receiver_facility_name: string;
  receiver_current_stock: number;
  receiver_minimum_stock: number;
  receiver_stockout_risk: string;
  receiver_days_remaining: number | null;
  has_safe_match: boolean;
  donor_facility_id: number | null;
  donor_facility_name: string | null;
  donor_current_stock: number | null;
  donor_minimum_stock: number | null;
  donor_available_surplus: number | null;
  recommended_transfer_quantity: number;
  receiver_stock_after_transfer: number;
  donor_stock_after_transfer: number | null;
  fefo_batch_number: string | null;
  fefo_expiry_date: string | null;
  fefo_days_remaining: number | null;
  confidence_level: 'High' | 'Medium' | 'Low';
  existing_active_transfer_id: number | null;
  is_simulated_data: boolean;
  explanation: string;
}

export interface RedistributionSummaryResponse {
  total_records: number;
  proposed_count: number;
  approved_count: number;
  in_transit_count: number;
  completed_count: number;
  rejected_count: number;
  cancelled_count: number;
  total_completed_units: number;
  safe_recommendations_count: number;
  unmatched_shortages_count: number;
  simulated_records_count: number;
  generated_at: string;
}

export interface RedistributionRecommendationsResponse {
  summary: RedistributionSummaryResponse;
  recommendations: RedistributionRecommendationItem[];
  unmatched_shortages: RedistributionRecommendationItem[];
}

export type ProcurementOrderStatus =
  | 'draft'
  | 'pending'
  | 'ordered'
  | 'approved'
  | 'in_transit'
  | 'partially_received'
  | 'received'
  | 'delivered'
  | 'cancelled';

export type ReorderPriority = 'Critical' | 'High' | 'Medium' | 'Low';

export interface ProcurementRecord {
  procurement_id: number;
  facility_id: number;
  medicine_id: number;
  supplier_id: number;
  ordered_quantity: number;
  received_quantity_total: number;
  remaining_quantity: number;
  order_status: ProcurementOrderStatus;
  order_date: string;
  expected_delivery_date: string;
  facility_name?: string | null;
  medicine_name?: string | null;
  medicine_category?: string | null;
  unit?: string | null;
  supplier_name?: string | null;
  supplier_contact?: string | null;
  is_simulated_data: boolean;
}

export interface ProcurementOrderPayload {
  facility_id: number;
  medicine_id: number;
  supplier_id: number;
  ordered_quantity: number;
  order_status: 'draft' | 'ordered';
  order_date?: string;
  expected_delivery_date: string;
}

export interface SupplierComparisonItem {
  supplier_id: number;
  supplier_name: string;
  contact_info: string;
  location: string;
  total_orders_count: number;
  completed_orders_count: number;
  active_orders_count: number;
  supplied_medicines: string[];
  price_data_available: boolean;
  lead_time_data_available: boolean;
  reliability_data_available: boolean;
  unit_price: number | null;
  average_lead_time_days: number | null;
  reliability_score: number | null;
  data_availability_note: string;
  is_simulated_data: boolean;
}

export interface ProcurementRecommendationItem {
  facility_id: number;
  facility_name: string;
  medicine_id: number;
  medicine_name: string;
  generic_name: string;
  category: string;
  unit: string;
  available_quantity: number;
  minimum_stock_level: number;
  average_daily_consumption: number;
  estimated_days_remaining: number | null;
  stockout_risk_level: string;
  coverage_days: number;
  target_stock_level: number;
  gross_shortfall_quantity: number;
  redistribution_offset_quantity: number;
  redistribution_donor_facility: string | null;
  pending_order_quantity: number;
  existing_active_order_id: number | null;
  recommended_reorder_quantity: number;
  priority: ReorderPriority;
  matched_supplier_id: number | null;
  matched_supplier_name: string | null;
  supplier_match_note: string;
  expired_batches_at_facility: number;
  near_expiry_network_units: number;
  estimated_cost: number | null;
  price_data_available: boolean;
  data_sufficiency: string;
  is_simulated_data: boolean;
  explanation: string;
  formula_breakdown: string;
}

export interface ProcurementSummaryResponse {
  total_orders: number;
  draft_pending_count: number;
  ordered_count: number;
  partially_received_count: number;
  received_count: number;
  cancelled_count: number;
  recommended_count: number;
  critical_priority_count: number;
  high_priority_count: number;
  total_recommended_units: number;
  total_redistribution_offset_units: number;
  simulated_records_count: number;
  price_data_available: boolean;
  cost_note: string;
  generated_at: string;
}

export interface ProcurementRecommendationsResponse {
  summary: ProcurementSummaryResponse;
  recommendations: ProcurementRecommendationItem[];
  suppliers: SupplierComparisonItem[];
}

export interface CalculatedInsightItem {
  id: string;
  category:
    | 'reorder_driver'
    | 'facility_priority'
    | 'redistribution_savings'
    | 'recurring_shortage'
    | 'waste_prevention';
  title: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Info';
  summary: string;
  evidence: string;
  recommended_action: string;
  route: string;
  is_calculated_rule: boolean;
}

export interface ProcurementInsightsResponse {
  methodology_disclaimer: string;
  insights: CalculatedInsightItem[];
  priority_facility_name: string | null;
  total_redistribution_offset_units: number;
  recurring_shortage_medicines: string[];
  generated_at: string;
}

export type SupplyDisruptionType = 'none' | 'supplier_delay' | 'supplier_halt';

export interface CrisisScenarioPreset {
  scenario_id: string;
  title: string;
  description: string;
  default_demand_increase_pct: number;
  default_duration_days: number;
  default_supply_disruption: SupplyDisruptionType;
  severity_tag: 'Critical' | 'High' | 'Moderate';
}

export interface CrisisSimulationRequest {
  scenario_id?: string;
  facility_id?: number;
  medicine_id: number;
  demand_increase_pct: number;
  crisis_duration_days: number;
  supply_disruption: SupplyDisruptionType;
}

export interface SimulationDonorMatch {
  donor_facility_id: number;
  donor_facility_name: string;
  receiver_facility_id: number;
  receiver_facility_name: string;
  donor_initial_stock: number;
  donor_minimum_stock: number;
  donor_safe_surplus: number;
  allocated_transfer_quantity: number;
  donor_stock_after_transfer: number;
  fefo_batch_number: string | null;
  fefo_expiry_date: string | null;
  fefo_days_remaining: number | null;
  explanation: string;
}

export interface SimulationAffectedFacility {
  facility_id: number;
  facility_name: string;
  facility_type: string;
  initial_stock: number;
  minimum_stock_level: number;
  baseline_daily_consumption: number;
  projected_daily_demand: number;
  projected_total_demand: number;
  days_until_stockout_without_intervention: number | null;
  estimated_stockout_date: string | null;
  projected_shortage_without_intervention: number;
  recommended_redistribution_in: number;
  remaining_shortage_after_redistribution: number;
  additional_procurement_needed: number;
  baseline_source:
    | 'historical_consumption'
    | 'network_average_fallback'
    | 'minimum_stock_fallback';
  protected_by_redistribution: boolean;
}

export interface SimulationProjectionPoint {
  day: number;
  label: string;
  stock_without_intervention: number;
  stock_with_redistribution: number;
  stock_with_full_response: number;
  cumulative_demand: number;
}

export interface SimulationWorkflowStep {
  step_number: number;
  stage: string;
  title: string;
  status: 'completed' | 'alert' | 'fallback_needed';
  detail: string;
}

export interface CrisisImpactSummary {
  initial_total_stock: number;
  baseline_daily_consumption: number;
  projected_daily_demand: number;
  projected_total_demand: number;
  projected_shortage_without_intervention: number;
  recommended_redistribution_units: number;
  remaining_shortage_after_redistribution: number;
  additional_procurement_required: number;
  blocked_open_procurement_units: number;
  redistribution_coverage_pct: number;
  estimated_risk_reduction_pct: number;
  facilities_affected_count: number;
  facilities_protected_count: number;
  earliest_stockout_date: string | null;
}

export interface CrisisSimulationResponse {
  simulation_id: string;
  scenario_id: string;
  scenario_title: string;
  medicine_id: number;
  medicine_name: string;
  generic_name: string;
  category: string;
  unit: string;
  target_scope: string;
  demand_increase_pct: number;
  crisis_duration_days: number;
  supply_disruption: SupplyDisruptionType;
  is_simulated_outcome: boolean;
  database_mutated: boolean;
  simulation_disclaimer: string;
  impact: CrisisImpactSummary;
  affected_facilities: SimulationAffectedFacility[];
  donor_matches: SimulationDonorMatch[];
  projection_timeline: SimulationProjectionPoint[];
  workflow_steps: SimulationWorkflowStep[];
  warnings: string[];
  generated_at: string;
}

export interface SimulatorHealthResponse {
  status: string;
  isolation_mode: string;
  presets_available: number;
  database_connected: boolean;
  timestamp: string;
}

export interface CategoryHealthPoint {
  category: string;
  available_units: number;
  minimum_required_units: number;
  sku_records: number;
  health_pct: number;
}

export interface ConsumptionTrendPoint {
  date: string;
  total_consumed: number;
  records_count: number;
}

export interface FacilityComparisonPoint {
  facility_id: number;
  facility_name: string;
  facility_type: string;
  tracked_skus: number;
  total_available: number;
  critical_count: number;
  low_count: number;
  adequate_count: number;
  health_pct: number;
}

export interface RiskDistributionPoint {
  risk_level: string;
  count: number;
}

export interface AnalyticsOverviewResponse {
  data_source_note: string;
  inventory_health_by_category: CategoryHealthPoint[];
  stockout_risk_distribution: RiskDistributionPoint[];
  expiry_distribution: ExpiryBucketPoint[];
  consumption_trends: ConsumptionTrendPoint[];
  redistribution_status_counts: Record<string, number>;
  procurement_status_counts: Record<string, number>;
  facility_comparisons: FacilityComparisonPoint[];
  generated_at: string;
}
