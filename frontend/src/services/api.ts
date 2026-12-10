import type { HealthResponse, PlatformInfoResponse } from '@/types/platform';
import type {
  AnalyticsOverviewResponse,
  BatchExpiryInfo,
  CrisisScenarioPreset,
  CrisisSimulationRequest,
  CrisisSimulationResponse,
  ExpiryBatchItem,
  ExpiryBatchListResponse,
  ExpiryStatusLabel,
  ExpirySummaryResponse,
  Facility,
  FacilityPayload,
  FacilityStockSummary,
  FefoRecommendationsResponse,
  InventoryAvailabilityCheck,
  InventoryCreatePayload,
  InventoryRecord,
  InventoryUpdatePayload,
  Medicine,
  MedicineBatch,
  MedicineBatchPayload,
  MedicinePayload,
  PredictionRiskLevel,
  ProcurementInsightsResponse,
  ProcurementOrderPayload,
  ProcurementOrderStatus,
  ProcurementRecommendationsResponse,
  ProcurementRecord,
  ProcurementSummaryResponse,
  RedistributionProposalPayload,
  RedistributionRecommendationsResponse,
  RedistributionRecord,
  RedistributionSummaryResponse,
  ReorderPriority,
  SimulatorHealthResponse,
  StockoutPredictionItem,
  StockoutPredictionListResponse,
  StockoutPredictionSummary,
  TransferStatus,
} from '@/types/supplyChain';

function normalizeApiBaseUrl(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Unsupported protocol: ${parsed.protocol}`);
    }
    return parsed.origin;
  } catch (err) {
    console.error('[AushadhiFlow API] Invalid VITE_API_BASE_URL:', cleaned, err);
    return cleaned;
  }
}

const RAW_API_BASE_URL = import.meta.env.VITE_API_BASE_URL as string | undefined;
const API_BASE_URL = normalizeApiBaseUrl(RAW_API_BASE_URL);

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (API_BASE_URL && !/^https?:\/\/[^/\s]+$/i.test(API_BASE_URL)) {
    throw new Error(
      `Invalid VITE_API_BASE_URL configured ("${API_BASE_URL}"). Expected a single origin like https://aushadhiflow-ai-api.onrender.com.`,
    );
  }
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    let detail = response.statusText;
    try {
      const errBody = (await response.json()) as { detail?: unknown };
      if (typeof errBody?.detail === 'string') {
        detail = errBody.detail;
      } else if (Array.isArray(errBody?.detail)) {
        const messages = errBody.detail
          .map((item) => {
            if (typeof item === 'object' && item !== null && 'msg' in item) {
              const loc =
                'loc' in item && Array.isArray((item as { loc?: unknown }).loc)
                  ? ((item as { loc: unknown[] }).loc)
                    .filter((part: unknown) => part !== 'body')
                    .join('.')
                  : '';
              const msg = String((item as { msg: unknown }).msg);
              return loc ? `${loc}: ${msg}` : msg;
            }
            return String(item);
          })
          .filter(Boolean);
        if (messages.length > 0) {
          detail = messages.join('; ');
        }
      }
    } catch {
      // Fallback to HTTP statusText
    }
    throw new Error(`Request failed (${response.status}): ${detail}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  });
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
}

export const platformApi = {
  getHealth: (signal?: AbortSignal) => requestJson<HealthResponse>('/api/health', { signal }),
  getPlatformInfo: (signal?: AbortSignal) =>
    requestJson<PlatformInfoResponse>('/api/platform', { signal }),
};

export const facilitiesApi = {
  list: (params?: { facility_type?: string; search?: string }, signal?: AbortSignal) =>
    requestJson<Facility[]>(`/api/facilities${buildQuery(params ?? {})}`, { signal }),
  get: (facilityId: number, signal?: AbortSignal) =>
    requestJson<Facility>(`/api/facilities/${facilityId}`, { signal }),
  getStockSummary: (facilityId: number, signal?: AbortSignal) =>
    requestJson<FacilityStockSummary>(`/api/facilities/${facilityId}/stock-summary`, { signal }),
  create: (payload: FacilityPayload) =>
    requestJson<Facility>('/api/facilities', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (facilityId: number, payload: Partial<FacilityPayload>) =>
    requestJson<Facility>(`/api/facilities/${facilityId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  remove: (facilityId: number) =>
    requestJson<void>(`/api/facilities/${facilityId}`, { method: 'DELETE' }),
};

export const medicinesApi = {
  list: (params?: { category?: string; search?: string }, signal?: AbortSignal) =>
    requestJson<Medicine[]>(`/api/medicines${buildQuery(params ?? {})}`, { signal }),
  get: (medicineId: number, signal?: AbortSignal) =>
    requestJson<Medicine>(`/api/medicines/${medicineId}`, { signal }),
  create: (payload: MedicinePayload) =>
    requestJson<Medicine>('/api/medicines', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (medicineId: number, payload: Partial<MedicinePayload>) =>
    requestJson<Medicine>(`/api/medicines/${medicineId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  remove: (medicineId: number) =>
    requestJson<void>(`/api/medicines/${medicineId}`, { method: 'DELETE' }),
};

export const inventoryApi = {
  list: (
    params?: { facility_id?: number; medicine_id?: number; low_stock_only?: boolean },
    signal?: AbortSignal,
  ) => requestJson<InventoryRecord[]>(`/api/inventory${buildQuery(params ?? {})}`, { signal }),
  get: (inventoryId: number, signal?: AbortSignal) =>
    requestJson<InventoryRecord>(`/api/inventory/${inventoryId}`, { signal }),
  checkAvailability: (facilityId: number, medicineId: number, signal?: AbortSignal) =>
    requestJson<InventoryAvailabilityCheck>(
      `/api/inventory/check${buildQuery({ facility_id: facilityId, medicine_id: medicineId })}`,
      { signal },
    ),
  create: (payload: InventoryCreatePayload) =>
    requestJson<InventoryRecord>('/api/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (inventoryId: number, payload: InventoryUpdatePayload) =>
    requestJson<InventoryRecord>(`/api/inventory/${inventoryId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  remove: (inventoryId: number) =>
    requestJson<void>(`/api/inventory/${inventoryId}`, { method: 'DELETE' }),
};

export const batchesApi = {
  list: (params?: { facility_id?: number; medicine_id?: number }, signal?: AbortSignal) =>
    requestJson<MedicineBatch[]>(`/api/batches${buildQuery(params ?? {})}`, { signal }),
  get: (batchId: number, signal?: AbortSignal) =>
    requestJson<MedicineBatch>(`/api/batches/${batchId}`, { signal }),
  getExpiryInfo: (
    params?: { within_days?: number; facility_id?: number; include_expired?: boolean },
    signal?: AbortSignal,
  ) =>
    requestJson<BatchExpiryInfo[]>(`/api/batches/expiry-info${buildQuery(params ?? {})}`, {
      signal,
    }),
  create: (payload: MedicineBatchPayload) =>
    requestJson<MedicineBatch>('/api/batches', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (batchId: number, payload: Partial<MedicineBatchPayload>) =>
    requestJson<MedicineBatch>(`/api/batches/${batchId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  remove: (batchId: number) =>
    requestJson<void>(`/api/batches/${batchId}`, { method: 'DELETE' }),
};

export const predictionsApi = {
  getStockout: (
    params?: {
      facility_id?: number;
      medicine_id?: number;
      risk_level?: PredictionRiskLevel;
      lookback_days?: number;
    },
    signal?: AbortSignal,
  ) =>
    requestJson<StockoutPredictionListResponse>(
      `/api/predictions/stockout${buildQuery(params ?? {})}`,
      { signal },
    ),
  getStockoutByInventory: (
    inventoryId: number,
    lookbackDays = 30,
    signal?: AbortSignal,
  ) =>
    requestJson<StockoutPredictionItem>(
      `/api/predictions/stockout/${inventoryId}${buildQuery({ lookback_days: lookbackDays })}`,
      { signal },
    ),
  getSummary: (lookbackDays = 30, signal?: AbortSignal) =>
    requestJson<StockoutPredictionSummary>(
      `/api/predictions/summary${buildQuery({ lookback_days: lookbackDays })}`,
      { signal },
    ),
};

export const expiryApi = {
  getSummary: (
    params?: { facility_id?: number; medicine_id?: number },
    signal?: AbortSignal,
  ) => requestJson<ExpirySummaryResponse>(`/api/expiry/summary${buildQuery(params ?? {})}`, { signal }),
  getBatches: (
    params?: {
      facility_id?: number;
      medicine_id?: number;
      expiry_status?: ExpiryStatusLabel;
      within_days?: number;
      start_date?: string;
      end_date?: string;
      include_zero_quantity?: boolean;
    },
    signal?: AbortSignal,
  ) =>
    requestJson<ExpiryBatchListResponse>(`/api/expiry/batches${buildQuery(params ?? {})}`, {
      signal,
    }),
  getBatchDetail: (batchId: number, signal?: AbortSignal) =>
    requestJson<ExpiryBatchItem>(`/api/expiry/batches/${batchId}`, { signal }),
  getFefoRecommendations: (
    params?: { facility_id?: number; medicine_id?: number },
    signal?: AbortSignal,
  ) =>
    requestJson<FefoRecommendationsResponse>(
      `/api/expiry/fefo-recommendations${buildQuery(params ?? {})}`,
      { signal },
    ),
};

export const redistributionApi = {
  getRecommendations: (
    params?: { facility_id?: number; medicine_id?: number },
    signal?: AbortSignal,
  ) =>
    requestJson<RedistributionRecommendationsResponse>(
      `/api/redistribution/recommendations${buildQuery(params ?? {})}`,
      { signal },
    ),
  getSummary: (signal?: AbortSignal) =>
    requestJson<RedistributionSummaryResponse>('/api/redistribution/summary', { signal }),
  listRecords: (
    params?: { transfer_status?: string; medicine_id?: number; facility_id?: number },
    signal?: AbortSignal,
  ) =>
    requestJson<RedistributionRecord[]>(
      `/api/redistribution/records${buildQuery(params ?? {})}`,
      { signal },
    ),
  createProposal: (payload: RedistributionProposalPayload) =>
    requestJson<RedistributionRecord>('/api/redistribution/proposals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStatus: (redistributionId: number, transferStatus: TransferStatus) =>
    requestJson<RedistributionRecord>(`/api/redistribution/${redistributionId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ transfer_status: transferStatus }),
    }),
};

export const procurementApi = {
  getRecommendations: (
    params?: {
      facility_id?: number;
      medicine_id?: number;
      priority?: ReorderPriority;
      coverage_days?: number;
    },
    signal?: AbortSignal,
  ) =>
    requestJson<ProcurementRecommendationsResponse>(
      `/api/procurement/recommendations${buildQuery(params ?? {})}`,
      { signal },
    ),
  getSummary: (coverageDays = 30, signal?: AbortSignal) =>
    requestJson<ProcurementSummaryResponse>(
      `/api/procurement/summary${buildQuery({ coverage_days: coverageDays })}`,
      { signal },
    ),
  getInsights: (coverageDays = 30, signal?: AbortSignal) =>
    requestJson<ProcurementInsightsResponse>(
      `/api/procurement/insights${buildQuery({ coverage_days: coverageDays })}`,
      { signal },
    ),
  listOrders: (
    params?: { facility_id?: number; order_status?: string; medicine_id?: number },
    signal?: AbortSignal,
  ) =>
    requestJson<ProcurementRecord[]>(`/api/procurement${buildQuery(params ?? {})}`, { signal }),
  createOrder: (payload: ProcurementOrderPayload) =>
    requestJson<ProcurementRecord>('/api/procurement/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStatus: (
    procurementId: number,
    payload: { order_status: ProcurementOrderStatus; received_quantity?: number },
  ) =>
    requestJson<ProcurementRecord>(`/api/procurement/${procurementId}/status`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};

export const simulatorApi = {
  getHealth: (signal?: AbortSignal) =>
    requestJson<SimulatorHealthResponse>('/api/simulator/health', { signal }),
  getScenarios: (signal?: AbortSignal) =>
    requestJson<CrisisScenarioPreset[]>('/api/simulator/scenarios', { signal }),
  runSimulation: (payload: CrisisSimulationRequest, signal?: AbortSignal) =>
    requestJson<CrisisSimulationResponse>('/api/simulator/run', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),
};

export const analyticsApi = {
  getOverview: (signal?: AbortSignal) =>
    requestJson<AnalyticsOverviewResponse>('/api/analytics/overview', { signal }),
};
