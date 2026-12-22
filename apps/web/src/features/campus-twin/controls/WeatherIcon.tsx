import type { WeatherCondition } from '../../../types/api';

interface WeatherIconProps {
  weather: WeatherCondition;
  isNight?: boolean;
  className?: string;
}

export function WeatherIcon({ weather, isNight = false, className = 'h-3.5 w-3.5 shrink-0' }: WeatherIconProps) {
  if (weather === 'CLEAR') {
    if (isNight) {
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path d="M15.4 12.8A6.3 6.3 0 0 1 7.2 4.6a6.3 6.3 0 1 0 8.2 8.2Z" fill="#5e7294" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
        <circle cx="10" cy="10" r="3.9" fill="#d99414" />
        <path
          d="M10 1.8v2.2M10 16v2.2M1.8 10H4M16 10h2.2M4.2 4.2l1.6 1.6M14.2 14.2l1.6 1.6M15.8 4.2l-1.6 1.6M5.8 14.2l-1.6 1.6"
          stroke="#d99414"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (weather === 'PARTLY_CLOUDY') {
    return (
      <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
        <circle cx="12.5" cy="7" r="3.2" fill="#e0a020" />
        <path d="M6.2 15h8.2a2.6 2.6 0 0 0 .3-5.2A4 4 0 0 0 7 8.9a3 3 0 0 0-.8 6.1Z" fill="#8fa0b2" />
      </svg>
    );
  }

  if (weather === 'OVERCAST') {
    return (
      <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
        <path d="M5.5 14.8h9.2a3 3 0 0 0 .3-6 4.4 4.4 0 0 0-8.4-1A3.4 3.4 0 0 0 5.5 14.8Z" fill="#778798" />
      </svg>
    );
  }

  if (weather === 'FOG') {
    return (
      <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
        <path d="M5.2 10.6h9.6a2.4 2.4 0 0 0 .3-4.8 3.6 3.6 0 0 0-6.8-.9 2.7 2.7 0 0 0-3.1 5.7Z" fill="#8d9ca8" />
        <path d="M4 13.4h12M6 16.2h8" stroke="#6d7c89" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }

  if (weather === 'RAIN') {
    return (
      <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
        <path d="M5.2 11.4h9.4a2.6 2.6 0 0 0 .3-5.2 4 4 0 0 0-7.6-.8A3 3 0 0 0 5.2 11.4Z" fill="#5e7187" />
        <path d="M7.2 13.4l-1.1 3M10.5 13.4l-1.1 3M13.8 13.4l-1.1 3" stroke="#2c75b3" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M5.2 11.2h9.4a2.6 2.6 0 0 0 .3-5.2 4 4 0 0 0-7.6-.8A3 3 0 0 0 5.2 11.2Z" fill="#89a2ba" />
      <circle cx="7" cy="14.6" r="1.2" fill="#4f7ea8" />
      <circle cx="10.5" cy="15.8" r="1.2" fill="#4f7ea8" />
      <circle cx="13.8" cy="14.4" r="1.2" fill="#4f7ea8" />
    </svg>
  );
}
