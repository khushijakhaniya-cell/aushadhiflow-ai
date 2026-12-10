import { Database, Server, ShieldCheck, WifiOff } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import type { HealthResponse } from '@/types/platform';

interface SystemStatusCardProps {
  health: HealthResponse | null;
  loading: boolean;
  error: string | null;
}

export function SystemStatusCard({ health, loading, error }: SystemStatusCardProps) {
  const { dict, locale } = useLanguage();
  const isHealthy = !error && health?.status === 'healthy';
  const s = dict.dashboard.systemStatus;

  return (
    <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-navy-900">{s.title}</h3>
          <p className="text-xs text-slate-500">{s.subtitle}</p>
        </div>

        {loading ? (
          <StatusBadge label={s.connecting} variant="neutral" dot />
        ) : isHealthy ? (
          <StatusBadge label={s.operational} variant="success" dot />
        ) : (
          <StatusBadge label={s.connError} variant="warning" dot />
        )}
      </div>

      {error ? (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">{s.unableToReach}</p>
            <p className="mt-1 text-amber-700">{error}</p>
          </div>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Server className="h-4 w-4 text-cyan-500" />
              <span>{s.apiService}</span>
            </div>
            <p className="mt-2 text-sm font-semibold text-navy-900">
              {loading
                ? dict.common.loading
                : `${health?.app_name ?? 'AushadhiFlow AI'} v${health?.version ?? '0.1.0'}`}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {s.environment} {health?.environment ?? 'development'}
            </p>
          </div>

          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Database className="h-4 w-4 text-teal-500" />
              <span>{s.sqliteEngine}</span>
            </div>
            <p className="mt-2 text-sm font-semibold capitalize text-navy-900">
              {loading ? dict.common.loading : health?.database_status ?? dict.common.unknown}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">{s.ormInit}</p>
          </div>

          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <ShieldCheck className="h-4 w-4 text-navy-700" />
              <span>{s.lastHealthCheck}</span>
            </div>
            <p className="mt-2 text-sm font-semibold text-navy-900">
              {loading
                ? dict.common.loading
                : health?.timestamp
                  ? new Date(health.timestamp).toLocaleTimeString(locale)
                  : s.pending}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">{s.zeroMock}</p>
          </div>
        </div>
      )}
    </section>
  );
}
