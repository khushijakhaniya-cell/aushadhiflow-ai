import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import type { ExpiryBucketPoint } from '@/types/supplyChain';

interface ExpiryDistributionChartProps {
  distribution: ExpiryBucketPoint[];
}

const BUCKET_COLORS: Record<string, string> = {
  Expired: '#E11D48',
  '0-7 Days': '#F97316',
  '8-30 Days': '#F59E0B',
  '31-60 Days': '#06B6D4',
  '61-90 Days': '#14B8A6',
  '> 90 Days': '#0D9488',
};

export function ExpiryDistributionChart({ distribution }: ExpiryDistributionChartProps) {
  const { language, dict } = useLanguage();
  const ex = dict.expiry;
  const hasData = distribution.some((point) => point.batch_count > 0 || point.total_units > 0);

  return (
    <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-navy-900">{ex.chartTitle}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{ex.chartSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
            {localizeStatus(language, 'Expired')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            {ex.criticalLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-500" />
            {ex.warningLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-500" />
            {ex.safeLabel}
          </span>
        </div>
      </div>

      {!hasData ? (
        <div className="mt-5 flex h-56 items-center justify-center rounded-xl border border-dashed border-surface-subtle bg-surface-tint text-xs text-slate-500">
          {dict.common.noMatches}
        </div>
      ) : (
        <div className="mt-5 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={distribution}
              margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="bucket"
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
                labelStyle={{ color: '#22D3EE', fontWeight: 600, marginBottom: '4px' }}
                formatter={(value: number, _name, entry) => {
                  const batchCount = (entry?.payload as ExpiryBucketPoint | undefined)?.batch_count ?? 0;
                  return [`${value.toLocaleString()} ${dict.common.units} (${batchCount})`, dict.common.quantity];
                }}
              />
              <Bar dataKey="total_units" name={dict.common.units} radius={[6, 6, 0, 0]} maxBarSize={44}>
                {distribution.map((entry) => (
                  <Cell
                    key={entry.bucket}
                    fill={BUCKET_COLORS[entry.bucket] ?? '#0D9488'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
