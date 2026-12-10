import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Database, Info, Play, RefreshCw } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatedCounter } from '@/components/AnimatedCounter';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { KNOWN_LIMITATIONS_COPY, localizeStatus } from '@/i18n/enumLabels';
import { analyticsApi, medicinesApi, simulatorApi } from '@/services/api';
import type {
  AnalyticsOverviewResponse,
  CrisisSimulationResponse,
  Medicine,
} from '@/types/supplyChain';
import { cn } from '@/utils/navigation';

const RISK_COLORS: Record<string, string> = {
  Critical: '#E11D48',
  High: '#F59E0B',
  Medium: '#06B6D4',
  Low: '#0D9488',
};

export function ReportsPage() {
  const { language, dict } = useLanguage();
  const rp = dict.reports;
  const limitations = KNOWN_LIMITATIONS_COPY[language];
  const [analytics, setAnalytics] = useState<AnalyticsOverviewResponse | null>(null);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [simImpact, setSimImpact] = useState<CrisisSimulationResponse | null>(null);
  const [simMedicineId, setSimMedicineId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [simLoading, setSimLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overview, medList] = await Promise.all([
        analyticsApi.getOverview(),
        medicinesApi.list(),
      ]);
      setAnalytics(overview);
      setMedicines(medList);

      const defaultMedId = medList[0]?.medicine_id;
      if (defaultMedId) {
        setSimMedicineId(String(defaultMedId));
        const simRes = await simulatorApi.runSimulation({
          scenario_id: 'disease_outbreak',
          medicine_id: defaultMedId,
          demand_increase_pct: 120,
          crisis_duration_days: 14,
          supply_disruption: 'none',
        });
        setSimImpact(simRes);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load analytics from SQLite.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleRunImpactPreview = async (medIdStr: string) => {
    setSimMedicineId(medIdStr);
    if (!medIdStr) return;
    setSimLoading(true);
    try {
      const simRes = await simulatorApi.runSimulation({
        scenario_id: 'disease_outbreak',
        medicine_id: Number(medIdStr),
        demand_increase_pct: 120,
        crisis_duration_days: 14,
        supply_disruption: 'none',
      });
      setSimImpact(simRes);
    } finally {
      setSimLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={rp.badgeLive} variant="success" dot />
              <StatusBadge label={rp.badgeSim} variant="info" />
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {rp.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{rp.subtitle}</p>
          </div>

          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 hover:bg-surface-base"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {rp.refreshAnalytics}
          </button>
        </div>

        {analytics && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-surface-subtle bg-surface-tint px-4 py-2.5 text-xs text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
            <span>{analytics.data_source_note}</span>
          </div>
        )}
      </section>

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-2 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-80 rounded-2xl bg-white p-6 shadow-card" />
          ))}
        </div>
      ) : error || !analytics ? (
        <section className="rounded-2xl border border-surface-subtle bg-white p-8 text-center shadow-card">
          <Database className="mx-auto h-8 w-8 text-amber-500" />
          <p className="mt-2 text-sm font-semibold text-navy-900">{dict.common.noMatches}</p>
          <p className="mt-1 text-xs text-slate-500">{error}</p>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="mt-4 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white"
          >
            {dict.common.retry}
          </button>
        </section>
      ) : (
        <>
          {/* Redistribution & Procurement Operational Summary Strip */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card">
              <p className="text-xs font-medium text-slate-500">{rp.completedRedistUnits}</p>
              <p className="mt-1.5 text-2xl font-bold text-teal-700">
                <AnimatedCounter
                  value={analytics.redistribution_status_counts.total_completed_units ?? 0}
                />
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {analytics.redistribution_status_counts.completed ?? 0} {localizeStatus(language, 'completed')} ·{' '}
                {analytics.redistribution_status_counts.proposed ?? 0} {localizeStatus(language, 'proposed')}
              </p>
            </div>

            <div className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card">
              <p className="text-xs font-medium text-slate-500">{rp.activePoCount}</p>
              <p className="mt-1.5 text-2xl font-bold text-navy-900">
                <AnimatedCounter
                  value={
                    (analytics.procurement_status_counts.draft_pending ?? 0) +
                    (analytics.procurement_status_counts.ordered ?? 0) +
                    (analytics.procurement_status_counts.partially_received ?? 0)
                  }
                />
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {analytics.procurement_status_counts.received ?? 0} {localizeStatus(language, 'received')} ·{' '}
                {analytics.procurement_status_counts.recommended_units ?? 0} {dict.common.units}
              </p>
            </div>

            <div className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card">
              <p className="text-xs font-medium text-slate-500">{rp.redistOffsetUnits}</p>
              <p className="mt-1.5 text-2xl font-bold text-cyan-700">
                <AnimatedCounter
                  value={analytics.procurement_status_counts.redistribution_offset ?? 0}
                />
              </p>
              <p className="mt-1 text-[11px] text-slate-400">{dict.common.units}</p>
            </div>

            <div className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card">
              <p className="text-xs font-medium text-slate-500">{rp.historicalConsUnits}</p>
              <p className="mt-1.5 text-2xl font-bold text-navy-900">
                <AnimatedCounter
                  value={analytics.consumption_trends.reduce(
                    (sum, pt) => sum + pt.total_consumed,
                    0,
                  )}
                />
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {analytics.consumption_trends.length} SQLite
              </p>
            </div>
          </div>

          {/* Row 1: Category Inventory Health & Stockout Risk Distribution */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-navy-900">{rp.catHealthTitle}</h3>
                  <p className="text-xs text-slate-500">{rp.badgeLive}</p>
                </div>
                <StatusBadge label={dict.common.sqliteLive} variant="success" />
              </div>

              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.inventory_health_by_category}
                    margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="category"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                      interval={0}
                      angle={-12}
                      textAnchor="end"
                      height={46}
                    />
                    <YAxis tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0A192F',
                        borderColor: '#1B365D',
                        borderRadius: '12px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Legend verticalAlign="top" height={30} wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="available_units"
                      name={dict.common.available}
                      fill="#0D9488"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="minimum_required_units"
                      name={dict.common.minLevel}
                      fill="#CBD5E1"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-navy-900">{rp.riskDistTitle}</h3>
                  <p className="text-xs text-slate-500">{rp.badgeLive}</p>
                </div>
                <StatusBadge label={dict.common.sqliteLive} variant="success" />
              </div>

              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.stockout_risk_distribution}
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="risk_level"
                      tick={{ fill: '#64748B', fontSize: 12 }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0A192F',
                        borderColor: '#1B365D',
                        borderRadius: '12px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" name="Inventory SKUs" radius={[6, 6, 0, 0]} maxBarSize={50}>
                      {analytics.stockout_risk_distribution.map((entry) => (
                        <Cell
                          key={entry.risk_level}
                          fill={RISK_COLORS[entry.risk_level] ?? '#0D9488'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Row 2: Expiry Trends & Consumption Trends */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-navy-900">
                    {rp.expiryExposureTitle}
                  </h3>
                  <p className="text-xs text-slate-500">{rp.badgeLive}</p>
                </div>
                <StatusBadge label={dict.common.sqliteLive} variant="success" />
              </div>

              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.expiry_distribution}
                    margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="bucket"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0A192F',
                        borderColor: '#1B365D',
                        borderRadius: '12px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="total_units"
                      name="Units in Window"
                      fill="#06B6D4"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={42}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-navy-900">{rp.consVelocityTitle}</h3>
                  <p className="text-xs text-slate-500">{rp.badgeLive}</p>
                </div>
                <StatusBadge label={dict.common.sqliteLive} variant="success" />
              </div>

              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={analytics.consumption_trends}
                    margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0A192F',
                        borderColor: '#1B365D',
                        borderRadius: '12px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total_consumed"
                      name="Units Consumed"
                      stroke="#0D9488"
                      fill="#0D9488"
                      fillOpacity={0.18}
                      strokeWidth={2.5}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Crisis Simulation Impact Chart (Explicitly Labelled Simulated) */}
          <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-cyan-600" />
                  <h3 className="text-base font-semibold text-navy-900">{rp.crisisImpactTitle}</h3>
                  <StatusBadge label={dict.common.simulated} variant="warning" dot />
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{dict.simulator.chartSubtitle}</p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={simMedicineId}
                  onChange={(e) => void handleRunImpactPreview(e.target.value)}
                  aria-label="Select medicine for crisis impact preview"
                  className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-1.5 text-xs text-navy-900"
                >
                  {medicines.map((med) => (
                    <option key={med.medicine_id} value={String(med.medicine_id)}>
                      {med.medicine_name}
                    </option>
                  ))}
                </select>
                {simLoading && <RefreshCw className="h-4 w-4 animate-spin text-teal-600" />}
                {!simLoading && <Play className="h-3.5 w-3.5 text-teal-600" />}
              </div>
            </div>

            {simImpact && (
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={simImpact.projection_timeline}
                    margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#64748B', fontSize: 12 }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0A192F',
                        borderColor: '#1B365D',
                        borderRadius: '12px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Legend verticalAlign="top" height={30} wrapperStyle={{ fontSize: '12px' }} />
                    <Area
                      type="monotone"
                      dataKey="stock_without_intervention"
                      name="Simulated Unmitigated Stock"
                      stroke="#E11D48"
                      fill="#E11D48"
                      fillOpacity={0.1}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="stock_with_full_response"
                      name="Simulated Post-Response Stock"
                      stroke="#0D9488"
                      fill="#0D9488"
                      fillOpacity={0.18}
                      strokeWidth={2.5}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Facility-Wise Comparison Table */}
          <section className="overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-card">
            <div className="flex items-center justify-between border-b border-surface-subtle px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-navy-900">
                  {rp.facilityComparisonTitle}
                </h3>
                <p className="text-xs text-slate-500">{rp.badgeLive}</p>
              </div>
              <StatusBadge label={`${analytics.facility_comparisons.length}`} variant="neutral" />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-surface-subtle bg-surface-tint text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">{dict.common.facility}</th>
                    <th className="px-4 py-3">{dict.dashboard.facilityOverview.colType}</th>
                    <th className="px-4 py-3">{dict.dashboard.facilityOverview.colSkus}</th>
                    <th className="px-4 py-3">{dict.common.available}</th>
                    <th className="px-4 py-3">
                      {localizeStatus(language, 'Critical')} / {localizeStatus(language, 'Low')} /{' '}
                      {localizeStatus(language, 'Adequate')}
                    </th>
                    <th className="px-4 py-3 text-right">{rp.healthScore}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-subtle">
                  {analytics.facility_comparisons.map((fac) => (
                    <tr key={fac.facility_id} className="hover:bg-surface-tint">
                      <td className="px-4 py-3 font-semibold text-navy-900">
                        {fac.facility_name}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{fac.facility_type}</td>
                      <td className="px-4 py-3 font-medium text-navy-900">{fac.tracked_skus}</td>
                      <td className="px-4 py-3 font-semibold text-navy-900">
                        {fac.total_available.toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-rose-600">{fac.critical_count}</span> /{' '}
                        <span className="text-amber-600">{fac.low_count}</span> /{' '}
                        <span className="text-teal-600">{fac.adequate_count}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-base">
                            <div
                              className={cn(
                                'h-full rounded-full',
                                fac.health_pct >= 85
                                  ? 'bg-teal-500'
                                  : fac.health_pct >= 70
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500',
                              )}
                              style={{ width: `${fac.health_pct}%` }}
                            />
                          </div>
                          <span className="font-bold text-navy-900">{fac.health_pct}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Transparent Known Limitations Notice */}
          <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-navy-900">{limitations.title}</h3>
                <p className="text-xs text-slate-500">{limitations.subtitle}</p>
                <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-600">
                  {limitations.items.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
