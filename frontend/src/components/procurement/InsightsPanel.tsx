import { ArrowRight, Cpu, Info, Lightbulb } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import type { CalculatedInsightItem, ProcurementInsightsResponse } from '@/types/supplyChain';

interface InsightsPanelProps {
  data: ProcurementInsightsResponse | null;
  loading: boolean;
}

const SEVERITY_VARIANT: Record<
  CalculatedInsightItem['severity'],
  'danger' | 'warning' | 'info' | 'neutral'
> = {
  Critical: 'danger',
  High: 'warning',
  Medium: 'info',
  Info: 'neutral',
};

const CATEGORY_LABELS: Record<CalculatedInsightItem['category'], string> = {
  reorder_driver: 'Reorder Driver',
  facility_priority: 'Facility Priority',
  redistribution_savings: 'Redistribution Offset',
  recurring_shortage: 'Recurring Shortage',
  waste_prevention: 'Waste Prevention',
};

export function InsightsPanel({ data, loading }: InsightsPanelProps) {
  const { dict } = useLanguage();
  const pr = dict.procurement;

  return (
    <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-teal-600" />
            <h3 className="text-base font-semibold text-navy-900">{pr.insightsTitle}</h3>
            <StatusBadge label={pr.insightsBadge} variant="info" />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{pr.insightsSubtitle}</p>
        </div>

        {data?.priority_facility_name && (
          <StatusBadge
            label={`${dict.common.facility}: ${data.priority_facility_name}`}
            variant="warning"
            dot
          />
        )}
      </div>

      {data?.methodology_disclaimer && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-3.5 py-2.5 text-xs text-navy-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />
          <span>{data.methodology_disclaimer}</span>
        </div>
      )}

      {loading ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2 animate-pulse">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-36 rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : !data || data.insights.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-surface-subtle bg-surface-tint p-6 text-center text-xs text-slate-500">
          {dict.common.noMatches}
        </div>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {data.insights.map((insight) => (
            <article
              key={insight.id}
              className="flex flex-col justify-between rounded-xl border border-surface-subtle bg-surface-tint p-4 transition-colors hover:border-cyan-500/40 hover:bg-white"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge
                    label={CATEGORY_LABELS[insight.category]}
                    variant={SEVERITY_VARIANT[insight.severity]}
                    dot
                  />
                  <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                    {pr.insightsBadge}
                  </span>
                </div>

                <h4 className="mt-2.5 text-sm font-semibold text-navy-900">
                  {insight.title}
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {insight.summary}
                </p>
                <p className="mt-2 rounded-lg bg-white px-2.5 py-1.5 font-mono text-[11px] text-navy-800 ring-1 ring-surface-subtle">
                  {insight.evidence}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-surface-subtle pt-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-teal-700">
                  <Lightbulb className="h-3.5 w-3.5 shrink-0" />
                  {insight.recommended_action}
                </span>
                <Link
                  to={insight.route}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-navy-900 hover:text-teal-600"
                >
                  {dict.common.open}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
