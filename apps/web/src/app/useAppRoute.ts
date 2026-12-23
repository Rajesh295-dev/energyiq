import { useCallback, useEffect, useState } from 'react';

export type AppRoute = 'campus' | 'assets' | 'monitor' | 'operations';

const PATH_TO_ROUTE: Record<string, AppRoute> = {
  '/': 'campus',
  '/campus': 'campus',
  '/assets': 'assets',
  '/monitor': 'monitor',
  '/operations': 'operations',
};

const ROUTE_TO_PATH: Record<AppRoute, string> = {
  campus: '/',
  assets: '/assets',
  monitor: '/monitor',
  operations: '/operations',
};

function resolveRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return PATH_TO_ROUTE[clean] ?? 'campus';
}

export function useAppRoute() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window === 'undefined' ? 'campus' : resolveRoute(window.location.pathname),
  );

  useEffect(() => {
    const onPopState = () => setRoute(resolveRoute(window.location.pathname));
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
