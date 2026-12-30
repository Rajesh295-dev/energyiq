interface AppFooterProps {
  onNavigateEngineering: () => void;
  disclaimer?: string;
  glass?: boolean;
}

const GITHUB_REPO_URL = 'https://github.com/Rajesh295-dev/energyiq';

function LeafMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M5.5 22.5C5.5 11.8 13.8 5 23.5 4.5C23 14.2 16.2 22.5 5.5 22.5Z"
        fill="#4ea860"
      />
      <path
        d="M6.5 21.5C10.5 16.8 14.8 12.6 20.8 7.6"
        stroke="#F1F5EF"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BookOpenIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M12 7v14" />
      <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.54-.01 2.78-.01 3.16 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

/**
 * Single reusable Deep Forest Green three-column footer rendered on Campus, Assets, and
 * Engineering routes. Intentionally omitted on /monitor to preserve full viewport height.
 */
export function AppFooter({ onNavigateEngineering, disclaimer, glass = false }: AppFooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer
      data-testid="app-footer"
      className={`relative z-20 shrink-0 border-t pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 text-[#A9C2B0] ${
        glass ? 'eiq-campus-glass-footer' : 'border-[#4A6554] bg-[#1B3528]'
      }`}
    >
      <div className="mx-auto grid w-full grid-cols-1 items-center gap-x-4 gap-y-2 px-4 text-[12px] leading-tight sm:px-6 md:min-h-[24px] md:grid-cols-[1fr_auto_1fr]">
        {/* Left: Brand mark + copyright */}
        <div className="flex items-center justify-center gap-2 md:justify-start">
          <LeafMark />
          <span className="font-medium text-[#A9C2B0]">EnergyIQ &copy; {year}</span>
        </div>

        {/* Center: Primary case study link + divider + Source Code link */}
        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-[12.5px]"
        >
          <a
            href="/engineering"
            onClick={(e) => {
              e.preventDefault();
              onNavigateEngineering();
            }}
            className="inline-flex items-center gap-1.5 rounded font-medium text-[#B8DEB5] no-underline transition-colors hover:text-[#F1F5EF] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8DEB5] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1B3528]"
          >
            <BookOpenIcon />
            <span>Engineering Case Study</span>
          </a>

          <span className="hidden h-3.5 w-px bg-[#4A6554] sm:inline-block" aria-hidden="true" />

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded font-medium text-[#F1F5EF] no-underline transition-colors hover:text-[#B8DEB5] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F1F5EF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1B3528]"
          >
            <GitHubIcon />
            <span>Source Code</span>
            <span aria-hidden="true">&#8599;</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </nav>

        {/* Right: Author attribution */}
        <div className="flex items-center justify-center text-[#A9C2B0] md:justify-end">
          <span>
            Built by <span className="font-medium text-[#F1F5EF]">Rajesh Gautam</span>
          </span>
        </div>
      </div>

      {disclaimer && (
        <div className="mx-auto mt-1.5 w-full border-t border-[#4A6554]/50 px-4 pt-1.5 text-center text-[11px] leading-snug text-[#A9C2B0] sm:px-6">
          {disclaimer}
        </div>
      )}
    </footer>
  );
}
