import { useCallback, useEffect, useState } from 'react';

export type AppRoute = 'campus' | 'assets' | 'monitor';

const PATH_TO_ROUTE: Record<string, AppRoute> = {
  '/': 'campus',
  '/campus': 'campus',
  '/assets': 'assets',
  '/monitor': 'monitor',
  '/operations': 'monitor',
};

const ROUTE_TO_PATH: Record<AppRoute, string> = {
  campus: '/',
  assets: '/assets',
  monitor: '/monitor',
};

const OPERATIONS_REDIRECT_PATH = '/monitor?tab=system-health';

function normalizePathname(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

function resolveRoute(pathname: string): AppRoute {
  return PATH_TO_ROUTE[normalizePathname(pathname)] ?? 'campus';
}

export function isLegacyOperationsPath(pathname: string): boolean {
  return normalizePathname(pathname) === '/operations';
}

export function useAppRoute() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window === 'undefined' ? 'campus' : resolveRoute(window.location.pathname),
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const redirectIfLegacyOperations = () => {
      if (isLegacyOperationsPath(window.location.pathname)) {
        window.history.replaceState(null, '', OPERATIONS_REDIRECT_PATH);
      }
    };

    redirectIfLegacyOperations();

    const onPopState = () => {
      redirectIfLegacyOperations();
      setRoute(resolveRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    const targetPath = ROUTE_TO_PATH[next];
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
    setRoute(next);
  }, []);

  return { route, navigate };
}
