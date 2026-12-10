import { useCallback, useEffect, useState } from 'react';
import { Cpu, Database, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AnimatedCounter } from '@/components/AnimatedCounter';
import { StatusBadge } from '@/components/StatusBadge';
import { InsightsPanel } from '@/components/procurement/InsightsPanel';
import { useLanguage } from '@/i18n/LanguageContext';
import {
  expiryApi,
  predictionsApi,
  procurementApi,
  redistributionApi,
} from '@/services/api';
import type {
  ExpirySummaryResponse,
  ProcurementInsightsResponse,
  RedistributionSummaryResponse,
  StockoutPredictionSummary,
} from '@/types/supplyChain';

export function AIInsightsPage() {
  const { dict } = useLanguage();
  const ai = dict.aiInsights;
  const [insights, setInsights] = useState<ProcurementInsightsResponse | null>(null);
  const [predSummary, setPredSummary] = useState<StockoutPredictionSummary | null>(null);
  const [expirySummary, setExpirySummary] = useState<ExpirySummaryResponse | null>(null);
  const [redSummary, setRedSummary] = useState<RedistributionSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [insightData, predData, expData, redData] = await Promise.all([
        procurementApi.getInsights(30),
        predictionsApi.getSummary(30),
        expiryApi.getSummary(),
        redistributionApi.getSummary(),
      ]);
      setInsights(insightData);
      setPredSummary(predData);
      setExpirySummary(expData);
      setRedSummary(redData);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load supply-chain insights.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInsights();
  }, [loadInsights]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={ai.badgeTitle} variant="info" dot />
              <StatusBadge label={ai.badgeEvidence} variant="success" dot />
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {ai.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{ai.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadInsights()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 hover:bg-surface-base"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {ai.refreshInsights}
            </button>
            <Link
              to="/procurement"
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              <Cpu className="h-3.5 w-3.5 text-cyan-300" />
              {ai.openProcurement}
            </Link>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
            <p className="text-[11px] font-medium text-rose-700">{ai.criticalHighStockouts}</p>
            <p className="mt-1 text-2xl font-bold text-rose-700">
              {loading ? (
                '—'
              ) : (
                <AnimatedCounter
                  value={(predSummary?.critical_count ?? 0) + (predSummary?.high_count ?? 0)}
                />
              )}
            </p>
            <p className="text-[11px] text-rose-600/80">{dict.predictions.highHelper}</p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
            <p className="text-[11px] font-medium text-amber-700">{ai.nearExpiryUnits}</p>
            <p className="mt-1 text-2xl font-bold text-amber-700">
              {loading ? (
                '—'
              ) : (
                <AnimatedCounter value={expirySummary?.expiring_60_days_units ?? 0} />
              )}
            </p>
            <p className="text-[11px] text-amber-600/80">{dict.dashboard.kpis.nearExpiryHelper}</p>
          </div>

          <div className="rounded-xl border border-teal-500/25 bg-teal-500/5 p-4">
            <p className="text-[11px] font-medium text-teal-700">{ai.redistributionOffset}</p>
            <p className="mt-1 text-2xl font-bold text-teal-700">
              {loading ? (
                '—'
              ) : (
                <AnimatedCounter value={insights?.total_redistribution_offset_units ?? 0} />
              )}
            </p>
            <p className="text-[11px] text-teal-600/80">
              {redSummary?.safe_recommendations_count ?? 0} {dict.redistribution.matchesTitle}
            </p>
          </div>

          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-4">
            <p className="text-[11px] font-medium text-slate-500">{ai.recurringShortages}</p>
            <p className="mt-1 text-2xl font-bold text-navy-900">
              {loading ? (
                '—'
              ) : (
                <AnimatedCounter value={insights?.recurring_shortage_medicines.length ?? 0} />
              )}
            </p>
            <p className="text-[11px] text-slate-400">{dict.aiInsights.badgeEvidence}</p>
          </div>
        </div>
      </section>

      {error ? (
        <section className="rounded-2xl border border-surface-subtle bg-white p-8 text-center shadow-card">
          <Database className="mx-auto h-8 w-8 text-amber-500" />
          <p className="mt-2 text-sm font-semibold text-navy-900">{dict.common.noMatches}</p>
          <p className="mt-1 text-xs text-slate-500">{error}</p>
          <button
            type="button"
            onClick={() => void loadInsights()}
            className="mt-4 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white"
          >
            {dict.common.retry}
          </button>
        </section>
      ) : (
        <InsightsPanel data={insights} loading={loading} />
      )}
    </div>
  );
}
