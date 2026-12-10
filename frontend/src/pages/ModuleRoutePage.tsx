import { useOutletContext } from 'react-router-dom';
import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import type { AppOutletContext } from '@/layouts/AppLayout';
import { APP_ROUTES } from '@/utils/navigation';

export function ModuleRoutePage({ routeId }: { routeId: string }) {
  const { health, error } = useOutletContext<AppOutletContext>();
  const route = APP_ROUTES.find((item) => item.id === routeId);

  if (!route) {
    return null;
  }

  return (
    <ModulePlaceholder
      route={route}
      backendHealthy={!error && health?.status === 'healthy'}
    />
  );
}
