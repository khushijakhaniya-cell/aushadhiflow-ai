import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Database,
  Eye,
  Info,
  PackageCheck,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  ShieldAlert,
  ShoppingCart,
} from 'lucide-react';
import { AnimatedCounter } from '@/components/AnimatedCounter';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FeedbackBanner, type FeedbackMessage } from '@/components/FeedbackBanner';
import { StatusBadge } from '@/components/StatusBadge';
import { InsightsPanel } from '@/components/procurement/InsightsPanel';
import {
  CreateOrderModal,
  ORDER_STATUS_BADGE,
  OrderDetailModal,
} from '@/components/procurement/ProcurementModals';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { facilitiesApi, medicinesApi, procurementApi } from '@/services/api';
import type {
  Facility,
  Medicine,
  ProcurementInsightsResponse,
  ProcurementOrderPayload,
  ProcurementOrderStatus,
  ProcurementRecommendationItem,
  ProcurementRecord,
  ProcurementSummaryResponse,
  ReorderPriority,
  SupplierComparisonItem,
} from '@/types/supplyChain';
import { cn } from '@/utils/navigation';
import { formatDateShort } from '@/utils/stockStatus';

const PRIORITY_BADGE: Record<ReorderPriority, 'danger' | 'warning' | 'info' | 'success'> = {
  Critical: 'danger',
  High: 'warning',
  Medium: 'info',
  Low: 'success',
};

export function ProcurementPage() {
  const { language, dict, t } = useLanguage();
  const pr = dict.procurement;
  const [recommendations, setRecommendations] = useState<ProcurementRecommendationItem[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierComparisonItem[]>([]);
  const [orders, setOrders] = useState<ProcurementRecord[]>([]);
  const [summary, setSummary] = useState<ProcurementSummaryResponse | null>(null);
  const [insights, setInsights] = useState<ProcurementInsightsResponse | null>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [facilityFilter, setFacilityFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | ReorderPriority>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | ProcurementOrderStatus>('all');
  const [coverageDays, setCoverageDays] = useState(30);

  // Modals & action states
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [selectedRec, setSelectedRec] = useState<ProcurementRecommendationItem | null>(null);
  const [inspectingOrder, setInspectingOrder] = useState<ProcurementRecord | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    order: ProcurementRecord;
    nextStatus: ProcurementOrderStatus;
    receivedQuantity?: number;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const facId = facilityFilter !== 'all' ? Number(facilityFilter) : undefined;
      const [recRes, orderList, insightRes, facList, medList] = await Promise.all([
        procurementApi.getRecommendations({
          facility_id: facId,
          priority: priorityFilter !== 'all' ? priorityFilter : undefined,
          coverage_days: coverageDays,
        }),
        procurementApi.listOrders({
          facility_id: facId,
          order_status: orderStatusFilter !== 'all' ? orderStatusFilter : undefined,
        }),
        procurementApi.getInsights(coverageDays),
        facilitiesApi.list(),
        medicinesApi.list(),
      ]);

      setSummary(recRes.summary);
      setRecommendations(recRes.recommendations);
      setSuppliers(recRes.suppliers);
      setOrders(orderList);
      setInsights(insightRes);
      setFacilities(facList);
      setMedicines(medList);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load procurement recommendations and orders.',
      );
    } finally {
      setLoading(false);
    }
  }, [facilityFilter, priorityFilter, orderStatusFilter, coverageDays]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const visibleRecommendations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return recommendations;
    return recommendations.filter(
      (r) =>
        r.medicine_name.toLowerCase().includes(q) ||
        r.generic_name.toLowerCase().includes(q) ||
        r.facility_name.toLowerCase().includes(q) ||
        (r.matched_supplier_name ?? '').toLowerCase().includes(q),
    );
  }, [recommendations, searchTerm]);

  const visibleOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        (o.medicine_name ?? '').toLowerCase().includes(q) ||
        (o.facility_name ?? '').toLowerCase().includes(q) ||
        (o.supplier_name ?? '').toLowerCase().includes(q),
    );
  }, [orders, searchTerm]);

  const handleCreateOrder = async (payload: ProcurementOrderPayload) => {
    const created = await procurementApi.createOrder(payload);
    setFeedback({
      type: 'success',
      text: `Procurement order #PO-${created.procurement_id} created (${created.ordered_quantity} ${created.unit ?? 'units'} of ${created.medicine_name}).`,
    });
    await loadAll();
  };

  const executeStatusUpdate = async (
    procurementId: number,
    nextStatus: ProcurementOrderStatus,
    receivedQuantity?: number,
  ) => {
    setActionBusy(true);
    try {
      const updated = await procurementApi.updateStatus(procurementId, {
        order_status: nextStatus,
        received_quantity: receivedQuantity,
      });
      setFeedback({
        type: 'success',
        text:
          nextStatus === 'received' || nextStatus === 'partially_received'
            ? `Order #PO-${procurementId} updated (${ORDER_STATUS_BADGE[nextStatus].label}). Confirmed stock credited to facility inventory.`
            : `Order #PO-${procurementId} status updated to ${ORDER_STATUS_BADGE[nextStatus].label}.`,
      });
      if (inspectingOrder?.procurement_id === procurementId) {
        setInspectingOrder(updated);
      }
      setPendingConfirm(null);
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update procurement order status.',
      });
      setPendingConfirm(null);
    } finally {
      setActionBusy(false);
    }
  };

  const requestStatusChange = async (
    order: ProcurementRecord,
    nextStatus: ProcurementOrderStatus,
    receivedQuantity?: number,
  ) => {
    if (
      nextStatus === 'received' ||
      nextStatus === 'partially_received' ||
      nextStatus === 'cancelled'
    ) {
      setPendingConfirm({ order, nextStatus, receivedQuantity });
      return;
    }
    await executeStatusUpdate(order.procurement_id, nextStatus, receivedQuantity);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Summary Cards */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={pr.badgeReorder} variant="info" dot />
              <StatusBadge label={pr.badgeLive} variant="success" dot />
              {summary && summary.simulated_records_count > 0 && (
                <StatusBadge
                  label={`${summary.simulated_records_count} ${dict.common.simulated}`}
                  variant="neutral"
                />
              )}
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {pr.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{pr.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={coverageDays}
              onChange={(e) => setCoverageDays(Number(e.target.value))}
              aria-label="Target procurement coverage window"
              className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs font-medium text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            >
              <option value={14}>{t('procurement.coverageDays', { days: 14 })}</option>
              <option value={30}>{t('procurement.coverageDays', { days: 30 })}</option>
              <option value={45}>{t('procurement.coverageDays', { days: 45 })}</option>
              <option value={60}>{t('procurement.coverageDays', { days: 60 })}</option>
            </select>

            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 transition-colors hover:bg-surface-base"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {dict.common.recalculate}
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedRec(null);
                setOrderModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
            >
              <Plus className="h-3.5 w-3.5 text-cyan-300" />
              {pr.newOrder}
            </button>
          </div>
        </div>

        {/* 4 Summary Cards */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() =>
              setOrderStatusFilter((prev) => (prev === 'draft' ? 'all' : 'draft'))
            }
            className={cn(
              'rounded-2xl border border-surface-subtle bg-surface-tint p-4 text-left transition-all hover:border-cyan-500/40',
              orderStatusFilter === 'draft' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{pr.draftPending}</span>
              <ShoppingCart className="h-4 w-4 text-slate-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-navy-900">
              {loading ? '—' : <AnimatedCounter value={summary?.draft_pending_count ?? 0} />}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">{pr.awaitingDispatch}</p>
          </button>

          <button
            type="button"
            onClick={() =>
              setOrderStatusFilter((prev) => (prev === 'ordered' ? 'all' : 'ordered'))
            }
            className={cn(
              'rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-4 text-left transition-all hover:border-cyan-500/50',
              orderStatusFilter === 'ordered' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{pr.orderedTransit}</span>
              <CheckCircle2 className="h-4 w-4 text-cyan-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-cyan-700">
              {loading ? '—' : <AnimatedCounter value={summary?.ordered_count ?? 0} />}
            </p>
            <p className="mt-1 text-[11px] text-slate-600">
              {summary?.partially_received_count ?? 0} {localizeStatus(language, 'partially_received')}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setOrderStatusFilter((prev) => (prev === 'received' ? 'all' : 'received'))
            }
            className={cn(
              'rounded-2xl border border-teal-500/25 bg-teal-500/5 p-4 text-left transition-all hover:border-teal-500/50',
              orderStatusFilter === 'received' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{pr.receivedOrders}</span>
              <PackageCheck className="h-4 w-4 text-teal-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-teal-700">
              {loading ? '—' : <AnimatedCounter value={summary?.received_count ?? 0} />}
            </p>
            <p className="mt-1 text-[11px] text-slate-600">{pr.creditedToStock}</p>
          </button>

          <button
            type="button"
            onClick={() =>
              setPriorityFilter((prev) => (prev === 'Critical' ? 'all' : 'Critical'))
            }
            className={cn(
              'rounded-2xl border border-rose-200/90 bg-rose-50/50 p-4 text-left transition-all hover:border-rose-300',
              priorityFilter === 'Critical' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{pr.criticalProcurement}</span>
              <ShieldAlert className="h-4 w-4 text-rose-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-rose-700">
              {loading ? '—' : <AnimatedCounter value={summary?.critical_priority_count ?? 0} />}
            </p>
            <p className="mt-1 text-[11px] text-rose-700/80">
              {summary?.total_recommended_units.toLocaleString() ?? 0} {dict.common.units}
            </p>
          </button>
        </div>

        {summary && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-surface-subtle bg-surface-tint px-4 py-2.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <Repeat className="h-4 w-4 text-teal-600" />
              {dict.aiInsights.redistributionOffset}:{' '}
              <strong className="text-navy-900">
                {summary.total_redistribution_offset_units.toLocaleString()} {dict.common.units}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <Info className="h-3.5 w-3.5 text-slate-400" />
              {summary.cost_note}
            </span>
          </div>
        )}
      </section>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Search & Filters */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-4 shadow-card sm:p-5">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={pr.searchPlaceholder}
              aria-label={pr.searchPlaceholder}
              className="w-full rounded-xl border border-surface-subtle bg-surface-tint py-2 pl-9 pr-3 text-xs text-navy-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            aria-label={dict.predictions.allFacilities}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{dict.predictions.allFacilities}</option>
            {facilities.map((fac) => (
              <option key={fac.facility_id} value={String(fac.facility_id)}>
                {fac.facility_name}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | ReorderPriority)}
            aria-label={pr.allPriorities}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{pr.allPriorities}</option>
            <option value="Critical">{localizeStatus(language, 'Critical')}</option>
            <option value="High">{localizeStatus(language, 'High')}</option>
            <option value="Medium">{localizeStatus(language, 'Medium')}</option>
            <option value="Low">{localizeStatus(language, 'Low')}</option>
          </select>

          <select
            value={orderStatusFilter}
            onChange={(e) =>
              setOrderStatusFilter(e.target.value as 'all' | ProcurementOrderStatus)
            }
            aria-label={pr.allOrderStatuses}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{pr.allOrderStatuses}</option>
            <option value="draft">{localizeStatus(language, 'draft')}</option>
            <option value="ordered">{localizeStatus(language, 'ordered')}</option>
            <option value="partially_received">{localizeStatus(language, 'partially_received')}</option>
            <option value="received">{localizeStatus(language, 'received')}</option>
            <option value="cancelled">{localizeStatus(language, 'cancelled')}</option>
          </select>
        </div>
      </section>

      {/* Recommended Reorder Table */}
      <section className="overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-subtle px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-navy-900">
              {t('procurement.reorderPlanTitle', { days: coverageDays })}
            </h3>
            <p className="text-xs text-slate-500">{pr.reorderPlanFormula}</p>
          </div>
          <StatusBadge label={`${visibleRecommendations.length}`} variant="info" />
        </div>

        {loading ? (
          <div className="space-y-3 p-6 animate-pulse">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-14 rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : loadError ? (
          <div className="p-8 text-center">
            <Database className="mx-auto h-8 w-8 text-amber-500" />
            <p className="mt-2 text-sm font-semibold text-navy-900">{dict.common.noMatches}</p>
            <p className="mt-1 text-xs text-slate-500">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="mt-4 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              {dict.common.retry}
            </button>
          </div>
        ) : visibleRecommendations.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">{dict.common.noMatches}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-xs">
              <thead className="border-b border-surface-subtle bg-surface-tint text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">{dict.predictions.colMedFac}</th>
                  <th className="px-4 py-3.5">{dict.common.available} / {dict.common.minLevel}</th>
                  <th className="px-4 py-3.5">{dict.aiInsights.redistributionOffset}</th>
                  <th className="px-4 py-3.5">{pr.orderedTransit}</th>
                  <th className="px-4 py-3.5">{pr.createOrder}</th>
                  <th className="px-4 py-3.5">{dict.predictions.colRisk}</th>
                  <th className="px-4 py-3.5">{pr.supplierTitle}</th>
                  <th className="px-4 py-3.5 text-right">{dict.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-subtle">
                {visibleRecommendations.map((rec) => (
                  <tr
                    key={`${rec.facility_id}-${rec.medicine_id}`}
                    className="transition-colors hover:bg-surface-tint"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-navy-900">{rec.medicine_name}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            rec.is_simulated_data
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-teal-500/10 text-teal-700'
                          }`}
                        >
                          {rec.is_simulated_data ? dict.common.simulated : dict.common.userAdded}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {rec.facility_name} · ADC: {rec.average_daily_consumption.toFixed(2)}/d
                      </p>
                    </td>

                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-navy-900">
                        {rec.available_quantity} / {rec.target_stock_level} {rec.unit}s
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Gross shortfall: {rec.gross_shortfall_quantity}
                      </p>
                    </td>

                    <td className="px-4 py-3.5">
                      {rec.redistribution_offset_quantity > 0 ? (
                        <span className="font-semibold text-teal-700">
                          -{rec.redistribution_offset_quantity} ({rec.redistribution_donor_facility})
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      {rec.pending_order_quantity > 0 ? (
                        <span className="font-semibold text-cyan-700">
                          -{rec.pending_order_quantity} (#PO-{rec.existing_active_order_id})
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <p className="text-sm font-bold text-navy-900">
                        {rec.recommended_reorder_quantity} {rec.unit}
                      </p>
                      <p className="text-[10px] text-slate-400">{dict.common.priceNa}</p>
                    </td>

                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={localizeStatus(language, rec.priority)}
                        variant={PRIORITY_BADGE[rec.priority]}
                        dot
                      />
                    </td>

                    <td className="px-4 py-3.5">
                      {rec.matched_supplier_name ? (
                        <div>
                          <p className="font-medium text-navy-900">{rec.matched_supplier_name}</p>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">{dict.common.notAvailable}</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      {rec.existing_active_order_id ? (
                        <button
                          type="button"
                          onClick={() => {
                            const match = orders.find(
                              (o) => o.procurement_id === rec.existing_active_order_id,
                            );
                            if (match) setInspectingOrder(match);
                          }}
                          className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-500/20"
                        >
                          #PO-{rec.existing_active_order_id}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={rec.recommended_reorder_quantity <= 0}
                          onClick={() => {
                            setSelectedRec(rec);
                            setOrderModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-navy-800 disabled:opacity-40"
                        >
                          <Plus className="h-3 w-3 text-cyan-300" />
                          {pr.createOrder}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Procurement Orders Ledger */}
      <section className="overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-subtle px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-navy-900">{pr.ordersLedgerTitle}</h3>
            <p className="text-xs text-slate-500">{pr.ordersLedgerSubtitle}</p>
          </div>
          <StatusBadge label={`${visibleOrders.length}`} variant="neutral" />
        </div>

        {visibleOrders.length === 0 && !loading ? (
          <div className="p-8 text-center text-xs text-slate-500">{dict.common.noMatches}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-xs">
              <thead className="border-b border-surface-subtle bg-surface-tint text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">PO #</th>
                  <th className="px-4 py-3.5">{dict.predictions.colMedFac}</th>
                  <th className="px-4 py-3.5">{pr.supplierTitle}</th>
                  <th className="px-4 py-3.5">{dict.common.quantity}</th>
                  <th className="px-4 py-3.5">{dict.common.lastUpdated}</th>
                  <th className="px-4 py-3.5">{dict.common.status}</th>
                  <th className="px-4 py-3.5 text-right">{dict.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-subtle">
                {visibleOrders.map((order) => {
                  const badge = ORDER_STATUS_BADGE[order.order_status] ?? {
                    label: order.order_status,
                    variant: 'neutral' as const,
                  };
                  const canOrder =
                    order.order_status === 'draft' || order.order_status === 'pending';
                  const canReceive = [
                    'draft',
                    'pending',
                    'ordered',
                    'approved',
                    'in_transit',
                    'partially_received',
                  ].includes(order.order_status);

                  return (
                    <tr
                      key={order.procurement_id}
                      className="transition-colors hover:bg-surface-tint"
                    >
                      <td className="px-4 py-3.5">
                        <span className="font-mono font-semibold text-navy-900">
                          #PO-{order.procurement_id}
                        </span>
                        <div className="mt-1">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              order.is_simulated_data
                                ? 'bg-slate-100 text-slate-500'
                                : 'bg-teal-500/10 text-teal-700'
                            }`}
                          >
                            {order.is_simulated_data ? dict.common.simulated : dict.common.userAdded}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-navy-900">{order.medicine_name}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{order.facility_name}</p>
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-medium text-navy-900">{order.supplier_name}</p>
                        <p className="text-[11px] text-slate-400">
                          Ordered {formatDateShort(order.order_date)}
                        </p>
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-navy-900">
                          {order.ordered_quantity} {order.unit ?? 'units'}
                        </p>
                        <p className="text-[11px] text-teal-700">
                          Received: {order.received_quantity_total} · Rem: {order.remaining_quantity}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 font-medium text-navy-800">
                        {formatDateShort(order.expected_delivery_date)}
                      </td>

                      <td className="px-4 py-3.5">
                        <StatusBadge
                          label={localizeStatus(language, order.order_status)}
                          variant={badge.variant}
                          dot
                        />
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {canOrder && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void requestStatusChange(order, 'ordered')}
                              className="rounded-lg bg-teal-500/10 px-2.5 py-1 text-[11px] font-semibold text-teal-700 hover:bg-teal-500/20 disabled:opacity-50"
                            >
                              {pr.placeOrder}
                            </button>
                          )}
                          {canReceive && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void requestStatusChange(order, 'received')}
                              className="rounded-lg bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                            >
                              {pr.markReceived}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectingOrder(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-surface-subtle bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-800 hover:bg-surface-tint"
                          >
                            <Eye className="h-3 w-3" />
                            {dict.common.manage}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Supplier Intelligence Panel */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-cyan-600" />
              <h3 className="text-base font-semibold text-navy-900">{pr.supplierTitle}</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{pr.supplierSubtitle}</p>
          </div>
          <StatusBadge label={`${suppliers.length}`} variant="neutral" />
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {suppliers.map((sup) => (
            <article
              key={sup.supplier_id}
              className="rounded-xl border border-surface-subtle bg-surface-tint p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-navy-900">{sup.supplier_name}</h4>
                  <p className="text-xs text-slate-500">{sup.location}</p>
                </div>
                <StatusBadge
                  label={sup.is_simulated_data ? dict.common.simulated : dict.common.userAdded}
                  variant={sup.is_simulated_data ? 'info' : 'success'}
                />
              </div>

              <p className="mt-2 text-xs text-navy-800">{sup.contact_info}</p>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-surface-subtle bg-white p-2.5 text-[11px]">
                <div>
                  <p className="text-slate-400">SQLite</p>
                  <p className="font-semibold text-navy-900">
                    {sup.total_orders_count} ({sup.completed_orders_count})
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">{dict.common.priceNa}</p>
                  <p className="font-medium text-slate-500">
                    {sup.price_data_available && sup.unit_price !== null
                      ? `$${sup.unit_price}`
                      : dict.common.notAvailable}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Lead Time / SLA</p>
                  <p className="font-medium text-slate-500">
                    {sup.lead_time_data_available ? `${sup.average_lead_time_days}d` : dict.common.notAvailable}
                  </p>
                </div>
              </div>

              <p className="mt-2 text-[11px] text-slate-600">
                {sup.supplied_medicines.length > 0
                  ? sup.supplied_medicines.join(', ')
                  : dict.common.noMatches}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Explainable AI Insights Panel */}
      <InsightsPanel data={insights} loading={loading} />

      {/* Modals */}
      <CreateOrderModal
        open={orderModalOpen}
        recommendation={selectedRec}
        facilities={facilities}
        medicines={medicines}
        suppliers={suppliers}
        onClose={() => {
          setOrderModalOpen(false);
          setSelectedRec(null);
        }}
        onSubmit={handleCreateOrder}
      />

      <OrderDetailModal
        order={inspectingOrder}
        busy={actionBusy}
        onClose={() => setInspectingOrder(null)}
        onUpdateStatus={async (id, nextStatus, receivedQuantity) => {
          const matchedOrder = orders.find((o) => o.procurement_id === id) ?? inspectingOrder;
          if (!matchedOrder) return;
          await requestStatusChange(matchedOrder, nextStatus, receivedQuantity);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        onClose={() => setPendingConfirm(null)}
        onConfirm={() => {
          if (!pendingConfirm) return;
          void executeStatusUpdate(
            pendingConfirm.order.procurement_id,
            pendingConfirm.nextStatus,
            pendingConfirm.receivedQuantity,
          );
        }}
        title={
          pendingConfirm?.nextStatus === 'cancelled'
            ? dict.common.cancel
            : pr.markReceived
        }
        description={
          pendingConfirm?.nextStatus === 'cancelled'
            ? `#PO-${pendingConfirm.order.procurement_id}`
            : pendingConfirm?.nextStatus === 'partially_received'
              ? `#PO-${pendingConfirm.order.procurement_id} · +${pendingConfirm.receivedQuantity} ${pendingConfirm.order.unit ?? dict.common.units} → ${pendingConfirm.order.facility_name}`
              : `#PO-${pendingConfirm?.order.procurement_id} · +${pendingConfirm?.order.remaining_quantity} ${pendingConfirm?.order.unit ?? dict.common.units} → ${pendingConfirm?.order.facility_name}`
        }
        confirmLabel={
          pendingConfirm?.nextStatus === 'cancelled'
            ? dict.common.cancel
            : pr.markReceived
        }
        busy={actionBusy}
      />
    </div>
  );
}
