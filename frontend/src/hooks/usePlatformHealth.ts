import { useCallback, useEffect, useState } from 'react';
import { platformApi } from '@/services/api';
import type { HealthResponse, PlatformInfoResponse } from '@/types/platform';

interface UsePlatformHealthResult {
  health: HealthResponse | null;
  platform: PlatformInfoResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function usePlatformHealth(): UsePlatformHealthResult {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [platform, setPlatform] = useState<PlatformInfoResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const refresh = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    Promise.all([
      platformApi.getHealth(controller.signal),
      platformApi.getPlatformInfo(controller.signal),
    ])
      .then(([healthData, platformData]) => {
        setHealth(healthData);
        setPlatform(platformData);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message = err instanceof Error ? err.message : 'Unable to reach backend API';
        setError(message);
      })
      .finally(() => {
        setLoading(false);
      });

    return () => controller.abort();
  }, [reloadTick]);

  return { health, platform, loading, error, refresh };
}
