/**
 * Outline robot icon matching Lucide's `Bot` geometry (zero extra dependencies, zero emojis).
 */
export function BotIcon({ className = 'h-[17px] w-[17px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="2" />
      <path d="M2 14h2" />
      <path d="M20 14h2" />
      <path d="M15 13v2" />
      <path d="M9 13v2" />
    </svg>
  );
}

interface AiAdvisorButtonProps {
  onClick: () => void;
  open?: boolean;
  className?: string;
}

/**
 * In-flow AI Advisor trigger integrated directly into page/control-bar layouts
 * (never floating/fixed over controls or footers).
 */
export function AiAdvisorButton({ onClick, open = false, className = '' }: AiAdvisorButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open EnergyIQ Advisor"
      aria-expanded={open}
      title="Advisor (grounded tools, simulated data)"
      data-testid="advisor-toggle-button"
      className={`eiq-advisor-btn-border-pulse inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#174623] bg-[#1a5229] px-2.5 py-1 text-[12px] font-semibold text-white shadow-sm transition-colors hover:bg-[#144120] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a5229] focus-visible:ring-offset-2 active:bg-[#0f3519] sm:px-3 ${className}`}
    >
      <BotIcon className="h-[17px] w-[17px] eiq-advisor-bot-pulse" />
      <span className="hidden sm:inline">Advisor</span>
    </button>
  );
}
