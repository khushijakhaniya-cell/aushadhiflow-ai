import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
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
import { STOCKOUT_RISK_30D, STOCKOUT_RISK_90D } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/utils/navigation';

type Horizon = '30d' | '90d';

export function StockoutRiskChart() {
  const { dict } = useLanguage();
  const s = dict.dashboard.stockoutChart;
  const [horizon, setHorizon] = useState<Horizon>('30d');
  const data = horizon === '30d' ? STOCKOUT_RISK_30D : STOCKOUT_RISK_90D;

  return (
    <section className="flex flex-col rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-navy-900">{s.title}</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
              {s.badge}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{s.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-surface-subtle bg-surface-tint p-0.5">
            {(['30d', '90d'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setHorizon(option)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  horizon === option
                    ? 'bg-navy-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-navy-900',
                )}
              >
                {option === '30d' ? s.days30 : s.days90}
              </button>
            ))}
          </div>

          <Link
            to="/stockout-prediction"
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-teal-600 transition-colors hover:bg-teal-500/10"
          >
            {s.detailsLink}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <div className="mt-5 h-64 w-full sm:h-72">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="criticalRiskGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#0D9488" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#0D9488" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="moderateWatchGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="period"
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
            />
            <Legend
              verticalAlign="top"
              height={32}
              iconType="circle"
              wrapperStyle={{ fontSize: '12px', color: '#334155' }}
            />
            <Area
              type="monotone"
              dataKey="moderateWatch"
              name={s.moderateWatch}
              stroke="#06B6D4"
              strokeWidth={2}
              fill="url(#moderateWatchGrad)"
              activeDot={{ r: 5 }}
            />
            <Area
              type="monotone"
              dataKey="criticalRisk"
              name={s.criticalRisk}
              stroke="#0D9488"
              strokeWidth={2.5}
              fill="url(#criticalRiskGrad)"
              activeDot={{ r: 5 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
