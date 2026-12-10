import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { INVENTORY_BY_CATEGORY } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';

export function InventoryCategoryChart() {
  const { dict } = useLanguage();
  const c = dict.dashboard.inventoryChart;

  return (
    <section className="flex flex-col rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-navy-900">{c.title}</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
              {c.badge}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{c.subtitle}</p>
        </div>

        <Link
          to="/inventory"
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-teal-600 transition-colors hover:bg-teal-500/10"
        >
          {c.inventoryLink}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mt-5 h-64 w-full sm:h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={INVENTORY_BY_CATEGORY}
            margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
            barGap={4}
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
              formatter={(value: number, name: string) => [
                `${value.toLocaleString()} ${dict.common.units}`,
                name,
              ]}
            />
            <Legend
              verticalAlign="top"
              height={32}
              iconType="circle"
              wrapperStyle={{ fontSize: '12px', color: '#334155' }}
            />
            <Bar
              dataKey="availableUnits"
              name={c.availableStock}
              fill="#0D9488"
              radius={[6, 6, 0, 0]}
              maxBarSize={28}
            />
            <Bar
              dataKey="targetBuffer"
              name={c.targetBuffer}
              fill="#CBD5E1"
              radius={[6, 6, 0, 0]}
              maxBarSize={28}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
