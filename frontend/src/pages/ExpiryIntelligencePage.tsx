import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  Clock,
  Database,
  Eye,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { ExpiryBatchModal } from '@/components/expiry/ExpiryBatchModal';
import { ExpiryDistributionChart } from '@/components/expiry/ExpiryDistributionChart';
import { FefoRecommendationPanel } from '@/components/expiry/FefoRecommendationPanel';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { expiryApi, facilitiesApi, medicinesApi } from '@/services/api';
import type {
  ExpiryBatchItem,
  ExpiryStatusLabel,
  ExpirySummaryResponse,
  Facility,
  FefoRecommendationsResponse,
  Medicine,
} from '@/types/supplyChain';
import { cn } from '@/utils/navigation';
import { formatDateShort } from '@/utils/stockStatus';

const STATUS_VARIANT: Record<
  ExpiryStatusLabel,
  'danger' | 'warning' | 'info' | 'success' | 'neutral'
> = {
  Expired: 'danger',
  Critical: 'danger',
  Warning: 'warning',
  Safe: 'success',
  Unknown: 'neutral',
};

export function ExpiryIntelligencePage() {
  const { language, dict, t } = useLanguage();
  const ex = dict.expiry;
  const [batches, setBatches] = useState<ExpiryBatchItem[]>([]);
  const [summary, setSummary] = useState<ExpirySummaryResponse | null>(null);
  const [fefoData, setFefoData] = useState<FefoRecommendationsResponse | null>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [facilityFilter, setFacilityFilter] = useState('all');
  const [medicineFilter, setMedicineFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ExpiryStatusLabel>('all');
  const [windowDays, setWindowDays] = useState<string>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Detail modal
  const [selectedBatch, setSelectedBatch] = useState<ExpiryBatchItem | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const facId = facilityFilter !== 'all' ? Number(facilityFilter) : undefined;
      const medId = medicineFilter !== 'all' ? Number(medicineFilter) : undefined;
      const withinDays = windowDays !== 'all' ? Number(windowDays) : undefined;

      const [batchRes, fefoRes, facRes, medRes] = await Promise.all([
        expiryApi.getBatches({
          facility_id: facId,
          medicine_id: medId,
          expiry_status: statusFilter !== 'all' ? statusFilter : undefined,
          within_days: withinDays,
          start_date: startDate || undefined,
          end_date: endDate || undefined,
        }),
        expiryApi.getFefoRecommendations({
          facility_id: facId,
          medicine_id: medId,
        }),
        facilitiesApi.list(),
        medicinesApi.list(),
      ]);

      setBatches(batchRes.batches);
      setSummary(batchRes.summary);
      setFefoData(fefoRes);
      setFacilities(facRes);
      setMedicines(medRes);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load expiry intelligence data from backend.',
      );
    } finally {
      setLoading(false);
    }
  }, [facilityFilter, medicineFilter, statusFilter, windowDays, startDate, endDate]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const visibleBatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return batches;
    return batches.filter(
      (b) =>
        b.batch_number.toLowerCase().includes(q) ||
        b.medicine_name.toLowerCase().includes(q) ||
        b.generic_name.toLowerCase().includes(q) ||
        b.facility_name.toLowerCase().includes(q),
    );
  }, [batches, searchTerm]);

  const handleInspectById = (batchId: number) => {
    const found = batches.find((b) => b.batch_id === batchId);
    if (found) {
      setSelectedBatch(found);
      return;
    }
    void expiryApi
      .getBatchDetail(batchId)
      .then((detail) => setSelectedBatch(detail))
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Summary Cards */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={ex.badgeFefo} variant="info" dot />
              <StatusBadge label={ex.badgeLive} variant="success" dot />
              {summary && summary.simulated_batches_count > 0 && (
                <StatusBadge
                  label={t('expiry.badgeSimBatches', {
                    count: summary.simulated_batches_count,
                  })}
                  variant="neutral"
                />
              )}
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {ex.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{ex.subtitle}</p>
          </div>

          <button
            type="button"
            onClick={() => void fetchAll()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 transition-colors hover:bg-surface-base"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {ex.refreshAnalysis}
          </button>
        </div>

        {/* 4 Status Summary Cards */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === 'Expired' ? 'all' : 'Expired'))}
            className={cn(
              'rounded-2xl border border-rose-200/90 bg-rose-50/50 p-4 text-left transition-all hover:border-rose-300',
              statusFilter === 'Expired' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{ex.expiredBatches}</span>
              <AlertOctagon className="h-4 w-4 text-rose-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-rose-700">
              {loading ? '—' : summary?.expired_count ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-rose-700/80">
              {t('expiry.unitsQuarantined', {
                count: summary?.expired_units.toLocaleString() ?? 0,
              })}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === 'Critical' ? 'all' : 'Critical'))}
            className={cn(
              'rounded-2xl border border-amber-200/90 bg-amber-50/50 p-4 text-left transition-all hover:border-amber-300',
              statusFilter === 'Critical' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{ex.criticalLabel}</span>
              <Clock className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-700">
              {loading ? '—' : summary?.critical_count ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-amber-700/80">
              {summary?.critical_units.toLocaleString() ?? 0} {dict.common.units} ·{' '}
              {summary?.expiring_7_days_count ?? 0} ≤ 7d
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === 'Warning' ? 'all' : 'Warning'))}
            className={cn(
              'rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-4 text-left transition-all hover:border-cyan-500/50',
              statusFilter === 'Warning' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{ex.warningLabel}</span>
              <Clock className="h-4 w-4 text-cyan-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-cyan-700">
              {loading ? '—' : summary?.warning_count ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-cyan-700/80">
              {summary?.warning_units.toLocaleString() ?? 0} {dict.common.units} (≤ 60d)
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === 'Safe' ? 'all' : 'Safe'))}
            className={cn(
              'rounded-2xl border border-teal-500/25 bg-teal-500/5 p-4 text-left transition-all hover:border-teal-500/50',
              statusFilter === 'Safe' && 'ring-2 ring-navy-900',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-navy-900">{ex.safeLabel}</span>
              <ShieldCheck className="h-4 w-4 text-teal-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-teal-700">
              {loading ? '—' : summary?.safe_count ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-teal-700/80">
              {summary?.safe_units.toLocaleString() ?? 0} {dict.common.units} ·{' '}
              {summary?.expiring_90_days_count ?? 0} ≤ 90d
            </p>
          </button>
        </div>

        {/* 7/30/60/90 Horizon Strip + Cost Notice */}
        {summary && (
          <div className="mt-4 flex flex-col gap-2 rounded-xl border border-surface-subtle bg-surface-tint px-4 py-3 text-xs text-slate-600 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-navy-900">{ex.validHorizonUnits}</span>
              <span>
                ≤ 7d: <strong>{summary.expiring_7_days_units.toLocaleString()}</strong>
              </span>
              <span>
                ≤ 30d: <strong>{summary.expiring_30_days_units.toLocaleString()}</strong>
              </span>
              <span>
                ≤ 60d: <strong>{summary.expiring_60_days_units.toLocaleString()}</strong>
              </span>
              <span>
                ≤ 90d: <strong>{summary.expiring_90_days_units.toLocaleString()}</strong>
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              {summary.cost_data_note}
            </span>
          </div>
        )}
      </section>

      {/* Distribution Chart */}
      <ExpiryDistributionChart distribution={summary?.timeline_distribution ?? []} />

      {/* Search & Filters */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-4 shadow-card sm:p-5">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={ex.searchPlaceholder}
              aria-label={ex.searchPlaceholder}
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
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ExpiryStatusLabel)}
            aria-label={dict.common.status}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{dict.inventory.allStatuses}</option>
            <option value="Expired">{localizeStatus(language, 'Expired')}</option>
            <option value="Critical">{ex.criticalLabel}</option>
            <option value="Warning">{ex.warningLabel}</option>
            <option value="Safe">{ex.safeLabel}</option>
          </select>

          <select
            value={windowDays}
            onChange={(e) => setWindowDays(e.target.value)}
            aria-label={ex.allWindows}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{ex.allWindows}</option>
            <option value="7">{t('expiry.withinDays', { days: 7 })}</option>
            <option value="30">{t('expiry.withinDays', { days: 30 })}</option>
            <option value="60">{t('expiry.withinDays', { days: 60 })}</option>
            <option value="90">{t('expiry.withinDays', { days: 90 })}</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-surface-subtle pt-3 text-xs">
          <span className="font-medium text-slate-500">{ex.dateRangeLabel}</span>
          <label className="inline-flex items-center gap-1.5 text-slate-600">
            {ex.from}
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-surface-subtle bg-surface-tint px-2.5 py-1 text-xs text-navy-900"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-slate-600">
            {ex.to}
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-surface-subtle bg-surface-tint px-2.5 py-1 text-xs text-navy-900"
            />
          </label>
          {(searchTerm ||
            facilityFilter !== 'all' ||
            medicineFilter !== 'all' ||
            statusFilter !== 'all' ||
            windowDays !== 'all' ||
            startDate ||
            endDate) && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setFacilityFilter('all');
                setMedicineFilter('all');
                setStatusFilter('all');
                setWindowDays('all');
                setStartDate('');
                setEndDate('');
              }}
              className="ml-auto rounded-lg border border-surface-subtle bg-surface-tint px-3 py-1 font-medium text-navy-800 hover:bg-surface-base"
            >
              {dict.common.clearFilters}
            </button>
          )}
        </div>
      </section>

      {/* Batch Table */}
      <section className="overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-card">
        {loading ? (
          <div className="space-y-3 p-6 animate-pulse">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-12 rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : loadError ? (
          <div className="p-8 text-center">
            <Database className="mx-auto h-8 w-8 text-amber-500" />
            <p className="mt-2 text-sm font-semibold text-navy-900">{dict.common.noMatches}</p>
            <p className="mt-1 text-xs text-slate-500">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchAll()}
              className="mt-4 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              {dict.common.retryConnection}
            </button>
          </div>
        ) : visibleBatches.length === 0 ? (
          <div className="p-10 text-center">
            <Clock className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-navy-900">{dict.common.noMatches}</p>
            <p className="mt-1 text-xs text-slate-500">{dict.inventory.noRecordsHint}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-xs">
              <thead className="border-b border-surface-subtle bg-surface-tint text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">{ex.colBatch}</th>
                  <th className="px-4 py-3.5">{ex.colMedicine}</th>
                  <th className="px-4 py-3.5">{ex.colFacility}</th>
                  <th className="px-4 py-3.5">{ex.colQty}</th>
                  <th className="px-4 py-3.5">{ex.colExpiryDate}</th>
                  <th className="px-4 py-3.5">{ex.colDaysLeft}</th>
                  <th className="px-4 py-3.5">{ex.colStatus}</th>
                  <th className="px-4 py-3.5">{ex.colFefoRank}</th>
                  <th className="px-4 py-3.5 text-right">{ex.colDetails}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-subtle">
                {visibleBatches.map((batch) => (
                  <tr
                    key={batch.batch_id}
                    className="transition-colors hover:bg-surface-tint"
                  >
                    <td className="px-4 py-3.5 font-mono font-semibold text-navy-900">
                      {batch.batch_number}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-navy-900">{batch.medicine_name}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            batch.is_simulated_data
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-teal-500/10 text-teal-700'
                          }`}
                        >
                          {batch.is_simulated_data ? dict.common.simulated : dict.common.userAdded}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {batch.category} · {batch.unit}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 text-navy-800">{batch.facility_name}</td>

                    <td className="px-4 py-3.5 font-semibold text-navy-900">
                      {batch.quantity.toLocaleString()}
                    </td>

                    <td className="px-4 py-3.5 font-medium text-navy-800">
                      {batch.expiry_date ? formatDateShort(batch.expiry_date) : dict.common.notAvailable}
                    </td>

                    <td className="px-4 py-3.5 font-semibold">
                      {batch.days_remaining === null ? (
                        <span className="text-slate-400">{dict.common.unknown}</span>
                      ) : batch.days_remaining < 0 ? (
                        <span className="text-rose-700">
                          -{Math.abs(batch.days_remaining)} {dict.common.days}
                        </span>
                      ) : (
                        <span
                          className={cn(
                            batch.days_remaining <= 7
                              ? 'text-rose-700'
                              : batch.days_remaining <= 30
                                ? 'text-amber-700'
                                : 'text-navy-900',
                          )}
                        >
                          {batch.days_remaining} {dict.common.days}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={localizeStatus(language, batch.expiry_status)}
                        variant={STATUS_VARIANT[batch.expiry_status]}
                        dot
                      />
                    </td>

                    <td className="px-4 py-3.5">
                      {batch.is_expired ? (
                        <span className="text-[11px] font-medium text-rose-600">{ex.excluded}</span>
                      ) : batch.is_fefo_priority ? (
                        <StatusBadge label={ex.useFirstBadge} variant="success" />
                      ) : batch.fefo_rank !== null ? (
                        <span className="text-xs font-medium text-slate-600">
                          #{batch.fefo_rank}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedBatch(batch)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
                      >
                        <Eye className="h-3.5 w-3.5 text-cyan-300" />
                        {dict.common.inspect}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* FEFO Recommendation & Quarantine Panel */}
      <FefoRecommendationPanel
        data={fefoData}
        loading={loading}
        onInspectBatch={handleInspectById}
      />

      {/* Batch Detail Modal */}
      <ExpiryBatchModal
        batch={selectedBatch}
        costDataNote={
          summary?.cost_data_note ??
          'Cost data is not stored in the medicine catalog; tracking unit quantities at risk.'
        }
        onClose={() => setSelectedBatch(null)}
      />
    </div>
  );
}
