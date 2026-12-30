import { useCallback, useEffect, useState } from 'react';
import type { EngineeringSubRoute } from '../features/engineering/data/types';

export type AppRoute =
  | 'campus'
  | 'assets'
  | 'monitor'
  | 'engineering'
  | 'engineering-architecture'
  | 'engineering-cloud'
  | 'engineering-journal';

const PATH_TO_ROUTE: Record<string, AppRoute> = {
  '/': 'campus',
  '/campus': 'campus',
  '/assets': 'assets',
  '/monitor': 'monitor',
  '/operations': 'monitor',
  '/engineering': 'engineering',
  '/engineering/architecture': 'engineering-architecture',
  '/engineering/cloud': 'engineering-cloud',
  '/engineering/journal': 'engineering-journal',
};

const ROUTE_TO_PATH: Record<AppRoute, string> = {
  campus: '/',
  assets: '/assets',
  monitor: '/monitor',
  engineering: '/engineering',
  'engineering-architecture': '/engineering/architecture',
  'engineering-cloud': '/engineering/cloud',
  'engineering-journal': '/engineering/journal',
};

const OPERATIONS_REDIRECT_PATH = '/monitor?tab=system-health';

function normalizePathname(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

export function resolveAppRoute(pathname: string): AppRoute {
  return PATH_TO_ROUTE[normalizePathname(pathname)] ?? 'campus';
}

export function isLegacyOperationsPath(pathname: string): boolean {
  return normalizePathname(pathname) === '/operations';
}

export function isEngineeringRoute(route: AppRoute): boolean {
  return (
    route === 'engineering' ||
    route === 'engineering-architecture' ||
    route === 'engineering-cloud' ||
    route === 'engineering-journal'
  );
}

export function toEngineeringSubRoute(route: AppRoute): EngineeringSubRoute {
  if (route === 'engineering-architecture') return 'architecture';
  if (route === 'engineering-cloud') return 'cloud';
  if (route === 'engineering-journal') return 'journal';
  return 'overview';
}

export function fromEngineeringSubRoute(subRoute: EngineeringSubRoute): AppRoute {
  if (subRoute === 'architecture') return 'engineering-architecture';
  if (subRoute === 'cloud') return 'engineering-cloud';
  if (subRoute === 'journal') return 'engineering-journal';
  return 'engineering';
}

export function useAppRoute() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window === 'undefined' ? 'campus' : resolveAppRoute(window.location.pathname),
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
      setRoute(resolveAppRoute(window.location.pathname));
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
