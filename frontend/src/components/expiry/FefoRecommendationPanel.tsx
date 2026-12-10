import { AlertOctagon, ArrowRight, CheckCircle2, Layers } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import type { ExpiryStatusLabel, FefoRecommendationsResponse } from '@/types/supplyChain';
import { formatDateShort } from '@/utils/stockStatus';

interface FefoRecommendationPanelProps {
  data: FefoRecommendationsResponse | null;
  loading: boolean;
  onInspectBatch: (batchId: number) => void;
}

const STATUS_VARIANT: Record<ExpiryStatusLabel, 'danger' | 'warning' | 'info' | 'success' | 'neutral'> = {
  Expired: 'danger',
  Critical: 'danger',
  Warning: 'warning',
  Safe: 'success',
  Unknown: 'neutral',
};

export function FefoRecommendationPanel({
  data,
  loading,
  onInspectBatch,
}: FefoRecommendationPanelProps) {
  const { language, dict } = useLanguage();
  const ex = dict.expiry;

  if (loading) {
    return (
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card animate-pulse">
        <div className="h-5 w-64 rounded bg-slate-200" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl bg-slate-100" />
          ))}
        </div>
      </section>
    );
  }

  const recommendations = data?.recommendations ?? [];
  const excludedExpired = data?.excluded_expired_batches ?? [];

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      {/* Usable FEFO Priority Queue */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6 xl:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-teal-600" />
              <h3 className="text-base font-semibold text-navy-900">{ex.fefoTitle}</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{ex.fefoSubtitle}</p>
          </div>
          <StatusBadge label={`${recommendations.length}`} variant="info" />
        </div>

        {recommendations.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-surface-subtle bg-surface-tint p-6 text-center text-xs text-slate-500">
            {dict.common.noMatches}
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {recommendations.map((rec) => (
              <li
                key={`${rec.facility_id}-${rec.medicine_id}`}
                className="rounded-xl border border-surface-subtle bg-surface-tint p-4 transition-colors hover:border-cyan-500/35 hover:bg-white"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-teal-500/15 px-2 py-0.5 text-[11px] font-bold text-teal-700">
                        {ex.useFirstBadge}: {rec.priority_batch.batch_number}
                      </span>
                      <StatusBadge
                        label={`${localizeStatus(language, rec.priority_batch.expiry_status)} (${rec.priority_batch.days_remaining} ${dict.common.days})`}
                        variant={STATUS_VARIANT[rec.priority_batch.expiry_status]}
                        dot
                      />
                      {rec.is_simulated_data && (
                        <StatusBadge label={dict.common.simulated} variant="neutral" />
                      )}
                    </div>

                    <h4 className="text-sm font-semibold text-navy-900">
                      {rec.medicine_name}{' '}
                      <span className="font-normal text-slate-500">· {rec.facility_name}</span>
                    </h4>
                    <p className="text-xs leading-relaxed text-slate-600">
                      {rec.recommendation_note}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {rec.priority_batch.batch_number}: <strong>{rec.priority_batch.quantity}</strong> {rec.unit} ·{' '}
                      {ex.colExpiryDate}: {formatDateShort(rec.priority_batch.expiry_date)} ·{' '}
                      {rec.total_usable_units} {rec.unit}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectBatch(rec.priority_batch.batch_id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
                  >
                    {ex.inspectLot}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {rec.subsequent_batches.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-surface-subtle pt-2.5 text-[11px] text-slate-500">
                    <span className="font-semibold text-navy-800">{ex.nextInQueue}</span>
                    {rec.subsequent_batches.map((next) => (
                      <button
                        key={next.batch_id}
                        type="button"
                        onClick={() => onInspectBatch(next.batch_id)}
                        className="rounded-md border border-surface-subtle bg-white px-2 py-0.5 font-mono text-navy-800 hover:border-cyan-500/40 hover:text-teal-600"
                      >
                        #{next.fefo_rank} {next.batch_number} ({next.days_remaining}d)
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Expired Stock Quarantine Panel */}
      <section className="rounded-2xl border border-rose-200/80 bg-white p-5 shadow-card sm:p-6 xl:col-span-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertOctagon className="h-4 w-4 text-rose-600" />
            <h3 className="text-base font-semibold text-navy-900">{ex.quarantineTitle}</h3>
          </div>
          <StatusBadge label={`${excludedExpired.length} ${ex.excluded}`} variant="danger" />
        </div>
        <p className="mt-1 text-xs text-slate-500">{ex.quarantineSubtitle}</p>

        {excludedExpired.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-teal-500/30 bg-teal-500/5 p-6 text-center text-xs text-teal-800">
            <CheckCircle2 className="h-6 w-6 text-teal-600" />
            <p className="mt-2 font-semibold">{ex.noExpiredTitle}</p>
            <p className="mt-0.5 text-teal-700">{ex.noExpiredBody}</p>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {excludedExpired.map((flag) => (
              <li
                key={flag.batch_id}
                className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-rose-800">
                    {flag.batch_number}
                  </span>
                  <StatusBadge
                    label={
                      flag.days_overdue !== null
                        ? `-${flag.days_overdue} ${dict.common.days}`
                        : localizeStatus(language, 'Expired')
                    }
                    variant="danger"
                  />
                </div>
                <p className="mt-1 font-semibold text-navy-900">{flag.medicine_name}</p>
                <p className="text-[11px] text-slate-600">
                  {flag.facility_name} · {flag.quantity} {flag.unit}
                </p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-rose-800">
                  {flag.quarantine_note}
                </p>
                <button
                  type="button"
                  onClick={() => onInspectBatch(flag.batch_id)}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline"
                >
                  {ex.reviewDetails}
                  <ArrowRight className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
