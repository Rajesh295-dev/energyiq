import { useEffect, useState } from 'react';
import { EngineeringSubNav } from './components/EngineeringSubNav';
import type { EngineeringSubRoute } from './data/types';
import { EngineeringPage } from '../../pages/EngineeringPage';
import { EngineeringArchitecturePage } from '../../pages/EngineeringArchitecturePage';
import { EngineeringCloudPage } from '../../pages/EngineeringCloudPage';
import { EngineeringJournalPage } from '../../pages/EngineeringJournalPage';

interface EngineeringShellProps {
  subRoute: EngineeringSubRoute;
  onNavigateSubRoute: (subRoute: EngineeringSubRoute) => void;
  onReturnToCampus: () => void;
}

export default function EngineeringShell({
  subRoute,
  onNavigateSubRoute,
  onReturnToCampus,
}: EngineeringShellProps) {
  const [progressPct, setProgressPct] = useState(0);

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (subRoute !== 'overview') {
      setProgressPct(0);
    }
  }, [subRoute]);

  return (
    <div className="eiq-publication min-h-0 flex-1 bg-[var(--pub-bg)] text-[var(--pub-ink)]">
      <EngineeringSubNav
        activeSubRoute={subRoute}
        onNavigateSubRoute={onNavigateSubRoute}
        onReturnToCampus={onReturnToCampus}
        progressPct={subRoute === 'overview' ? progressPct : undefined}
      />

      {subRoute === 'overview' && (
        <EngineeringPage
          onNavigateSubRoute={onNavigateSubRoute}
          onProgressChange={setProgressPct}
        />
      )}
      {subRoute === 'architecture' && (
        <EngineeringArchitecturePage onNavigateSubRoute={onNavigateSubRoute} />
      )}
      {subRoute === 'cloud' && (
        <EngineeringCloudPage onNavigateSubRoute={onNavigateSubRoute} />
      )}
      {subRoute === 'journal' && (
        <EngineeringJournalPage onNavigateSubRoute={onNavigateSubRoute} />
      )}
    </div>
  );
}
