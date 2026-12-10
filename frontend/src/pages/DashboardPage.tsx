import { useState } from 'react';
import { Info, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import { SystemStatusCard } from '@/components/SystemStatusCard';
import { CriticalAlertsPanel } from '@/components/dashboard/CriticalAlertsPanel';
import { DashboardSkeleton } from '@/components/dashboard/DashboardSkeleton';
import { FacilityOverviewCard } from '@/components/dashboard/FacilityOverviewCard';
import { InventoryCategoryChart } from '@/components/dashboard/InventoryCategoryChart';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { RecentActivityTimeline } from '@/components/dashboard/RecentActivityTimeline';
import { StockoutRiskChart } from '@/components/dashboard/StockoutRiskChart';
import { DEMO_KPI_CARDS, INITIAL_DEMO_ALERTS } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';
import type { AppOutletContext } from '@/layouts/AppLayout';

export function DashboardPage() {
  const { health, loading, error, refresh, alerts, dismissAlert, resetDemoAlerts } =
    useOutletContext<AppOutletContext>();
  const { dict } = useLanguage();
  const [simulatingLoad, setSimulatingLoad] = useState(false);

  const isBackendHealthy = !error && health?.status === 'healthy';

  const handleRefreshDashboard = () => {
    setSimulatingLoad(true);
    refresh();
    window.setTimeout(() => {
      setSimulatingLoad(false);
    }, 350);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* A. Welcome Header */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={dict.common.simulatedDemoData} variant="info" dot />
              <StatusBadge
                label={
                  loading
                    ? dict.common.checkingApi
                    : isBackendHealthy
                      ? dict.dashboard.backendConnected
                      : dict.dashboard.backendOffline
                }
                variant={loading ? 'neutral' : isBackendHealthy ? 'success' : 'warning'}
                dot
              />
            </div>

            <h2 className="text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {dict.dashboard.welcomeTitle}
            </h2>
            <p className="text-sm text-slate-600">{dict.dashboard.welcomeSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {alerts.length < INITIAL_DEMO_ALERTS.length && (
              <button
                type="button"
                onClick={resetDemoAlerts}
                className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 transition-colors hover:bg-surface-base"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {dict.dashboard.resetDemoAlerts}
              </button>
            )}

            <button
              type="button"
              onClick={handleRefreshDashboard}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 transition-colors hover:bg-surface-base"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${simulatingLoad ? 'animate-spin' : ''}`} />
              {dict.dashboard.refreshView}
            </button>

            <Link
              to="/ai-insights"
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              {dict.dashboard.exploreAiInsights}
            </Link>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-3.5 py-2.5 text-xs text-navy-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />
          <p>
            <span className="font-semibold">{dict.dashboard.demoNoticeTitle}</span>{' '}
            {dict.dashboard.demoNoticeBody}
          </p>
        </div>
      </section>

      {simulatingLoad ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* B. KPI Cards */}
          <section aria-label="Key Supply Chain Indicators">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {DEMO_KPI_CARDS.map((card) => (
                <KpiCard key={card.id} item={card} />
              ))}
            </div>
          </section>

          {/* C & D. Charts Row */}
          <div className="grid gap-6 lg:grid-cols-2">
            <StockoutRiskChart />
            <InventoryCategoryChart />
          </div>

          {/* E & F. Alerts + Recent Activity */}
          <div className="grid gap-6 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <CriticalAlertsPanel alerts={alerts} onDismissAlert={dismissAlert} />
            </div>
            <div className="xl:col-span-5">
              <RecentActivityTimeline />
            </div>
          </div>

          {/* G. Facility Overview */}
          <FacilityOverviewCard />

          {/* Preserved Live FastAPI & SQLite Telemetry */}
          <SystemStatusCard health={health} loading={loading} error={error} />
        </>
      )}
    </div>
  );
}
