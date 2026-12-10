import { useCallback, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '@/components/Sidebar';
import { TopBar } from '@/components/TopBar';
import { INITIAL_DEMO_ALERTS, type DemoAlertItem } from '@/data/demoDashboardData';
import { useLanguage } from '@/i18n/LanguageContext';
import type { HealthResponse, PlatformInfoResponse } from '@/types/platform';
import { APP_ROUTES } from '@/utils/navigation';

export interface AppOutletContext {
  health: HealthResponse | null;
  platform: PlatformInfoResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
  alerts: DemoAlertItem[];
  dismissAlert: (id: string) => void;
  resetDemoAlerts: () => void;
}

interface AppLayoutProps {
  outletContext: Omit<AppOutletContext, 'alerts' | 'dismissAlert' | 'resetDemoAlerts'>;
}

export function AppLayout({ outletContext }: AppLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [alerts, setAlerts] = useState<DemoAlertItem[]>(INITIAL_DEMO_ALERTS);
  const location = useLocation();
  const { dict } = useLanguage();

  const currentRoute = APP_ROUTES.find((route) => route.path === location.pathname);
  const routeDict = dict.nav.routes as Record<string, { title: string; description: string }>;
  const localizedRoute = currentRoute ? routeDict[currentRoute.id] : undefined;
  const pageTitle = localizedRoute?.title ?? currentRoute?.title ?? `${dict.common.brandName} ${dict.common.brandAi}`;
  const pageSubtitle =
    localizedRoute?.description ?? currentRoute?.description ?? dict.common.tagline;

  const markAllRead = useCallback(() => {
    setAlerts((prev) => prev.map((alert) => ({ ...alert, unread: false })));
  }, []);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((alert) => alert.id !== id));
  }, []);

  const resetDemoAlerts = useCallback(() => {
    setAlerts(INITIAL_DEMO_ALERTS);
  }, []);

  const fullContext: AppOutletContext = {
    ...outletContext,
    alerts,
    dismissAlert,
    resetDemoAlerts,
  };

  return (
    <div className="flex min-h-screen bg-surface-base text-navy-900">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          pageTitle={pageTitle}
          pageSubtitle={pageSubtitle}
          health={outletContext.health}
          healthLoading={outletContext.loading}
          healthError={outletContext.error}
          onRefreshHealth={outletContext.refresh}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          alerts={alerts}
          onMarkAllRead={markAllRead}
          onDismissAlert={dismissAlert}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div key={location.pathname} className="page-enter">
            <Outlet context={fullContext} />
          </div>
        </main>
      </div>
    </div>
  );
}
