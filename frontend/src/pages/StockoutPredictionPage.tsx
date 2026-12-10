import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  Eye,
  Info,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { PredictionDetailModal } from '@/components/predictions/PredictionDetailModal';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { facilitiesApi, medicinesApi, predictionsApi } from '@/services/api';
import type {
  Facility,
  Medicine,
  PredictionConfidenceLevel,
  PredictionRiskLevel,
  StockoutPredictionItem,
  StockoutPredictionSummary,
} from '@/types/supplyChain';
import { cn } from '@/utils/navigation';
import { formatDateShort } from '@/utils/stockStatus';

const RISK_BADGE_VARIANT: Record<PredictionRiskLevel, 'danger' | 'warning' | 'info' | 'success'> = {
  Critical: 'danger',
  High: 'warning',
  Medium: 'info',
  Low: 'success',
};

const CONFIDENCE_BADGE_VARIANT: Record<PredictionConfidenceLevel, 'success' | 'info' | 'warning'> = {
  High: 'success',
  Medium: 'info',
  Low: 'warning',
};

const RISK_CARDS: Array<{
  level: PredictionRiskLevel;
  label: string;
  helper: string;
  cardClass: string;
  countClass: string;
}> = [
  {
    level: 'Critical',
    label: 'Critical Risk',
    helper: '≤ 7 days cover or < 50% min buffer',
    cardClass: 'border-rose-200/90 bg-rose-50/50 hover:border-rose-300',
    countClass: 'text-rose-700',
  },
  {
    level: 'High',
    label: 'High Risk',
    helper: '≤ 14 days cover or below min stock',
    cardClass: 'border-amber-200/90 bg-amber-50/50 hover:border-amber-300',
    countClass: 'text-amber-700',
  },
  {
    level: 'Medium',
    label: 'Medium Risk',
    helper: '≤ 30 days cover or near min buffer',
    cardClass: 'border-cyan-500/25 bg-cyan-500/5 hover:border-cyan-500/50',
    countClass: 'text-cyan-700',
  },
  {
    level: 'Low',
    label: 'Low Risk',
    helper: '> 30 days cover & adequate buffer',
    cardClass: 'border-teal-500/25 bg-teal-500/5 hover:border-teal-500/50',
    countClass: 'text-teal-700',
  },
];

export function StockoutPredictionPage() {
  const { language, dict, t } = useLanguage();
  const p = dict.predictions;

  const riskCardsLocalized = [
    { ...RISK_CARDS[0], label: p.criticalRisk, helper: p.criticalHelper },
    { ...RISK_CARDS[1], label: p.highRisk, helper: p.highHelper },
    { ...RISK_CARDS[2], label: p.mediumRisk, helper: p.mediumHelper },
    { ...RISK_CARDS[3], label: p.lowRisk, helper: p.lowHelper },
  ];

  const [predictions, setPredictions] = useState<StockoutPredictionItem[]>([]);
  const [summary, setSummary] = useState<StockoutPredictionSummary | null>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [facilityFilter, setFacilityFilter] = useState('all');
  const [medicineFilter, setMedicineFilter] = useState('all');
  const [riskFilter, setRiskFilter] = useState<'all' | PredictionRiskLevel>('all');
  const [lookbackDays, setLookbackDays] = useState(30);

  // Detail modal
  const [selectedPrediction, setSelectedPrediction] = useState<StockoutPredictionItem | null>(
    null,
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [predRes, facRes, medRes] = await Promise.all([
        predictionsApi.getStockout({
          lookback_days: lookbackDays,
          facility_id: facilityFilter !== 'all' ? Number(facilityFilter) : undefined,
          medicine_id: medicineFilter !== 'all' ? Number(medicineFilter) : undefined,
          risk_level: riskFilter !== 'all' ? riskFilter : undefined,
        }),
        facilitiesApi.list(),
        medicinesApi.list(),
      ]);
      setPredictions(predRes.predictions);
      setSummary(predRes.summary);
      setFacilities(facRes);
      setMedicines(medRes);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load stockout predictions from backend.',
      );
    } finally {
      setLoading(false);
    }
  }, [lookbackDays, facilityFilter, medicineFilter, riskFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const visiblePredictions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return predictions;
    return predictions.filter(
      (item) =>
        item.medicine_name.toLowerCase().includes(q) ||
        item.generic_name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.facility_name.toLowerCase().includes(q),
    );
  }, [predictions, searchTerm]);

  const summaryCounts: Record<PredictionRiskLevel, number> = {
    Critical: summary?.critical_count ?? 0,
    High: summary?.high_count ?? 0,
    Medium: summary?.medium_count ?? 0,
    Low: summary?.low_count ?? 0,
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Methodology Notice */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={p.badgeModel} variant="info" dot />
              <StatusBadge label={p.badgeLive} variant="success" dot />
              {summary && summary.simulated_records_count > 0 && (
                <StatusBadge
                  label={t('predictions.badgeSimRows', {
                    count: summary.simulated_records_count,
                  })}
                  variant="neutral"
                />
              )}
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {p.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{p.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={lookbackDays}
              onChange={(e) => setLookbackDays(Number(e.target.value))}
              aria-label="Consumption analysis lookback window"
              className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs font-medium text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            >
              <option value={14}>{t('predictions.windowDays', { days: 14 })}</option>
              <option value={30}>{t('predictions.windowDays', { days: 30 })}</option>
              <option value={60}>{t('predictions.windowDays', { days: 60 })}</option>
              <option value={90}>{t('predictions.windowDays', { days: 90 })}</option>
            </select>

            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 transition-colors hover:bg-surface-base"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {dict.common.recalculate}
            </button>
          </div>
        </div>

        {/* Methodology Transparency Notice */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-4 py-3 text-xs text-navy-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />
          <div>
            <span className="font-semibold">{p.transparencyTitle}</span>{' '}
            {summary?.methodology_note ?? ''}
          </div>
        </div>

        {/* Risk Summary Cards (Clickable Filters) */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {riskCardsLocalized.map((card) => {
            const isSelected = riskFilter === card.level;
            return (
              <button
                key={card.level}
                type="button"
                onClick={() =>
                  setRiskFilter((prev) => (prev === card.level ? 'all' : card.level))
                }
                className={cn(
                  'rounded-2xl border p-4 text-left transition-all',
                  card.cardClass,
                  isSelected && 'ring-2 ring-navy-900',
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-navy-900">{card.label}</span>
                  <ShieldAlert className={cn('h-4 w-4', card.countClass)} />
                </div>
                <p className={cn('mt-2 text-2xl font-bold', card.countClass)}>
                  {loading ? '—' : summaryCounts[card.level]}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">{card.helper}</p>
              </button>
            );
          })}
        </div>

        {summary && (summary.insufficient_data_count > 0 || summary.limited_data_count > 0) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                {t('predictions.insufficientBanner', {
                  zero: summary.insufficient_data_count,
                  one: summary.limited_data_count,
                  days: summary.lookback_days,
                })}
              </span>
            </span>
            {summary.average_days_remaining !== null && (
              <span className="font-semibold text-navy-900">
                {t('predictions.avgCoverLabel', { days: summary.average_days_remaining })}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Search & Filters */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-4 shadow-card sm:p-5">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={p.searchPlaceholder}
              aria-label={p.searchPlaceholder}
              className="w-full rounded-xl border border-surface-subtle bg-surface-tint py-2 pl-9 pr-3 text-xs text-navy-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            aria-label={p.allFacilities}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{p.allFacilities}</option>
            {facilities.map((fac) => (
              <option key={fac.facility_id} value={String(fac.facility_id)}>
                {fac.facility_name}
              </option>
            ))}
          </select>

          <select
            value={medicineFilter}
            onChange={(e) => setMedicineFilter(e.target.value)}
            aria-label={p.allMedicines}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{p.allMedicines}</option>
            {medicines.map((med) => (
              <option key={med.medicine_id} value={String(med.medicine_id)}>
                {med.medicine_name}
              </option>
            ))}
          </select>

          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value as 'all' | PredictionRiskLevel)}
            aria-label={p.allRisks}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{p.allRisks}</option>
            <option value="Critical">{p.criticalRisk}</option>
            <option value="High">{p.highRisk}</option>
            <option value="Medium">{p.mediumRisk}</option>
            <option value="Low">{p.lowRisk}</option>
          </select>
        </div>
      </section>

      {/* Predictions Table */}
      <section className="overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-card">
        {loading ? (
          <div className="space-y-3 p-6 animate-pulse">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-14 rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : loadError ? (
          <div className="p-8 text-center">
            <Database className="mx-auto h-8 w-8 text-amber-500" />
            <p className="mt-2 text-sm font-semibold text-navy-900">{p.unableToLoad}</p>
            <p className="mt-1 text-xs text-slate-500">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadData()}
              className="mt-4 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              {p.retryEngine}
            </button>
          </div>
        ) : visiblePredictions.length === 0 ? (
          <div className="p-10 text-center">
            <Activity className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-navy-900">{p.noMatchesTitle}</p>
            <p className="mt-1 text-xs text-slate-500">{p.noMatchesHint}</p>
            {(searchTerm ||
              facilityFilter !== 'all' ||
              medicineFilter !== 'all' ||
              riskFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setFacilityFilter('all');
                  setMedicineFilter('all');
                  setRiskFilter('all');
                }}
                className="mt-4 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-semibold text-navy-800 hover:bg-surface-base"
              >
                {dict.common.resetFilters}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-left text-xs">
              <thead className="border-b border-surface-subtle bg-surface-tint text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">{p.colMedFac}</th>
                  <th className="px-4 py-3.5">{p.colStockMin}</th>
                  <th className="px-4 py-3.5">{p.colAvgUsage}</th>
                  <th className="px-4 py-3.5">{p.colDaysLeft}</th>
                  <th className="px-4 py-3.5">{p.colExpectedOut}</th>
                  <th className="px-4 py-3.5">{p.colRisk}</th>
                  <th className="px-4 py-3.5">{p.colConfidence}</th>
                  <th className="px-4 py-3.5 text-right">{p.colExplanation}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-subtle">
                {visiblePredictions.map((item) => (
                  <tr
                    key={item.inventory_id}
                    className="transition-colors hover:bg-surface-tint"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedPrediction(item)}
                          className="text-left font-semibold text-navy-900 hover:text-teal-600"
                        >
                          {item.medicine_name}
                        </button>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            item.is_simulated_data
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-teal-500/10 text-teal-700'
                          }`}
                        >
                          {item.is_simulated_data ? dict.common.simulated : dict.common.userAdded}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {item.facility_name} · {item.category}
                      </p>
                    </td>

                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-navy-900">
                        {item.available_quantity.toLocaleString()} {item.unit}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {dict.common.minLevel}: {item.minimum_stock_level} · {dict.common.reserved}:{' '}
                        {item.reserved_quantity}
                      </p>
                    </td>

                    <td className="px-4 py-3.5">
                      {item.data_sufficiency === 'insufficient' ? (
                        <span className="text-slate-400">{p.noLogs}</span>
                      ) : (
                        <div>
                          <p className="font-semibold text-navy-900">
                            {item.average_daily_consumption.toFixed(2)} {dict.common.perDay}
                          </p>
                          <p className="inline-flex items-center gap-1 text-[11px] capitalize text-slate-500">
                            <TrendingUp className="h-3 w-3 text-teal-500" />
                            {item.consumption_trend.replace('_', ' ')} ({item.consumption_records_count})
                          </p>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 font-semibold">
                      {item.estimated_days_remaining !== null ? (
                        <span
                          className={cn(
                            item.estimated_days_remaining <= 7
                              ? 'text-rose-700'
                              : item.estimated_days_remaining <= 14
                                ? 'text-amber-700'
                                : 'text-navy-900',
                          )}
                        >
                          {item.estimated_days_remaining.toFixed(1)} {dict.common.days}
                        </span>
                      ) : (
                        <span className="text-slate-400">{p.notEstimable}</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-navy-800">
                      {item.expected_stockout_date ? (
                        <span className="font-medium">
                          {formatDateShort(item.expected_stockout_date)}
                        </span>
                      ) : (
                        <span className="text-slate-400">{p.insufficientHistory}</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          label={localizeStatus(language, item.risk_level)}
                          variant={RISK_BADGE_VARIANT[item.risk_level]}
                          dot
                        />
                        <span className="text-[11px] text-slate-400">
                          {item.risk_score}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={
                          item.data_sufficiency === 'insufficient'
                            ? p.lowNoLogs
                            : item.data_sufficiency === 'limited'
                              ? p.lowOneLog
                              : localizeStatus(language, item.confidence_level)
                        }
                        variant={CONFIDENCE_BADGE_VARIANT[item.confidence_level]}
                      />
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedPrediction(item)}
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

      <PredictionDetailModal
        prediction={selectedPrediction}
        lookbackDays={lookbackDays}
        onClose={() => setSelectedPrediction(null)}
      />
    </div>
  );
}
