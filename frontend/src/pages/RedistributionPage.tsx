import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Database,
  Eye,
  Info,
  PackageCheck,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AnimatedCounter } from '@/components/AnimatedCounter';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FeedbackBanner, type FeedbackMessage } from '@/components/FeedbackBanner';
import { StatusBadge } from '@/components/StatusBadge';
import {
  CreateProposalModal,
  RedistributionDetailModal,
} from '@/components/redistribution/RedistributionModals';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import {
  facilitiesApi,
  inventoryApi,
  medicinesApi,
  redistributionApi,
} from '@/services/api';
import type {
  Facility,
  InventoryRecord,
  Medicine,
  RedistributionProposalPayload,
  RedistributionRecommendationItem,
  RedistributionRecord,
  RedistributionSummaryResponse,
  TransferStatus,
} from '@/types/supplyChain';
import { cn } from '@/utils/navigation';
import { formatDateShort, formatDateTime } from '@/utils/stockStatus';

const STATUS_BADGE_MAP: Record<
  TransferStatus,
  { label: string; variant: 'info' | 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  proposed: { label: 'Proposed', variant: 'info' },
  pending: { label: 'Proposed', variant: 'info' },
  approved: { label: 'Approved', variant: 'success' },
  in_transit: { label: 'In Transit', variant: 'warning' },
  completed: { label: 'Completed', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'danger' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

export function RedistributionPage() {
  const { language, dict, t } = useLanguage();
  const rd = dict.redistribution;
  const [recommendations, setRecommendations] = useState<RedistributionRecommendationItem[]>([]);
  const [unmatchedShortages, setUnmatchedShortages] = useState<RedistributionRecommendationItem[]>(
    [],
  );
  const [records, setRecords] = useState<RedistributionRecord[]>([]);
  const [summary, setSummary] = useState<RedistributionSummaryResponse | null>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [facilityFilter, setFacilityFilter] = useState('all');
  const [medicineFilter, setMedicineFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TransferStatus>('all');

  // Modals & action states
  const [proposalModalOpen, setProposalModalOpen] = useState(false);
  const [selectedRecommendation, setSelectedRecommendation] =
    useState<RedistributionRecommendationItem | null>(null);
  const [inspectingRecord, setInspectingRecord] = useState<RedistributionRecord | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    record: RedistributionRecord;
    nextStatus: TransferStatus;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const facId = facilityFilter !== 'all' ? Number(facilityFilter) : undefined;
      const medId = medicineFilter !== 'all' ? Number(medicineFilter) : undefined;

      const [recRes, recList, facList, medList, invList] = await Promise.all([
        redistributionApi.getRecommendations({
          facility_id: facId,
          medicine_id: medId,
        }),
        redistributionApi.listRecords({
          facility_id: facId,
          medicine_id: medId,
          transfer_status: statusFilter !== 'all' ? statusFilter : undefined,
        }),
        facilitiesApi.list(),
        medicinesApi.list(),
        inventoryApi.list(),
      ]);

      setSummary(recRes.summary);
      setRecommendations(recRes.recommendations);
      setUnmatchedShortages(recRes.unmatched_shortages);
      setRecords(recList);
      setFacilities(facList);
      setMedicines(medList);
      setInventory(invList);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load redistribution recommendations and records.',
      );
    } finally {
      setLoading(false);
    }
  }, [facilityFilter, medicineFilter, statusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const visibleRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        (r.medicine_name ?? '').toLowerCase().includes(q) ||
        (r.source_facility_name ?? '').toLowerCase().includes(q) ||
        (r.destination_facility_name ?? '').toLowerCase().includes(q),
    );
  }, [records, searchTerm]);

  const visibleRecommendations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return recommendations;
    return recommendations.filter(
      (rec) =>
        rec.medicine_name.toLowerCase().includes(q) ||
        (rec.donor_facility_name ?? '').toLowerCase().includes(q) ||
        rec.receiver_facility_name.toLowerCase().includes(q),
    );
  }, [recommendations, searchTerm]);

  const handleCreateProposal = async (payload: RedistributionProposalPayload) => {
    const created = await redistributionApi.createProposal(payload);
    setFeedback({
      type: 'success',
      text: `Transfer proposal #RD-${created.redistribution_id} created (${created.transfer_quantity} ${created.unit ?? 'units'} of ${created.medicine_name}).`,
    });
    await loadAll();
  };

  const executeStatusUpdate = async (redistributionId: number, nextStatus: TransferStatus) => {
    setActionBusy(true);
    try {
      const updated = await redistributionApi.updateStatus(redistributionId, nextStatus);
      setFeedback({
        type: 'success',
        text:
          nextStatus === 'completed'
            ? `Transfer #RD-${redistributionId} completed atomically. Donor and receiver inventories updated.`
            : `Transfer #RD-${redistributionId} status updated to ${STATUS_BADGE_MAP[nextStatus].label}.`,
      });
      if (inspectingRecord?.redistribution_id === redistributionId) {
        setInspectingRecord(updated);
      }
      setPendingConfirmation(null);
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update transfer status.',
      });
      setPendingConfirmation(null);
    } finally {
      setActionBusy(false);
    }
  };

  const requestStatusChange = async (
    record: RedistributionRecord,
    nextStatus: TransferStatus,
  ) => {
    if (nextStatus === 'completed' || nextStatus === 'rejected' || nextStatus === 'cancelled') {
      setPendingConfirmation({ record, nextStatus });
      return;
    }
    await executeStatusUpdate(record.redistribution_id, nextStatus);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Summary Cards */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={rd.badgeMatching} variant="info" dot />
              <StatusBadge label={rd.badgeAtomic} variant="success" dot />
              {summary && summary.simulated_records_count > 0 && (
                <StatusBadge
                  label={`${summary.simulated_records_count} ${dict.common.simulated}`}
                  variant="neutral"
                />
              )}
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {rd.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{rd.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 transition-colors hover:bg-surface-base"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {rd.refreshMatches}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedRecommendation(null);
                setProposalModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
            >
              <Plus className="h-3.5 w-3.5 text-cyan-300" />
              {rd.newProposal}
            </button>
          </div>
        </div>

        {/* Workflow Summary Cards */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'proposed' ? 'all' : 'proposed'))
            }
            className={cn(
              'rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-4 text-left transition-all hover:border-cyan-500/50',
              statusFilter === 'proposed' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{rd.proposedTransfers}</span>
              <Repeat className="h-4 w-4 text-cyan-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-cyan-700">
              {loading ? '—' : <AnimatedCounter value={summary?.proposed_count ?? 0} />}
            </p>
            <p className="mt-1 text-[11px] text-slate-600">{rd.awaitingReview}</p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'approved' ? 'all' : 'approved'))
            }
            className={cn(
              'rounded-2xl border border-teal-500/25 bg-teal-500/5 p-4 text-left transition-all hover:border-teal-500/50',
              statusFilter === 'approved' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{rd.approved}</span>
              <CheckCircle2 className="h-4 w-4 text-teal-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-teal-700">
              {loading ? '—' : <AnimatedCounter value={summary?.approved_count ?? 0} />}
            </p>
            <p className="mt-1 text-[11px] text-slate-600">{rd.clearedDispatch}</p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'in_transit' ? 'all' : 'in_transit'))
            }
            className={cn(
              'rounded-2xl border border-amber-200/90 bg-amber-50/50 p-4 text-left transition-all hover:border-amber-300',
              statusFilter === 'in_transit' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{rd.inTransit}</span>
              <Truck className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-700">
              {loading ? '—' : <AnimatedCounter value={summary?.in_transit_count ?? 0} />}
            </p>
            <p className="mt-1 text-[11px] text-slate-600">{rd.enRoute}</p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'completed' ? 'all' : 'completed'))
            }
            className={cn(
              'rounded-2xl border border-surface-subtle bg-surface-tint p-4 text-left transition-all hover:border-teal-500/40',
              statusFilter === 'completed' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{rd.completed}</span>
              <PackageCheck className="h-4 w-4 text-navy-800" />
            </div>
            <p className="mt-2 text-2xl font-bold text-navy-900">
              {loading ? '—' : <AnimatedCounter value={summary?.completed_count ?? 0} />}
            </p>
            <p className="mt-1 text-[11px] text-slate-600">
              {t('redistribution.unitsTransferred', {
                count: summary?.total_completed_units.toLocaleString() ?? 0,
              })}
            </p>
          </button>
        </div>
      </section>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Recommended Donor-Receiver Matches */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Repeat className="h-4 w-4 text-teal-600" />
              <h3 className="text-base font-semibold text-navy-900">{rd.matchesTitle}</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{rd.matchesSubtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge label={`${visibleRecommendations.length}`} variant="success" />
            {unmatchedShortages.length > 0 && (
              <StatusBadge label={`${unmatchedShortages.length}`} variant="warning" />
            )}
          </div>
        </div>

        {loading ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2 animate-pulse">
            {Array.from({ length: 2 }).map((_, idx) => (
              <div key={idx} className="h-44 rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : loadError ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-900">
            <Database className="mx-auto h-7 w-7 text-amber-600" />
            <p className="mt-2 font-semibold">{dict.common.noMatches}</p>
            <p className="mt-1">{loadError}</p>
          </div>
        ) : (
          <>
            {visibleRecommendations.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-surface-subtle bg-surface-tint p-6 text-center text-xs text-slate-500">
                {dict.common.noMatches}
              </div>
            ) : (
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                {visibleRecommendations.map((rec) => (
                  <article
                    key={`${rec.receiver_facility_id}-${rec.medicine_id}`}
                    className="flex flex-col justify-between rounded-xl border border-surface-subtle bg-surface-tint p-4 transition-all hover:border-cyan-500/40 hover:bg-white"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            label={localizeStatus(language, rec.receiver_stockout_risk)}
                            variant={rec.receiver_stockout_risk === 'Critical' ? 'danger' : 'warning'}
                            dot
                          />
                          <StatusBadge
                            label={localizeStatus(language, rec.confidence_level)}
                            variant={
                              rec.confidence_level === 'High'
                                ? 'success'
                                : rec.confidence_level === 'Medium'
                                  ? 'info'
                                  : 'neutral'
                            }
                          />
                        </div>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            rec.is_simulated_data
                              ? 'bg-slate-200/70 text-slate-600'
                              : 'bg-teal-500/10 text-teal-700'
                          }`}
                        >
                          {rec.is_simulated_data ? dict.common.simulated : dict.common.userAdded}
                        </span>
                      </div>

                      <h4 className="mt-3 text-sm font-bold text-navy-900">
                        {rec.medicine_name}{' '}
                        <span className="font-normal text-slate-500">· {rec.category}</span>
                      </h4>

                      {/* Corridor & Before/After Stock */}
                      <div className="mt-3 grid gap-2 rounded-xl border border-surface-subtle bg-white p-3 text-xs sm:grid-cols-2">
                        <div>
                          <p className="text-[11px] font-semibold text-teal-700">
                            Donor: {rec.donor_facility_name}
                          </p>
                          <p className="mt-0.5 text-slate-600">
                            Stock: <strong>{rec.donor_current_stock}</strong> →{' '}
                            <strong>{rec.donor_stock_after_transfer}</strong>{' '}
                            <span className="text-[11px] text-slate-400">
                              (min {rec.donor_minimum_stock})
                            </span>
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] font-semibold text-rose-700">
                            Receiver: {rec.receiver_facility_name}
                          </p>
                          <p className="mt-0.5 text-slate-600">
                            Stock: <strong>{rec.receiver_current_stock}</strong> →{' '}
                            <strong className="text-teal-700">
                              {rec.receiver_stock_after_transfer}
                            </strong>{' '}
                            <span className="text-[11px] text-slate-400">
                              (min {rec.receiver_minimum_stock})
                            </span>
                          </p>
                        </div>
                      </div>

                      {rec.fefo_batch_number && (
                        <p className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-teal-700">
                          <Calendar className="h-3.5 w-3.5" />
                          FEFO Batch: <strong className="font-mono">{rec.fefo_batch_number}</strong>{' '}
                          (Expires {rec.fefo_expiry_date ? formatDateShort(rec.fefo_expiry_date) : 'N/A'},{' '}
                          {rec.fefo_days_remaining}d left)
                        </p>
                      )}

                      <p className="mt-2 text-xs leading-relaxed text-slate-600">
                        {rec.explanation}
                      </p>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-surface-subtle pt-3">
                      <span className="text-xs font-semibold text-navy-900">
                        {rd.colQty}: {rec.recommended_transfer_quantity} {rec.unit}
                      </span>

                      {rec.existing_active_transfer_id ? (
                        <button
                          type="button"
                          onClick={() => {
                            const matchRec = records.find(
                              (r) => r.redistribution_id === rec.existing_active_transfer_id,
                            );
                            if (matchRec) setInspectingRecord(matchRec);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-500/20"
                        >
                          #RD-{rec.existing_active_transfer_id}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRecommendation(rec);
                            setProposalModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
                        >
                          <Plus className="h-3.5 w-3.5 text-cyan-300" />
                          {rd.proposeTransfer}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}

            {/* Unmatched Shortages Warning */}
            {unmatchedShortages.length > 0 && (
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    <h4>
                      {t('redistribution.unmatchedTitle', { count: unmatchedShortages.length })}
                    </h4>
                  </div>
                  <Link
                    to="/procurement"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-navy-900 hover:text-teal-600"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    {rd.goToProcurement}
                  </Link>
                </div>
                <ul className="mt-3 space-y-2 text-xs text-amber-900">
                  {unmatchedShortages.map((item) => (
                    <li
                      key={`${item.receiver_facility_id}-${item.medicine_id}`}
                      className="rounded-lg border border-amber-200/80 bg-white/80 px-3.5 py-2.5"
                    >
                      <span className="font-semibold">
                        {item.medicine_name} at {item.receiver_facility_name}
                      </span>{' '}
                      ({item.receiver_stockout_risk} Risk): {item.explanation}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>

      {/* Search & Filters for Transfer Records */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-4 shadow-card sm:p-5">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={rd.searchPlaceholder}
              aria-label={rd.searchPlaceholder}
              className="w-full rounded-xl border border-surface-subtle bg-surface-tint py-2 pl-9 pr-3 text-xs text-navy-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            aria-label={dict.inventory.allFacilities}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{dict.inventory.allFacilities}</option>
            {facilities.map((fac) => (
              <option key={fac.facility_id} value={String(fac.facility_id)}>
                {fac.facility_name}
              </option>
            ))}
          </select>

          <select
            value={medicineFilter}
            onChange={(e) => setMedicineFilter(e.target.value)}
            aria-label={dict.predictions.allMedicines}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{dict.predictions.allMedicines}</option>
            {medicines.map((med) => (
              <option key={med.medicine_id} value={String(med.medicine_id)}>
                {med.medicine_name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TransferStatus)}
            aria-label={rd.allStatuses}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{rd.allStatuses}</option>
            <option value="proposed">{localizeStatus(language, 'proposed')}</option>
            <option value="approved">{localizeStatus(language, 'approved')}</option>
            <option value="in_transit">{localizeStatus(language, 'in_transit')}</option>
            <option value="completed">{localizeStatus(language, 'completed')}</option>
            <option value="rejected">{localizeStatus(language, 'rejected')}</option>
            <option value="cancelled">{localizeStatus(language, 'cancelled')}</option>
          </select>
        </div>
      </section>

      {/* Transfer Workflow Table */}
      <section className="overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-subtle px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-navy-900">{rd.ledgerTitle}</h3>
            <p className="text-xs text-slate-500">{rd.ledgerSubtitle}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <Info className="h-3.5 w-3.5 text-slate-400" />
            {visibleRecords.length}
          </span>
        </div>

        {loading ? (
          <div className="space-y-3 p-6 animate-pulse">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-12 rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : visibleRecords.length === 0 ? (
          <div className="p-10 text-center">
            <Repeat className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-navy-900">{dict.common.noMatches}</p>
            <p className="mt-1 text-xs text-slate-500">{rd.ledgerSubtitle}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="border-b border-surface-subtle bg-surface-tint text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">{rd.colTransfer}</th>
                  <th className="px-4 py-3.5">{rd.colMedFefo}</th>
                  <th className="px-4 py-3.5">{rd.colCorridor}</th>
                  <th className="px-4 py-3.5">{rd.colQty}</th>
                  <th className="px-4 py-3.5">{dict.common.status}</th>
                  <th className="px-4 py-3.5">{dict.common.created}</th>
                  <th className="px-4 py-3.5 text-right">{rd.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-subtle">
                {visibleRecords.map((rec) => {
                  const statusMeta = STATUS_BADGE_MAP[rec.transfer_status] ?? {
                    label: rec.transfer_status,
                    variant: 'neutral' as const,
                  };
                  const canApprove =
                    rec.transfer_status === 'proposed' || rec.transfer_status === 'pending';
                  const canComplete = ['proposed', 'pending', 'approved', 'in_transit'].includes(
                    rec.transfer_status,
                  );

                  return (
                    <tr
                      key={rec.redistribution_id}
                      className="transition-colors hover:bg-surface-tint"
                    >
                      <td className="px-4 py-3.5">
                        <span className="font-mono font-semibold text-navy-900">
                          #RD-{rec.redistribution_id}
                        </span>
                        <div className="mt-1">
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
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-navy-900">
                          {rec.medicine_name ?? `Medicine #${rec.medicine_id}`}
                        </p>
                        {rec.fefo_batch_number ? (
                          <p className="mt-0.5 text-[11px] text-teal-700">
                            FEFO: <span className="font-mono">{rec.fefo_batch_number}</span> (
                            {rec.fefo_days_remaining}d left)
                          </p>
                        ) : (
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {rec.medicine_category ?? 'Inventory transfer'}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-medium text-navy-900">
                          {rec.source_facility_name ?? `Facility #${rec.source_facility_id}`}
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <ArrowRight className="h-3 w-3 text-teal-600" />
                          {rec.destination_facility_name ??
                            `Facility #${rec.destination_facility_id}`}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 font-semibold text-navy-900">
                        {rec.transfer_quantity.toLocaleString()} {rec.unit ?? 'units'}
                      </td>

                      <td className="px-4 py-3.5">
                        <StatusBadge
                          label={localizeStatus(language, rec.transfer_status)}
                          variant={statusMeta.variant}
                          dot
                        />
                      </td>

                      <td className="px-4 py-3.5 text-slate-500">
                        {formatDateTime(rec.created_at)}
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {canApprove && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void requestStatusChange(rec, 'approved')}
                              className="rounded-lg bg-teal-500/10 px-2.5 py-1 text-[11px] font-semibold text-teal-700 hover:bg-teal-500/20 disabled:opacity-50"
                            >
                              {rd.approve}
                            </button>
                          )}
                          {canComplete && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void requestStatusChange(rec, 'completed')}
                              className="rounded-lg bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                            >
                              {rd.complete}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectingRecord(rec)}
                            aria-label={`Inspect transfer #RD-${rec.redistribution_id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-surface-subtle bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-800 hover:bg-surface-tint"
                          >
                            <Eye className="h-3 w-3" />
                            {dict.common.details}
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

      {/* Modals */}
      <CreateProposalModal
        open={proposalModalOpen}
        recommendation={selectedRecommendation}
        facilities={facilities}
        medicines={medicines}
        inventory={inventory}
        onClose={() => {
          setProposalModalOpen(false);
          setSelectedRecommendation(null);
        }}
        onSubmit={handleCreateProposal}
      />

      <RedistributionDetailModal
        record={inspectingRecord}
        busy={actionBusy}
        onClose={() => setInspectingRecord(null)}
        onUpdateStatus={async (id, nextStatus) => {
          const rec = records.find((r) => r.redistribution_id === id) ?? inspectingRecord;
          if (!rec) return;
          await requestStatusChange(rec, nextStatus);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingConfirmation)}
        onClose={() => setPendingConfirmation(null)}
        onConfirm={() => {
          if (!pendingConfirmation) return;
          void executeStatusUpdate(
            pendingConfirmation.record.redistribution_id,
            pendingConfirmation.nextStatus,
          );
        }}
        title={
          pendingConfirmation?.nextStatus === 'completed'
            ? rd.confirmCompleteTitle
            : rd.confirmStatusTitle
        }
        description={
          pendingConfirmation?.nextStatus === 'completed'
            ? `#RD-${pendingConfirmation.record.redistribution_id}: ${pendingConfirmation.record.transfer_quantity} ${pendingConfirmation.record.unit ?? dict.common.units} (${pendingConfirmation.record.medicine_name}) · ${pendingConfirmation.record.source_facility_name} → ${pendingConfirmation.record.destination_facility_name}`
            : `#RD-${pendingConfirmation?.record.redistribution_id} → ${localizeStatus(language, pendingConfirmation?.nextStatus ?? '')}`
        }
        confirmLabel={
          pendingConfirmation?.nextStatus === 'completed'
            ? rd.confirmCompleteBtn
            : rd.confirmUpdateBtn
        }
        busy={actionBusy}
      />
    </div>
  );
}
