import { useId } from "react";

export function BrandIcon({ className = "h-8 w-8" }: { className?: string }) {
  const gradId = useId();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0E3A40" />
          <stop offset="100%" stopColor="#0B1720" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${gradId})`} />
      <rect
        x="2.625"
        y="2.625"
        width="58.75"
        height="58.75"
        rx="14.375"
        stroke="#FFFFFF"
        strokeOpacity="0.12"
        strokeWidth="1.25"
      />
      <path
        d="M32 13 L48.5 22.5 L48.5 41.5 L32 51 L15.5 41.5 L15.5 22.5 Z"
        fill="#14B8A6"
        fillOpacity="0.14"
        stroke="#E6FFFA"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 22.5 L32 32 M48.5 22.5 L32 32 M32 51 L32 32"
        stroke="#5EEAD4"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="15.5" cy="22.5" r="2.6" fill="#CCFBF1" />
      <circle cx="48.5" cy="22.5" r="2.6" fill="#CCFBF1" />
      <circle cx="32" cy="51" r="2.6" fill="#CCFBF1" />
      <circle cx="32" cy="32" r="6.2" fill="#0B1F26" stroke="#2DD4BF" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="2.6" fill="#2DD4BF" />
    </svg>
  );
}
