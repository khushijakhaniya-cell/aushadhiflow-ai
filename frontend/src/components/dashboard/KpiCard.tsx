import { ArrowUpRight, Building2, Clock, Package, Repeat, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AnimatedCounter } from '@/components/AnimatedCounter';
import type { DemoKpiItem } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/utils/navigation';

interface KpiCardProps {
  item: DemoKpiItem;
}

const ICON_MAP = {
  facilities: Building2,
  medicines: Package,
  stockout: ShieldAlert,
  expiry: Clock,
  redistribution: Repeat,
} as const;

const ICON_STYLE_MAP = {
  facilities: 'bg-navy-900/5 text-navy-800 group-hover:bg-navy-900 group-hover:text-white',
  medicines: 'bg-teal-500/10 text-teal-500 group-hover:bg-teal-500 group-hover:text-white',
  stockout: 'bg-rose-500/10 text-rose-600 group-hover:bg-rose-600 group-hover:text-white',
  expiry: 'bg-amber-500/10 text-amber-600 group-hover:bg-amber-600 group-hover:text-white',
  redistribution: 'bg-cyan-500/10 text-cyan-600 group-hover:bg-cyan-600 group-hover:text-white',
} as const;

const DELTA_STYLE_MAP = {
  positive: 'text-teal-600 bg-teal-500/10',
  caution: 'text-amber-700 bg-amber-500/10',
  critical: 'text-rose-700 bg-rose-500/10',
  neutral: 'text-cyan-700 bg-cyan-500/10',
} as const;

export function KpiCard({ item }: KpiCardProps) {
  const Icon = ICON_MAP[item.iconKey];
  const { dict } = useLanguage();
  const k = dict.dashboard.kpis;

  const localizedCopy: Record<string, { label: string; delta: string; helper: string }> = {
    'total-facilities': {
      label: k.totalFacilities,
      delta: k.totalFacilitiesDelta,
      helper: k.totalFacilitiesHelper,
    },
    'total-medicines': {
      label: k.totalMedicines,
      delta: k.totalMedicinesDelta,
      helper: k.totalMedicinesHelper,
    },
    'stockout-risk': {
      label: k.stockoutRisk,
      delta: k.stockoutRiskDelta,
      helper: k.stockoutRiskHelper,
    },
    'near-expiry': {
      label: k.nearExpiry,
      delta: k.nearExpiryDelta,
      helper: k.nearExpiryHelper,
    },
    'pending-redistribution': {
      label: k.pendingRedistribution,
      delta: k.pendingRedistributionDelta,
      helper: k.pendingRedistributionHelper,
    },
  };
  const copy = localizedCopy[item.id] ?? item;

  return (
    <Link
      to={item.route}
      className="group flex flex-col justify-between rounded-2xl border border-surface-subtle bg-white p-5 shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:border-cyan-500/40 hover:shadow-elevated"
    >
      <div className="flex items-start justify-between gap-3">
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-150',
            ICON_STYLE_MAP[item.iconKey],
          )}
        >
          <Icon className="h-5 w-5" />
        </div>
        <span className="inline-flex items-center gap-1 rounded-md bg-surface-base px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500">
          {dict.common.simulated}
          <ArrowUpRight className="h-3 w-3 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-teal-500" />
        </span>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-slate-500">{copy.label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
          <AnimatedCounter value={Number(item.value.replace(/,/g, '')) || 0} />
        </p>
      </div>

      <div className="mt-4 space-y-1.5 border-t border-surface-subtle pt-3">
        <span
          className={cn(
            'inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium',
            DELTA_STYLE_MAP[item.deltaTone],
          )}
        >
          {copy.delta}
        </span>
        <p className="text-[11px] text-slate-400">{copy.helper}</p>
      </div>
    </Link>
  );
}
