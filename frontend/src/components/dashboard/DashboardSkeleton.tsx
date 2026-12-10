export function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className="h-44 rounded-2xl border border-surface-subtle bg-white p-5 shadow-card"
          >
            <div className="h-10 w-10 rounded-xl bg-slate-200" />
            <div className="mt-5 h-3 w-2/3 rounded bg-slate-200" />
            <div className="mt-2 h-7 w-1/3 rounded bg-slate-200" />
            <div className="mt-5 h-4 w-3/4 rounded bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-80 rounded-2xl border border-surface-subtle bg-white p-6 shadow-card" />
        <div className="h-80 rounded-2xl border border-surface-subtle bg-white p-6 shadow-card" />
      </div>
    </div>
  );
}
