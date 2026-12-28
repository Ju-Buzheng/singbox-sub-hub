import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { className?: string };

function base(className?: string) {
  return {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: className ?? "h-4 w-4 shrink-0",
    "aria-hidden": true as const,
  };
}

export function IconLayers({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 12 9 5 9-5" />
      <path d="m3 16 9 5 9-5" />
    </svg>
  );
}

export function IconServer({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <rect x="3" y="4" width="18" height="6" rx="2" />
      <rect x="3" y="14" width="18" height="6" rx="2" />
      <path d="M7 7h.01" />
      <path d="M7 17h.01" />
      <path d="M11 7h6" />
      <path d="M11 17h6" />
    </svg>
  );
}

export function IconRoute({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M8.5 18H13a3 3 0 0 0 3-3V9a3 3 0 0 1 2-2.8" />
      <path d="M6 15.5V9a3 3 0 0 1 3-3h6.5" />
    </svg>
  );
}

export function IconKey({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <circle cx="8" cy="15" r="4" />
      <path d="m10.8 12.2 8.2-8.2" />
      <path d="m16 7 3 3" />
      <path d="m13.5 9.5 2.5 2.5" />
    </svg>
  );
}

export function IconUser({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}

export function IconRefresh({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M21 12a9 9 0 0 1-15.5 6.3L3 16" />
      <path d="M3 20v-4h4" />
      <path d="M3 12a9 9 0 0 1 15.5-6.3L21 8" />
      <path d="M21 4v4h-4" />
    </svg>
  );
}

export function IconPlus({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export function IconEdit({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

export function IconTrash({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

export function IconCopy({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </svg>
  );
}

export function IconCheck({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="m5 12 5 5L20 7" />
    </svg>
  );
}

export function IconQrCode({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3z" />
      <path d="M20 14v.01" />
      <path d="M14 20h3" />
      <path d="M20 18v3" />
    </svg>
  );
}

export function IconLink({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M10 13a5 5 0 0 0 7.5.5l2.5-2.5a5 5 0 0 0-7-7L11.5 5.5" />
      <path d="M14 11a5 5 0 0 0-7.5-.5L4 13a5 5 0 0 0 7 7l1.5-1.5" />
    </svg>
  );
}

export function IconCode({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="m8 6-6 6 6 6" />
      <path d="m16 6 6 6-6 6" />
    </svg>
  );
}

export function IconSearch({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function IconChevronDown({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function IconChevronRight({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function IconX({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function IconRotateCw({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

export function IconLogOut({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

export function IconUpload({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m17 8-5-5-5 5" />
      <path d="M12 3v12" />
    </svg>
  );
}

export function IconSun({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.9 4.9 1.4 1.4" />
      <path d="m17.7 17.7 1.4 1.4" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.3 17.7-1.4 1.4" />
      <path d="m19.1 4.9-1.4 1.4" />
    </svg>
  );
}

export function IconMoon({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
    </svg>
  );
}

export function IconGlobe({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a14 14 0 0 1 0 18" />
      <path d="M12 3a14 14 0 0 0 0 18" />
    </svg>
  );
}

export function IconAlertTriangle({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="m10.3 3.9-8 13.8A2 2 0 0 0 4 20.7h16a2 2 0 0 0 1.7-3l-8-13.8a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function IconAlertCircle({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </svg>
  );
}

export function IconCheckCircle({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </svg>
  );
}

export function IconTailscale({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className ?? "h-4 w-4 shrink-0"}
      aria-hidden="true"
      {...props}
    >
      <circle cx="5" cy="5" r="2.2" fillOpacity="0.35" />
      <circle cx="12" cy="5" r="2.2" fillOpacity="0.35" />
      <circle cx="19" cy="5" r="2.2" fillOpacity="0.35" />
      <circle cx="5" cy="12" r="2.2" />
      <circle cx="12" cy="12" r="2.2" />
      <circle cx="19" cy="12" r="2.2" />
      <circle cx="5" cy="19" r="2.2" fillOpacity="0.35" />
      <circle cx="12" cy="19" r="2.2" />
      <circle cx="19" cy="19" r="2.2" fillOpacity="0.35" />
    </svg>
  );
}

export function IconFilter({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M4 5h16l-6.5 7.5v5.5l-3 1.5v-7L4 5Z" />
    </svg>
  );
}

export function IconEye({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function IconEyeOff({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="m3 3 18 18" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
      <path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a18.2 18.2 0 0 1-3.2 4.3" />
      <path d="M6.6 6.6A18.3 18.3 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
    </svg>
  );
}

export function IconMonitor({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
    </svg>
  );
}

export function IconPalette({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8Z" />
      <circle cx="13.5" cy="6.5" r="0.75" fill="currentColor" stroke="none" />
      <circle cx="17.5" cy="10.5" r="0.75" fill="currentColor" stroke="none" />
      <circle cx="6.5" cy="12.5" r="0.75" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="7.5" r="0.75" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconArrowUp({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M12 19V5" />
      <path d="m5 12 7-7 7 7" />
    </svg>
  );
}

export function IconArrowDown({ className, ...props }: IconProps) {
  return (
    <svg {...base(className)} {...props}>
      <path d="M12 5v14" />
      <path d="m19 12-7 7-7-7" />
    </svg>
  );
}
