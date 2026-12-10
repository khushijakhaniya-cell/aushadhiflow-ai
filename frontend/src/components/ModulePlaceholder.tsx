import { ArrowLeft, CheckCircle2, Layers } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import type { AppRouteItem } from '@/utils/navigation';

interface ModulePlaceholderProps {
  route: AppRouteItem;
  backendHealthy: boolean;
}

export function ModulePlaceholder({ route, backendHealthy }: ModulePlaceholderProps) {
  const Icon = route.icon;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header Card */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy-800 to-teal-500 text-white shadow-sm">
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
                  {route.title}
                </h2>
                <StatusBadge label={`Phase ${route.phase} Module`} variant="info" />
                <StatusBadge label="Scaffold Ready" variant="neutral" />
              </div>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
                {route.description}
              </p>
            </div>
          </div>

          <Link
            to="/"
            className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-semibold text-navy-800 transition-colors hover:bg-surface-base"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
        </div>
      </section>

      {/* Architecture Scope Grid */}
      <div className="grid gap-6 md:grid-cols-3">
        <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card md:col-span-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-navy-900">
            <Layers className="h-4 w-4 text-teal-500" />
            <h3>Planned Module Scope (Phase {route.phase})</h3>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            This route and shell are verified in Phase 1. Domain logic, database tables, and API
            endpoints for this module will be implemented in Phase {route.phase}.
          </p>

          <ul className="mt-5 space-y-3">
            {route.plannedCapabilities.map((capability) => (
              <li
                key={capability}
                className="flex items-start gap-3 rounded-xl border border-surface-subtle bg-surface-tint px-4 py-3 text-sm text-navy-800"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-500" />
                <span>{capability}</span>
              </li>
            ))}
          </ul>
        </section>

        <aside className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
          <h3 className="text-sm font-semibold text-navy-900">Foundation Status</h3>
          <dl className="mt-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-surface-subtle pb-2.5">
              <dt className="text-slate-500">Route Path</dt>
              <dd className="rounded bg-surface-base px-2 py-0.5 font-mono text-navy-800">
                {route.path}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-surface-subtle pb-2.5">
              <dt className="text-slate-500">Navigation Group</dt>
              <dd className="font-medium text-navy-800">{route.section}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-surface-subtle pb-2.5">
              <dt className="text-slate-500">Target Phase</dt>
              <dd className="font-medium text-navy-800">Phase {route.phase}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Backend API</dt>
              <dd>
                <StatusBadge
                  label={backendHealthy ? 'Online' : 'Offline'}
                  variant={backendHealthy ? 'success' : 'warning'}
                  dot
                />
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
