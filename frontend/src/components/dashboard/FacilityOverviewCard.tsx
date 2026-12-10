import { useState } from 'react';
import { ArrowRight, Building2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import { DEMO_FACILITIES } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/utils/navigation';

type FacilityFilter = 'all' | 'action' | 'optimal';

export function FacilityOverviewCard() {
  const [filter, setFilter] = useState<FacilityFilter>('all');
  const { dict } = useLanguage();
  const f = dict.dashboard.facilityOverview;

  const statusMap: Record<string, string> = {
    Optimal: dict.facilities.healthOptimal,
    Watchlist: dict.facilities.healthWatchlist,
    'Replenishment Needed': dict.facilities.healthReplenishment,
  };

  const filteredFacilities = DEMO_FACILITIES.filter((facility) => {
    if (filter === 'action') return facility.status !== 'Optimal';
    if (filter === 'optimal') return facility.status === 'Optimal';
    return true;
  });

  return (
    <section className="rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-cyan-600" />
            <h3 className="text-base font-semibold text-navy-900">{f.title}</h3>
            <StatusBadge label={f.badge} variant="neutral" />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{f.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-surface-subtle bg-surface-tint p-0.5">
            {(
              [
                { key: 'all', label: f.all },
                { key: 'action', label: f.attention },
                { key: 'optimal', label: f.optimal },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  filter === tab.key
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Link
            to="/facilities"
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-teal-600 transition-colors hover:bg-teal-500/10"
          >
            {f.allFacilitiesLink}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {filteredFacilities.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-surface-subtle bg-surface-tint p-6 text-center text-xs text-slate-500">
          {f.emptyFilter}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="pb-3 pr-4">{f.colFacility}</th>
                <th className="pb-3 pr-4">{f.colType}</th>
                <th className="pb-3 pr-4">{f.colSkus}</th>
                <th className="pb-3 pr-4">{f.colHealth}</th>
                <th className="pb-3 pr-4">{f.colAtRisk}</th>
                <th className="pb-3 text-right">{f.colStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-subtle text-xs">
              {filteredFacilities.map((facility) => (
                <tr
                  key={facility.id}
                  className="transition-colors hover:bg-surface-tint"
                >
                  <td className="py-3.5 pr-4">
                    <Link
                      to="/facilities"
                      className="font-semibold text-navy-900 hover:text-teal-600"
                    >
                      {facility.name}
                    </Link>
                    <p className="text-[11px] text-slate-400">{facility.location}</p>
                  </td>
                  <td className="py-3.5 pr-4 text-slate-600">{facility.type}</td>
                  <td className="py-3.5 pr-4 font-medium text-navy-800">
                    {facility.trackedSkus}
                  </td>
                  <td className="py-3.5 pr-4">
                    <div className="flex items-center gap-2.5">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-base">
                        <div
                          className={cn(
                            'h-full rounded-full',
                            facility.stockHealthPct >= 85
                              ? 'bg-teal-500'
                              : facility.stockHealthPct >= 75
                                ? 'bg-amber-500'
                                : 'bg-rose-500',
                          )}
                          style={{ width: `${facility.stockHealthPct}%` }}
                        />
                      </div>
                      <span className="font-semibold text-navy-800">
                        {facility.stockHealthPct}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 pr-4 font-medium text-slate-700">
                    {facility.atRiskItems} {f.itemsUnit}
                  </td>
                  <td className="py-3.5 text-right">
                    <StatusBadge
                      label={statusMap[facility.status] ?? facility.status}
                      variant={facility.statusVariant}
                      dot
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
