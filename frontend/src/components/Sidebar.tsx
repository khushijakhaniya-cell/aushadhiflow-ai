import { NavLink } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ShieldCheck, X } from 'lucide-react';
import logoUrl from '@/assets/logo.svg';
import { APP_ROUTES, NAV_SECTIONS, cn } from '@/utils/navigation';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const renderNavContent = (isMobile: boolean) => {
    const isCompact = !isMobile && collapsed;

    return (
      <div className="flex h-full flex-col bg-navy-900 text-slate-100">
        {/* Brand Header */}
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-white/10 px-4',
            isCompact ? 'justify-center' : 'justify-between',
          )}
        >
          <NavLink
            to="/"
            onClick={isMobile ? onCloseMobile : undefined}
            className="flex items-center gap-3 overflow-hidden"
          >
            <img
              src={logoUrl}
              alt="AushadhiFlow AI Logo"
              className="h-9 w-9 shrink-0 rounded-lg shadow-sm"
            />
            {!isCompact && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold tracking-tight text-white">
                    AushadhiFlow
                  </span>
                  <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                    AI
                  </span>
                </div>
                <p className="truncate text-[11px] text-slate-400">
                  Supply Intelligence
                </p>
              </div>
            )}
          </NavLink>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            !isCompact && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                className="hidden rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Navigation Sections */}
        <nav className="sidebar-scroll flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_SECTIONS.map((section) => {
            const sectionRoutes = APP_ROUTES.filter((item) => item.section === section);
            return (
              <div key={section}>
                {!isCompact && (
                  <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {section}
                  </p>
                )}
                <ul className="space-y-1">
                  {sectionRoutes.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <NavLink
                          to={item.path}
                          end={item.path === '/'}
                          onClick={isMobile ? onCloseMobile : undefined}
                          title={isCompact ? item.title : undefined}
                          className={({ isActive }) =>
                            cn(
                              'group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors duration-150',
                              isCompact && 'justify-center px-2',
                              isActive
                                ? 'bg-white/10 text-cyan-300 ring-1 ring-cyan-400/25'
                                : 'text-slate-300 hover:bg-white/5 hover:text-white',
                            )
                          }
                        >
                          {({ isActive }) => (
                            <>
                              {isActive && !isCompact && (
                                <span
                                  aria-hidden="true"
                                  className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-cyan-400"
                                />
                              )}
                              <Icon
                                className={cn(
                                  'h-4 w-4 shrink-0 transition-colors',
                                  isActive
                                    ? 'text-cyan-400'
                                    : 'text-slate-400 group-hover:text-teal-300',
                                )}
                              />
                              {!isCompact && <span className="truncate">{item.title}</span>}
                            </>
                          )}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Footer / Collapse Trigger */}
        <div className="shrink-0 border-t border-white/10 p-3">
          {isCompact ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className="flex w-full items-center justify-center rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <div className="rounded-xl bg-navy-800/80 p-3 ring-1 ring-white/10">
              <div className="flex items-center gap-2 text-xs font-medium text-teal-300">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>AushadhiFlow AI</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                Predict Shortages. Prevent Waste. Connect Healthcare.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 border-r border-navy-800 transition-all duration-200 lg:block',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        {renderNavContent(false)}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] shadow-2xl">
            {renderNavContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
