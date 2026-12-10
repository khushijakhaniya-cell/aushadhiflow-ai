import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  Clock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import { AnimatedCounter } from '@/components/AnimatedCounter';
import { StatusBadge } from '@/components/StatusBadge';
import { INITIAL_DEMO_ALERTS } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';
import type { AppOutletContext } from '@/layouts/AppLayout';
import { expiryApi, predictionsApi } from '@/services/api';
import type { ExpiryBatchItem, StockoutPredictionItem } from '@/types/supplyChain';
import { cn } from '@/utils/navigation';

type NotificationTab = 'all' | 'stockout' | 'expiry' | 'demo';

interface UnifiedNotification {
  id: string;
  source: 'live-stockout' | 'live-expiry' | 'demo';
  severity: 'critical' | 'warning';
  title: string;
  description: string;
  facility: string;
  badgeLabel: string;
  route: string;
  actionLabel: string;
  isSimulated: boolean;
  demoAlertId?: string;
}

export function NotificationsPage() {
  const { alerts, dismissAlert, resetDemoAlerts } = useOutletContext<AppOutletContext>();
  const { dict } = useLanguage();
  const n = dict.notifications;

  const [tab, setTab] = useState<NotificationTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [stockouts, setStockouts] = useState<StockoutPredictionItem[]>([]);
  const [batches, setBatches] = useState<ExpiryBatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLiveAlerts = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [predRes, expRes] = await Promise.all([
        predictionsApi.getStockout({ lookback_days: 30 }, signal),
        expiryApi.getBatches({}, signal),
      ]);
      if (signal?.aborted) return;
      setStockouts(
        predRes.predictions.filter(
          (item) => item.risk_level === 'Critical' || item.risk_level === 'High',
        ),
      );
      setBatches(
        expRes.batches.filter(
          (batch) => batch.expiry_status === 'Expired' || batch.expiry_status === 'Critical',
        ),
      );
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Failed to load operational alerts');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadLiveAlerts(controller.signal);
    return () => controller.abort();
  }, [loadLiveAlerts]);

  const unifiedList = useMemo<UnifiedNotification[]>(() => {
    const stockoutNotifs: UnifiedNotification[] = stockouts.map((item) => ({
      id: `live-so-${item.inventory_id}`,
      source: 'live-stockout',
      severity: item.risk_level === 'Critical' ? 'critical' : 'warning',
      title: `${item.medicine_name} — ${item.risk_level === 'Critical' ? dict.predictions.criticalRisk : dict.predictions.highRisk}`,
      description: item.why_at_risk,
      facility: item.facility_name,
      badgeLabel: n.liveBadge,
      route: '/stockout-prediction',
      actionLabel: dict.common.inspect,
      isSimulated: item.is_simulated_data,
    }));

    const expiryNotifs: UnifiedNotification[] = batches.map((batch) => ({
      id: `live-exp-${batch.batch_id}`,
      source: 'live-expiry',
      severity: batch.is_expired ? 'critical' : 'warning',
      title: `${batch.medicine_name} (${batch.batch_number}) — ${
        batch.is_expired ? dict.expiry.quarantineTitle : dict.expiry.criticalLabel
      }`,
      description: batch.explanation,
      facility: batch.facility_name,
      badgeLabel: n.liveBadge,
      route: '/expiry-intelligence',
      actionLabel: dict.expiry.inspectLot,
      isSimulated: batch.is_simulated_data,
    }));

    const demoNotifs: UnifiedNotification[] = alerts.map((alert) => ({
      id: `demo-${alert.id}`,
      source: 'demo',
      severity: alert.severity === 'critical' ? 'critical' : 'warning',
      title: alert.title,
      description: alert.description,
      facility: alert.facility,
      badgeLabel: n.demoBadge,
      route: alert.route,
      actionLabel: dict.common.open,
      isSimulated: true,
      demoAlertId: alert.id,
    }));

    return [...stockoutNotifs, ...expiryNotifs, ...demoNotifs];
  }, [stockouts, batches, alerts, dict, n]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedList.filter((item) => {
      if (tab === 'stockout' && item.source !== 'live-stockout') return false;
      if (tab === 'expiry' && item.source !== 'live-expiry') return false;
      if (tab === 'demo' && item.source !== 'demo') return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.facility.toLowerCase().includes(q)
      );
    });
  }, [unifiedList, tab, searchQuery]);

  const tabs: Array<{ id: NotificationTab; label: string; count: number }> = [
    { id: 'all', label: n.tabAll, count: unifiedList.length },
    { id: 'stockout', label: n.tabStockout, count: stockouts.length },
    { id: 'expiry', label: n.tabExpiry, count: batches.length },
    { id: 'demo', label: n.tabDemo, count: alerts.length },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={n.liveBadge} variant="success" dot />
              <StatusBadge label={n.demoBadge} variant="info" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {n.title}
            </h2>
            <p className="max-w-3xl text-sm text-slate-600">{n.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {alerts.length < INITIAL_DEMO_ALERTS.length && (
              <button
                type="button"
                onClick={resetDemoAlerts}
                className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 hover:bg-surface-base"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {dict.dashboard.resetDemoAlerts}
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadLiveAlerts()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 hover:bg-surface-base"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {dict.common.refresh}
            </button>
          </div>
        </div>
      </section>

      {/* Summary KPIs */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">{n.liveCriticalRisks}</span>
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-navy-900">
            <AnimatedCounter value={stockouts.length} />
          </p>
        </div>

        <div className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              {n.expiredAndCriticalBatches}
            </span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-navy-900">
            <AnimatedCounter value={batches.length} />
          </p>
        </div>

        <div className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">{n.activeDemoAlerts}</span>
            <Bell className="h-4 w-4 text-cyan-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-navy-900">
            <AnimatedCounter value={alerts.length} />
          </p>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-4 shadow-card sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint p-1">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                  tab === item.id
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900',
                )}
              >
                <span>{item.label}</span>
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px]',
                    tab === item.id ? 'bg-white/20 text-white' : 'bg-white text-navy-800',
                  )}
                >
                  {item.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={dict.common.search}
              className="w-full rounded-xl border border-surface-subtle bg-surface-tint py-2 pl-9 pr-3 text-xs text-navy-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Feed */}
        <div className="mt-5">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((row) => (
                <div key={row} className="h-24 animate-pulse rounded-xl bg-surface-tint" />
              ))}
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50 p-8 text-center">
              <AlertTriangle className="h-7 w-7 text-amber-600" />
              <p className="mt-2 text-sm font-semibold text-navy-900">{error}</p>
              <button
                type="button"
                onClick={() => void loadLiveAlerts()}
                className="mt-3 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                {dict.common.retryConnection}
              </button>
            </div>
          ) : filteredList.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-surface-subtle bg-surface-tint p-10 text-center">
              <BellOff className="h-8 w-8 text-teal-600" />
              <p className="mt-2 text-sm font-semibold text-navy-900">{n.emptyTitle}</p>
              <p className="mt-1 text-xs text-slate-500">{n.emptyBody}</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {filteredList.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-surface-subtle bg-surface-tint p-4 transition-colors hover:border-cyan-500/40 hover:bg-white"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={item.badgeLabel}
                          variant={item.source === 'demo' ? 'info' : 'success'}
                          dot
                        />
                        {item.isSimulated && item.source !== 'demo' && (
                          <StatusBadge label={dict.common.simulated} variant="neutral" />
                        )}
                        <span className="text-[11px] font-medium text-navy-700">
                          {item.facility}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-navy-900">{item.title}</h3>
                      <p className="text-xs leading-relaxed text-slate-600">{item.description}</p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                      <Link
                        to={item.route}
                        className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
                      >
                        {item.actionLabel}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      {item.demoAlertId && (
                        <button
                          type="button"
                          onClick={() => dismissAlert(item.demoAlertId!)}
                          className="text-[11px] font-medium text-slate-400 hover:text-navy-800"
                        >
                          {dict.dashboard.criticalAlerts.acknowledge}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
