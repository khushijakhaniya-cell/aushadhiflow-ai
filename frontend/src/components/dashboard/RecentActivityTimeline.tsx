import { Activity, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import { DEMO_RECENT_ACTIVITIES } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';

export function RecentActivityTimeline() {
  const { dict } = useLanguage();
  const r = dict.dashboard.recentActivity;

  return (
    <section className="flex flex-col rounded-2xl border border-surface-subtle bg-white p-5 shadow-card sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-teal-500" />
            <h3 className="text-base font-semibold text-navy-900">{r.title}</h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{r.subtitle}</p>
        </div>

        <Link
          to="/reports"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-teal-600 hover:bg-teal-500/10"
        >
          {r.logsLink}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <ol className="relative mt-5 space-y-5 border-l border-surface-subtle pl-5">
        {DEMO_RECENT_ACTIVITIES.map((activity) => (
          <li key={activity.id} className="relative">
            <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-teal-500 ring-2 ring-teal-500/20" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                to={activity.route}
                className="text-sm font-semibold text-navy-900 transition-colors hover:text-teal-600"
              >
                {activity.title}
              </Link>
              <StatusBadge label={activity.status} variant={activity.statusVariant} />
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">{activity.detail}</p>
            <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
              <span>{activity.actor}</span>
              <span>•</span>
              <span>{activity.timeAgo}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
