import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  Languages,
  Menu,
  RefreshCw,
  Search,
  UserCircle2,
  X,
} from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { DEMO_SEARCH_CATALOG, type DemoAlertItem } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';
import { SUPPORTED_LANGUAGES } from '@/i18n/types';
import type { HealthResponse } from '@/types/platform';
import { APP_ROUTES, cn } from '@/utils/navigation';

interface TopBarProps {
  pageTitle: string;
  pageSubtitle?: string;
  health: HealthResponse | null;
  healthLoading: boolean;
  healthError: string | null;
  onRefreshHealth: () => void;
  onOpenMobileMenu: () => void;
  alerts: DemoAlertItem[];
  onMarkAllRead: () => void;
  onDismissAlert: (id: string) => void;
}

export function TopBar({
  pageTitle,
  pageSubtitle,
  health,
  healthLoading,
  healthError,
  onRefreshHealth,
  onOpenMobileMenu,
  alerts,
  onMarkAllRead,
  onDismissAlert,
}: TopBarProps) {
  const navigate = useNavigate();
  const { language, setLanguage, locale, dict, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);

  const isConnected = !healthError && health?.status === 'healthy';
  const unreadCount = alerts.filter((alert) => alert.unread).length;
  const activeLanguageMeta =
    SUPPORTED_LANGUAGES.find((item) => item.code === language) ?? SUPPORTED_LANGUAGES[0];

  const formattedDate = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(new Date()),
    [locale],
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const routeDict = dict.nav.routes as Record<string, { title: string; description: string }>;
    const moduleItems = APP_ROUTES.map((route) => {
      const localized = routeDict[route.id];
      return {
        id: `route-${route.id}`,
        title: localized?.title ?? route.title,
        subtitle: localized?.description ?? route.description,
        kind: localized?.title ? dict.common.manage : ('Module' as const),
        searchKind: 'module',
        route: route.path,
        rawTitle: route.title,
      };
    });

    const alertItems = alerts.map((alert) => ({
      id: alert.id,
      title: alert.title,
      subtitle: `${alert.facility} · ${alert.categoryLabel}`,
      kind: dict.common.simulated,
      searchKind: 'alert',
      route: alert.route,
      rawTitle: alert.title,
    }));

    const catalogItems = DEMO_SEARCH_CATALOG.map((item) => ({
      ...item,
      searchKind: item.kind.toLowerCase(),
      rawTitle: item.title,
    }));

    const combined = [...moduleItems, ...catalogItems, ...alertItems];
    if (!q) return moduleItems.slice(0, 6);

    return combined
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.rawTitle.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.kind.toLowerCase().includes(q) ||
          item.searchKind.includes(q),
      )
      .slice(0, 8);
  }, [searchQuery, alerts, dict]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
      if (langRef.current && !langRef.current.contains(target)) {
        setLanguageOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSearchOpen(false);
        setNotificationsOpen(false);
        setProfileOpen(false);
        setLanguageOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSelectResult = (route: string) => {
    setSearchOpen(false);
    setMobileSearchOpen(false);
    setSearchQuery('');
    navigate(route);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-surface-subtle bg-white/95 backdrop-blur-md">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Mobile Menu + Page Title */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label={dict.nav.openMobileMenu}
            className="inline-flex rounded-lg p-2 text-navy-700 hover:bg-surface-base lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-navy-900 sm:text-lg">
              {pageTitle}
            </h1>
            {pageSubtitle && (
              <p className="hidden truncate text-xs text-slate-500 xl:block">
                {pageSubtitle}
              </p>
            )}
          </div>
        </div>

        {/* Center/Right: Search + Date + Notifications + Profile */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Desktop Search */}
          <div ref={searchRef} className="relative hidden md:block">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults.length > 0) {
                    handleSelectResult(searchResults[0].route);
                  }
                }}
                placeholder={dict.topbar.searchPlaceholder}
                aria-label={dict.topbar.searchPlaceholder}
                className="w-56 rounded-xl border border-surface-subtle bg-surface-tint py-1.5 pl-9 pr-8 text-xs text-navy-900 placeholder:text-slate-400 transition-all focus:w-64 focus:border-cyan-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 lg:w-64 lg:focus:w-72"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={dict.common.clearFilters}
                  className="absolute right-2 rounded p-0.5 text-slate-400 hover:text-navy-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {searchOpen && (
              <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-elevated sm:w-96">
                <div className="flex items-center justify-between border-b border-surface-subtle bg-surface-tint px-3.5 py-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {searchQuery ? dict.topbar.matchingResults : dict.topbar.quickNav}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {t('topbar.shownCount', { count: searchResults.length })}
                  </span>
                </div>

                {searchResults.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    {t('topbar.noSearchMatches', { query: searchQuery })}
                  </div>
                ) : (
                  <ul className="max-h-72 divide-y divide-surface-subtle overflow-y-auto">
                    {searchResults.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectResult(item.route)}
                          className="flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-tint"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-navy-900">
                              {item.title}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {item.subtitle}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-md bg-surface-base px-2 py-0.5 text-[10px] font-medium text-navy-700">
                            {item.kind}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Mobile Search Toggle */}
          <button
            type="button"
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            aria-label={dict.common.search}
            className="rounded-lg border border-surface-subtle bg-surface-tint p-2 text-navy-700 hover:bg-surface-base md:hidden"
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Language Selector (EN / HI / GU) */}
          <div ref={langRef} className="relative">
            <button
              type="button"
              data-testid="language-selector"
              onClick={() => {
                setLanguageOpen((prev) => !prev);
                setNotificationsOpen(false);
                setProfileOpen(false);
              }}
              aria-label={dict.topbar.languageLabel}
              aria-expanded={languageOpen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-surface-subtle bg-surface-tint px-2 py-1.5 text-xs font-semibold text-navy-800 transition-colors hover:border-cyan-500/40 hover:bg-surface-base sm:px-2.5"
            >
              <Languages className="h-3.5 w-3.5 text-teal-600" />
              <span className="sm:hidden">{activeLanguageMeta.shortLabel}</span>
              <span className="hidden sm:inline">{activeLanguageMeta.nativeLabel}</span>
              <ChevronDown className="h-3 w-3 text-slate-400" />
            </button>

            {languageOpen && (
              <div
                role="menu"
                aria-label={dict.topbar.languageLabel}
                className="absolute right-0 mt-2 w-48 overflow-hidden rounded-2xl border border-surface-subtle bg-white p-1.5 shadow-elevated"
              >
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {dict.topbar.languageLabel}
                </p>
                {SUPPORTED_LANGUAGES.map((langOption) => {
                  const selected = langOption.code === language;
                  return (
                    <button
                      key={langOption.code}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      data-lang={langOption.code}
                      onClick={() => {
                        setLanguage(langOption.code);
                        setLanguageOpen(false);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors',
                        selected
                          ? 'bg-teal-500/10 font-semibold text-teal-700'
                          : 'text-navy-800 hover:bg-surface-tint',
                      )}
                    >
                      <div>
                        <span className="block">{langOption.nativeLabel}</span>
                        <span className="block text-[10px] text-slate-400">
                          {langOption.name}
                        </span>
                      </div>
                      {selected && <Check className="h-3.5 w-3.5 text-teal-600" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Date Display */}
          <div className="hidden items-center gap-1.5 rounded-lg border border-surface-subtle bg-surface-tint px-2.5 py-1.5 text-xs font-medium text-navy-700 xl:flex">
            <Calendar className="h-3.5 w-3.5 text-teal-500" />
            <span>{formattedDate}</span>
          </div>

          {/* Notification Bell + Panel */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setNotificationsOpen((prev) => !prev);
                setProfileOpen(false);
              }}
              aria-label="Toggle notifications panel"
              aria-expanded={notificationsOpen}
              className="relative rounded-lg border border-surface-subtle bg-surface-tint p-2 text-navy-700 transition-colors hover:bg-surface-base"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-elevated sm:w-96">
                <div className="flex items-center justify-between border-b border-surface-subtle bg-surface-tint px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-navy-900">
                      {dict.topbar.supplyAlerts}
                    </span>
                    <StatusBadge label={dict.common.simulated} variant="neutral" />
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-600 hover:text-teal-500"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      {dict.topbar.markAllRead}
                    </button>
                  )}
                </div>

                {alerts.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    {dict.topbar.allNotifsCleared}
                  </div>
                ) : (
                  <ul className="max-h-80 divide-y divide-surface-subtle overflow-y-auto">
                    {alerts.map((alert) => (
                      <li
                        key={alert.id}
                        className={cn(
                          'px-4 py-3 transition-colors hover:bg-surface-tint',
                          alert.unread && 'bg-cyan-500/5',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <StatusBadge
                                label={alert.categoryLabel}
                                variant={alert.severity === 'critical' ? 'danger' : 'warning'}
                                dot
                              />
                              <span className="text-[11px] text-slate-400">
                                {alert.timestamp}
                              </span>
                            </div>
                            <Link
                              to={alert.route}
                              onClick={() => setNotificationsOpen(false)}
                              className="mt-1.5 block text-xs font-semibold text-navy-900 hover:text-teal-600"
                            >
                              {alert.title}
                            </Link>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {alert.facility}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDismissAlert(alert.id)}
                            aria-label={`Dismiss ${alert.title}`}
                            className="rounded p-1 text-slate-400 hover:bg-surface-base hover:text-navy-800"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="border-t border-surface-subtle bg-surface-tint px-4 py-2.5 text-right">
                  <Link
                    to="/notifications"
                    onClick={() => setNotificationsOpen(false)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-500"
                  >
                    {dict.topbar.openNotificationCenter}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* User Profile Menu */}
          <div ref={profileRef} className="relative border-l border-surface-subtle pl-2 sm:pl-3">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((prev) => !prev);
                setNotificationsOpen(false);
              }}
              aria-label="Open workspace profile menu"
              aria-expanded={profileOpen}
              className="flex items-center gap-2 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-surface-tint"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-navy-800 to-teal-500 text-xs font-semibold text-white">
                AM
              </div>
              <div className="hidden leading-tight md:block">
                <p className="text-xs font-semibold text-navy-900">{dict.topbar.profileName}</p>
                <p className="text-[11px] text-slate-500">{dict.topbar.profileRole}</p>
              </div>
              <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 md:block" />
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-surface-subtle bg-white p-3 shadow-elevated">
                <div className="flex items-center gap-2.5 border-b border-surface-subtle pb-3">
                  <UserCircle2 className="h-8 w-8 text-navy-700" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-navy-900">
                      {dict.topbar.profileName}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {dict.topbar.profileOrg}
                    </p>
                  </div>
                </div>

                <div className="my-2.5 flex items-center justify-between rounded-xl bg-surface-tint px-3 py-2">
                  <StatusBadge
                    label={
                      healthLoading
                        ? dict.common.checkingApi
                        : isConnected
                          ? dict.common.apiConnected
                          : dict.common.apiOffline
                    }
                    variant={healthLoading ? 'neutral' : isConnected ? 'success' : 'warning'}
                    dot
                  />
                  <button
                    type="button"
                    onClick={onRefreshHealth}
                    title={dict.common.refresh}
                    aria-label={dict.common.refresh}
                    className="rounded p-1 text-slate-500 hover:bg-white hover:text-navy-900"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="space-y-1 text-xs">
                  <Link
                    to="/facilities"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center justify-between rounded-lg px-2.5 py-2 text-navy-800 hover:bg-surface-tint"
                  >
                    <span>{dict.nav.routes.facilities.title}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  </Link>
                  <Link
                    to="/reports"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center justify-between rounded-lg px-2.5 py-2 text-navy-800 hover:bg-surface-tint"
                  >
                    <span>{dict.nav.routes.reports.title}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Responsive Mobile Search Bar */}
      {mobileSearchOpen && (
        <div className="border-t border-surface-subtle bg-surface-tint px-4 py-2.5 md:hidden">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchResults.length > 0) {
                  handleSelectResult(searchResults[0].route);
                }
              }}
              placeholder={dict.topbar.searchPlaceholder}
              className="w-full rounded-xl border border-surface-subtle bg-white py-2 pl-9 pr-8 text-xs text-navy-900 focus:border-cyan-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={dict.common.clearFilters}
                className="absolute right-2.5 top-2 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {searchQuery && (
            <ul className="mt-2 max-h-52 divide-y divide-surface-subtle overflow-y-auto rounded-xl border border-surface-subtle bg-white">
              {searchResults.length === 0 ? (
                <li className="px-3 py-3 text-center text-xs text-slate-500">
                  {dict.common.noMatches}
                </li>
              ) : (
                searchResults.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectResult(item.route)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-surface-tint"
                    >
                      <span className="truncate font-medium text-navy-900">{item.title}</span>
                      <span className="shrink-0 text-[10px] text-slate-400">{item.kind}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
      )}
    </header>
  );
}
