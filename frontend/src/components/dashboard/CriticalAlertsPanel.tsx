import { useState } from 'react';
import { AlertTriangle, ArrowRight, BellRing, CheckCircle2, Clock, Flame, PackageMinus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import type { AlertCategory, AlertSeverity, DemoAlertItem } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/utils/navigation';

interface CriticalAlertsPanelProps {
  alerts: DemoAlertItem[];
  onDismissAlert: (id: string) => void;
}

const CATEGORY_ICON: Record<AlertCategory, typeof AlertTriangle> = {
  'low-stock': PackageMinus,
  'upcoming-expiry': Clock,
  'high-demand': Flame,
  'urgent-facility': AlertTriangle,
};

const SEVERITY_BADGE: Record<AlertSeverity, 'danger' | 'warning' | 'info'> = {
  critical: 'danger',
  warning: 'warning',
  info: 'info',
};

export function CriticalAlertsPanel({ alerts, onDismissAlert }: CriticalAlertsPanelProps) {
  const [filter, setFilter] = useState<'all' | 'critical' | 'warning'>('all');
  const { dict, t } = useLanguage();
  const c = dict.dashboard.criticalAlerts;

  const filterLabels: Record<'all' | 'critical' | 'warning', string> = {
    all: c.all,
    critical: c.critical,
    warning: c.warning,
  };

  const visibleAlerts = alerts.filter((alert) =>
    filter === 'all' ? true : alert.severity === filter,
  );

  return (
    <section className="flex flex-col rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-rose-600" />
            <h3 className="text-base font-semibold text-navy-900">{c.title}</h3>
            <StatusBadge label={dict.common.simulated} variant="neutral" />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{c.subtitle}</p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-surface-subtle bg-surface-tint p-0.5">
          {(['all', 'critical', 'warning'] as const).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setFilter(level)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors',
                filter === level
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:text-navy-900',
              )}
            >
              {filterLabels[level]}
            </button>
          ))}
        </div>
      </div>

      {visibleAlerts.length === 0 ? (
        <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-surface-subtle bg-surface-tint px-4 py-10 text-center">
          <CheckCircle2 className="h-8 w-8 text-teal-500" />
          <p className="mt-2 text-sm font-semibold text-navy-900">{c.emptyTitle}</p>
          <p className="mt-1 text-xs text-slate-500">{c.emptyBody}</p>
          {filter !== 'all' && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="mt-3 rounded-lg border border-surface-subtle bg-white px-3 py-1.5 text-xs font-medium text-navy-800 hover:bg-surface-base"
            >
              {c.showAll}
            </button>
          )}
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {visibleAlerts.map((alert) => {
            const Icon = CATEGORY_ICON[alert.category];
            return (
              <li
                key={alert.id}
                className="rounded-xl border border-surface-subtle bg-surface-tint p-4 transition-colors hover:border-cyan-500/35 hover:bg-white"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <div
                      className={cn(
                        'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                        alert.severity === 'critical'
                          ? 'bg-rose-500/10 text-rose-600'
                          : 'bg-amber-500/10 text-amber-600',
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={alert.categoryLabel}
                          variant={SEVERITY_BADGE[alert.severity]}
                          dot
                        />
                        <span className="text-[11px] text-slate-400">{alert.timestamp}</span>
                      </div>
                      <h4 className="mt-1.5 text-sm font-semibold text-navy-900">
                        {alert.title}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {alert.description}
                      </p>
                      <p className="mt-1.5 text-[11px] font-medium text-navy-700">
                        {c.facilityLabel} {alert.facility}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                    <Link
                      to={alert.route}
                      className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-navy-800"
                    >
                      {alert.actionLabel}
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => onDismissAlert(alert.id)}
                      className="text-[11px] font-medium text-slate-400 hover:text-slate-600"
                    >
                      {c.acknowledge}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex items-center justify-between border-t border-surface-subtle pt-3 text-xs">
        <span className="text-slate-500">
          {t('dashboard.criticalAlerts.showingCount', {
            shown: visibleAlerts.length,
            total: alerts.length,
          })}
        </span>
        <Link
          to="/notifications"
          className="inline-flex items-center gap-1 font-medium text-teal-600 hover:text-teal-500"
        >
          {c.openCenter}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </section>
  );
}
