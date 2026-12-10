import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Info,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatedCounter } from '@/components/AnimatedCounter';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { facilitiesApi, medicinesApi, simulatorApi } from '@/services/api';
import type {
  CrisisScenarioPreset,
  CrisisSimulationResponse,
  Facility,
  Medicine,
  SimulatorHealthResponse,
  SupplyDisruptionType,
} from '@/types/supplyChain';
import { cn } from '@/utils/navigation';
import { formatDateShort } from '@/utils/stockStatus';

const PRESET_BADGE_VARIANT: Record<
  CrisisScenarioPreset['severity_tag'],
  'danger' | 'warning' | 'info'
> = {
  Critical: 'danger',
  High: 'warning',
  Moderate: 'info',
};

export function CrisisSimulatorPage() {
  const { language, dict, t } = useLanguage();
  const sim = dict.simulator;
  const [scenarios, setScenarios] = useState<CrisisScenarioPreset[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [simHealth, setSimHealth] = useState<SimulatorHealthResponse | null>(null);

  const [initLoading, setInitLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  // Configuration controls
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('disease_outbreak');
  const [facilityId, setFacilityId] = useState<string>('all');
  const [medicineId, setMedicineId] = useState<string>('');
  const [demandIncreasePct, setDemandIncreasePct] = useState<number>(120);
  const [durationDays, setDurationDays] = useState<number>(14);
  const [supplyDisruption, setSupplyDisruption] = useState<SupplyDisruptionType>('none');

  // Simulation run state
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<CrisisSimulationResponse | null>(null);
  const activeRunController = useRef<AbortController | null>(null);

  const loadSetup = useCallback(async () => {
    setInitLoading(true);
    setInitError(null);
    try {
      const [presetList, facList, medList, healthRes] = await Promise.all([
        simulatorApi.getScenarios(),
        facilitiesApi.list(),
        medicinesApi.list(),
        simulatorApi.getHealth(),
      ]);
      setScenarios(presetList);
      setFacilities(facList);
      setMedicines(medList);
      setSimHealth(healthRes);

      if (medList.length > 0 && !medicineId) {
        setMedicineId(String(medList[0].medicine_id));
      }
      if (presetList.length > 0) {
        const first = presetList[0];
        setSelectedScenarioId(first.scenario_id);
        setDemandIncreasePct(first.default_demand_increase_pct);
        setDurationDays(first.default_duration_days);
        setSupplyDisruption(first.default_supply_disruption);
      }
    } catch (err) {
      setInitError(
        err instanceof Error ? err.message : 'Unable to initialize Crisis Simulator.',
      );
    } finally {
      setInitLoading(false);
    }
  }, [medicineId]);

  useEffect(() => {
    void loadSetup();
    return () => activeRunController.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyPreset = (preset: CrisisScenarioPreset) => {
    setSelectedScenarioId(preset.scenario_id);
    setDemandIncreasePct(preset.default_demand_increase_pct);
    setDurationDays(preset.default_duration_days);
    setSupplyDisruption(preset.default_supply_disruption);
    setRunError(null);
  };

  const handleRunSimulation = async () => {
    if (!medicineId) {
      setRunError('Please select a target medicine to simulate.');
      return;
    }

    // Abort any in-flight stale simulation request
    activeRunController.current?.abort();
    const controller = new AbortController();
    activeRunController.current = controller;

    setRunning(true);
    setRunError(null);
    try {
      const response = await simulatorApi.runSimulation(
        {
          scenario_id: selectedScenarioId,
          facility_id: facilityId !== 'all' ? Number(facilityId) : undefined,
          medicine_id: Number(medicineId),
          demand_increase_pct: demandIncreasePct,
          crisis_duration_days: durationDays,
          supply_disruption: supplyDisruption,
        },
        controller.signal,
      );
      setResult(response);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setRunError(err instanceof Error ? err.message : 'Failed to run simulation.');
    } finally {
      if (activeRunController.current === controller) {
        setRunning(false);
      }
    }
  };

  const handleResetSimulation = () => {
    activeRunController.current?.abort();
    setRunning(false);
    setRunError(null);
    setResult(null);
    setFacilityId('all');
    if (medicines.length > 0) {
      setMedicineId(String(medicines[0].medicine_id));
    }
    if (scenarios.length > 0) {
      applyPreset(scenarios[0]);
    } else {
      setSelectedScenarioId('custom');
      setDemandIncreasePct(100);
      setDurationDays(14);
      setSupplyDisruption('none');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Isolation Guarantee */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={sim.badgeSandbox} variant="info" dot />
              <StatusBadge
                label={
                  simHealth?.status === 'operational'
                    ? sim.badgeReady
                    : dict.common.checkingApi
                }
                variant={simHealth?.status === 'operational' ? 'success' : 'neutral'}
                dot
              />
              <StatusBadge label={sim.badgeZeroMutation} variant="success" />
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {sim.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{sim.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleResetSimulation}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-semibold text-navy-800 transition-colors hover:bg-surface-base"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {sim.resetSimulation}
            </button>
            <button
              type="button"
              disabled={running || initLoading || !medicineId}
              onClick={() => void handleRunSimulation()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
            >
              {running ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-cyan-300" />
              ) : (
                <Play className="h-3.5 w-3.5 text-cyan-300" />
              )}
              {running ? sim.simulating : sim.runSimulation}
            </button>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-4 py-2.5 text-xs text-navy-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />
          <span>
            <strong>{sim.isolationTitle}</strong> {sim.isolationBody}
          </span>
        </div>
      </section>

      {initLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-white p-5 shadow-card" />
          ))}
        </div>
      ) : initError ? (
        <section className="rounded-2xl border border-surface-subtle bg-white p-8 text-center shadow-card">
          <Database className="mx-auto h-8 w-8 text-amber-500" />
          <p className="mt-2 text-sm font-semibold text-navy-900">{dict.common.noMatches}</p>
          <p className="mt-1 text-xs text-slate-500">{initError}</p>
          <button
            type="button"
            onClick={() => void loadSetup()}
            className="mt-4 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white"
          >
            {dict.common.retry}
          </button>
        </section>
      ) : (
        <>
          {/* Scenario Selection Cards */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-navy-900">{sim.step1Title}</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {scenarios.map((preset) => {
                const isSelected = selectedScenarioId === preset.scenario_id;
                return (
                  <button
                    key={preset.scenario_id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={cn(
                      'flex flex-col justify-between rounded-2xl border bg-white p-4 text-left shadow-card transition-all hover:-translate-y-0.5 hover:border-cyan-500/40',
                      isSelected
                        ? 'border-cyan-500 ring-2 ring-cyan-500/30'
                        : 'border-surface-subtle',
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge
                          label={preset.severity_tag}
                          variant={PRESET_BADGE_VARIANT[preset.severity_tag]}
                          dot
                        />
                        <span className="text-[11px] font-medium text-slate-400">
                          {preset.default_duration_days}d
                        </span>
                      </div>
                      <h4 className="mt-2.5 text-sm font-bold text-navy-900">{preset.title}</h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">
                        {preset.description}
                      </p>
                    </div>
                    <p className="mt-3 border-t border-surface-subtle pt-2 text-[11px] font-medium text-teal-700">
                      +{preset.default_demand_increase_pct}% demand ·{' '}
                      {preset.default_supply_disruption === 'none'
                        ? 'Normal supply'
                        : preset.default_supply_disruption.replace('_', ' ')}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Interactive Configuration Panel */}
          <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
            <h3 className="text-sm font-semibold text-navy-900">{sim.step2Title}</h3>

            {runError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
                {runError}
              </div>
            )}

            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="sim-facility" className="block text-xs font-semibold text-navy-800">
                  {sim.targetFacilityScope}
                </label>
                <select
                  id="sim-facility"
                  value={facilityId}
                  onChange={(e) => setFacilityId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
                >
                  <option value="all">{sim.networkWide}</option>
                  {facilities.map((fac) => (
                    <option key={fac.facility_id} value={String(fac.facility_id)}>
                      {fac.facility_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sim-medicine" className="block text-xs font-semibold text-navy-800">
                  {sim.medicineSku}
                </label>
                <select
                  id="sim-medicine"
                  value={medicineId}
                  onChange={(e) => setMedicineId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
                >
                  {medicines.map((med) => (
                    <option key={med.medicine_id} value={String(med.medicine_id)}>
                      {med.medicine_name} ({med.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sim-demand" className="block text-xs font-semibold text-navy-800">
                  {sim.demandSurge} <span className="text-teal-700">+{demandIncreasePct}%</span>
                </label>
                <input
                  id="sim-demand"
                  type="range"
                  min={0}
                  max={300}
                  step={10}
                  value={demandIncreasePct}
                  onChange={(e) => {
                    setSelectedScenarioId('custom');
                    setDemandIncreasePct(Number(e.target.value));
                  }}
                  className="mt-2.5 w-full accent-teal-500"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>0%</span>
                  <span>+150%</span>
                  <span>+300%</span>
                </div>
              </div>

              <div>
                <label htmlFor="sim-duration" className="block text-xs font-semibold text-navy-800">
                  {sim.durationDays}
                </label>
                <input
                  id="sim-duration"
                  type="number"
                  min={1}
                  max={90}
                  value={durationDays}
                  onChange={(e) => {
                    setSelectedScenarioId('custom');
                    setDurationDays(Math.max(1, Math.min(90, Number(e.target.value) || 1)));
                  }}
                  className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sim-disruption" className="block text-xs font-semibold text-navy-800">
                  {sim.supplyDisruption}
                </label>
                <select
                  id="sim-disruption"
                  value={supplyDisruption}
                  onChange={(e) => {
                    setSelectedScenarioId('custom');
                    setSupplyDisruption(e.target.value as SupplyDisruptionType);
                  }}
                  className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
                >
                  <option value="none">{sim.disruptionNone}</option>
                  <option value="supplier_delay">{sim.disruptionDelay}</option>
                  <option value="supplier_halt">{sim.disruptionHalt}</option>
                </select>
              </div>
            </div>
          </section>

          {/* Simulation Output Section */}
          {running ? (
            <div className="space-y-4 animate-pulse">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-28 rounded-2xl bg-white p-5 shadow-card" />
                ))}
              </div>
              <div className="h-72 rounded-2xl bg-white p-6 shadow-card" />
            </div>
          ) : !result ? (
            <section className="rounded-2xl border border-dashed border-surface-subtle bg-white p-10 text-center shadow-card">
              <Activity className="mx-auto h-9 w-9 text-teal-500" />
              <h3 className="mt-3 text-base font-semibold text-navy-900">{sim.readyTitle}</h3>
              <p className="mx-auto mt-1 max-w-xl text-xs text-slate-500">{sim.readyBody}</p>
              <button
                type="button"
                onClick={() => void handleRunSimulation()}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-navy-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Play className="h-3.5 w-3.5 text-cyan-300" />
                {sim.runNow}
              </button>
            </section>
          ) : (
            <div className="space-y-6 page-enter">
              {/* Simulated Outcome Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/70 px-5 py-3.5 text-xs text-amber-950">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <span className="font-bold">
                      [{result.simulation_id}] {result.scenario_title} — {result.medicine_name} (
                      {result.target_scope})
                    </span>
                    <p className="mt-0.5 text-amber-900">{result.simulation_disclaimer}</p>
                  </div>
                </div>
                <StatusBadge label={sim.simulatedOutcome} variant="warning" dot />
              </div>

              {result.warnings.length > 0 && (
                <ul className="space-y-2">
                  {result.warnings.map((w, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 rounded-xl border border-amber-200 bg-white px-4 py-2.5 text-xs text-amber-900 shadow-card"
                    >
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}

              {/* Before & After Impact KPI Cards */}
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card">
                  <p className="text-xs font-medium text-slate-500">{sim.initialStock}</p>
                  <p className="mt-1.5 text-2xl font-bold text-navy-900">
                    <AnimatedCounter value={result.impact.initial_total_stock} />
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {result.impact.projected_total_demand.toLocaleString()} {result.unit}
                  </p>
                </div>

                <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-5 shadow-card">
                  <p className="text-xs font-medium text-rose-700">{sim.shortageNoResponse}</p>
                  <p className="mt-1.5 text-2xl font-bold text-rose-700">
                    <AnimatedCounter value={result.impact.projected_shortage_without_intervention} />
                  </p>
                  <p className="mt-1 text-[11px] text-rose-600/80">
                    {result.impact.earliest_stockout_date
                      ? formatDateShort(result.impact.earliest_stockout_date)
                      : localizeStatus(language, 'Adequate')}
                  </p>
                </div>

                <div className="rounded-2xl border border-teal-500/25 bg-teal-500/5 p-5 shadow-card">
                  <p className="text-xs font-medium text-teal-700">{sim.simulatedRedistribution}</p>
                  <p className="mt-1.5 text-2xl font-bold text-teal-700">
                    <AnimatedCounter value={result.impact.recommended_redistribution_units} />
                  </p>
                  <p className="mt-1 text-[11px] text-teal-600/80">
                    {result.impact.redistribution_coverage_pct}%
                  </p>
                </div>

                <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 shadow-card">
                  <p className="text-xs font-medium text-amber-800">{sim.procurementFallback}</p>
                  <p className="mt-1.5 text-2xl font-bold text-amber-800">
                    <AnimatedCounter value={result.impact.additional_procurement_required} />
                  </p>
                  <p className="mt-1 text-[11px] text-amber-700/80">{dict.common.units}</p>
                </div>

                <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-5 shadow-card">
                  <p className="text-xs font-medium text-cyan-800">{sim.riskReduction}</p>
                  <p className="mt-1.5 text-2xl font-bold text-cyan-700">
                    <AnimatedCounter value={Math.round(result.impact.estimated_risk_reduction_pct)} suffix="%" />
                  </p>
                  <p className="mt-1 text-[11px] text-cyan-700/80">
                    {result.impact.facilities_protected_count} / {result.impact.facilities_affected_count}
                  </p>
                </div>
              </section>

              {/* Stock Projection Chart + Response Workflow Timeline */}
              <div className="grid gap-6 xl:grid-cols-12">
                <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6 xl:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-navy-900">
                        {t('simulator.chartTitle', { days: result.crisis_duration_days })}
                      </h3>
                      <p className="text-xs text-slate-500">{sim.chartSubtitle}</p>
                    </div>
                    <StatusBadge label={dict.common.simulated} variant="info" />
                  </div>

                  <div className="mt-5 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={result.projection_timeline}
                        margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fill: '#64748B', fontSize: 12 }}
                          axisLine={{ stroke: '#E2E8F0' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#64748B', fontSize: 12 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0A192F',
                            borderColor: '#1B365D',
                            borderRadius: '12px',
                            color: '#F8FAFC',
                            fontSize: '12px',
                          }}
                          labelStyle={{ color: '#22D3EE', fontWeight: 600 }}
                        />
                        <Legend
                          verticalAlign="top"
                          height={34}
                          iconType="circle"
                          wrapperStyle={{ fontSize: '12px' }}
                        />
                        <Area
                          type="monotone"
                          dataKey="stock_without_intervention"
                          name="Without Intervention"
                          stroke="#E11D48"
                          fill="#E11D48"
                          fillOpacity={0.12}
                          strokeWidth={2}
                        />
                        <Area
                          type="monotone"
                          dataKey="stock_with_redistribution"
                          name="With Redistribution"
                          stroke="#06B6D4"
                          fill="#06B6D4"
                          fillOpacity={0.14}
                          strokeWidth={2}
                        />
                        <Area
                          type="monotone"
                          dataKey="stock_with_full_response"
                          name="Full Response (+Procurement)"
                          stroke="#0D9488"
                          fill="#0D9488"
                          fillOpacity={0.18}
                          strokeWidth={2.5}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                {/* Recommended Response Timeline */}
                <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6 xl:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-navy-900">{sim.workflowTitle}</h3>
                    <StatusBadge label="6-Stage" variant="neutral" />
                  </div>

                  <ol className="relative mt-4 space-y-4 border-l border-surface-subtle pl-5">
                    {result.workflow_steps.map((step) => (
                      <li key={step.step_number} className="relative">
                        <span
                          className={cn(
                            'absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white',
                            step.status === 'completed'
                              ? 'bg-teal-500 ring-2 ring-teal-500/20'
                              : step.status === 'alert'
                                ? 'bg-rose-500 ring-2 ring-rose-500/20'
                                : 'bg-amber-500 ring-2 ring-amber-500/20',
                          )}
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                            {step.step_number}. {step.stage}
                          </span>
                          <StatusBadge
                            label={
                              step.status === 'completed'
                                ? 'Covered'
                                : step.status === 'alert'
                                  ? 'Risk Flag'
                                  : 'Fallback'
                            }
                            variant={
                              step.status === 'completed'
                                ? 'success'
                                : step.status === 'alert'
                                  ? 'danger'
                                  : 'warning'
                            }
                          />
                        </div>
                        <p className="mt-0.5 text-xs font-semibold text-navy-900">{step.title}</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                          {step.detail}
                        </p>
                      </li>
                    ))}
                  </ol>
                </section>
              </div>

              {/* Donor-Receiver Matching Visualization */}
              <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Repeat className="h-4 w-4 text-teal-600" />
                    <h3 className="text-base font-semibold text-navy-900">
                      {t('simulator.donorMatchesTitle', { count: result.donor_matches.length })}
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500">{dict.redistribution.matchesSubtitle}</span>
                </div>

                {result.donor_matches.length === 0 ? (
                  <div className="mt-4 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900">
                    <ShoppingCart className="h-5 w-5 shrink-0 text-amber-600" />
                    <span>
                      No safe donor facility available above minimum stock requirements with
                      non-expired stock. Full shortage ({result.impact.additional_procurement_required}{' '}
                      {result.unit}s) requires external procurement fallback.
                    </span>
                  </div>
                ) : (
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    {result.donor_matches.map((match, idx) => (
                      <div
                        key={`${match.donor_facility_id}-${match.receiver_facility_id}-${idx}`}
                        className="rounded-xl border border-surface-subtle bg-surface-tint p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                            <span className="text-teal-700">{match.donor_facility_name}</span>
                            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                            <span className="text-rose-700">{match.receiver_facility_name}</span>
                          </span>
                          <StatusBadge
                            label={`${match.allocated_transfer_quantity} ${result.unit}s`}
                            variant="success"
                          />
                        </div>
                        <p className="mt-2 text-slate-600">{match.explanation}</p>
                        <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-teal-700">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Donor stock after transfer: {match.donor_stock_after_transfer} (min{' '}
                          {match.donor_minimum_stock})
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Affected Facilities Table */}
              <section className="overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-card">
                <div className="border-b border-surface-subtle px-5 py-4">
                  <h3 className="text-base font-semibold text-navy-900">
                    {sim.facilityImpactTitle}
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-xs">
                    <thead className="border-b border-surface-subtle bg-surface-tint text-[11px] font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">{dict.common.facility}</th>
                        <th className="px-4 py-3">{dict.common.available} / {dict.common.minLevel}</th>
                        <th className="px-4 py-3">{sim.demandSurge}</th>
                        <th className="px-4 py-3">{dict.predictions.colDaysLeft}</th>
                        <th className="px-4 py-3">{sim.shortageNoResponse}</th>
                        <th className="px-4 py-3">{sim.simulatedRedistribution}</th>
                        <th className="px-4 py-3">{sim.procurementFallback}</th>
                        <th className="px-4 py-3 text-right">{dict.common.status}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-subtle">
                      {result.affected_facilities.map((row) => (
                        <tr key={row.facility_id} className="hover:bg-surface-tint">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-navy-900">{row.facility_name}</p>
                            <p className="text-[11px] text-slate-400">
                              {row.facility_type} · {row.baseline_source.replace(/_/g, ' ')}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-medium text-navy-900">
                            {row.initial_stock} / {row.minimum_stock_level}
                          </td>
                          <td className="px-4 py-3">
                            {row.projected_total_demand} ({row.projected_daily_demand}/d)
                          </td>
                          <td className="px-4 py-3">
                            {row.days_until_stockout_without_intervention !== null
                              ? `${row.days_until_stockout_without_intervention}d`
                              : 'N/A'}
                          </td>
                          <td className="px-4 py-3 font-semibold text-rose-700">
                            {row.projected_shortage_without_intervention}
                          </td>
                          <td className="px-4 py-3 font-semibold text-teal-700">
                            +{row.recommended_redistribution_in}
                          </td>
                          <td className="px-4 py-3 font-semibold text-amber-800">
                            {row.additional_procurement_needed}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {row.protected_by_redistribution ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {sim.protected}
                              </span>
                            ) : (
                              <StatusBadge label={sim.needsProcurement} variant="warning" />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
