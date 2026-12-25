import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
  useState,
} from "react";
import { copyText } from "./api";
import { useI18n } from "./i18n";
import { IconAlertCircle, IconAlertTriangle, IconCheck, IconCheckCircle, IconCopy, IconX } from "./Icons";

type ButtonVariant = "primary" | "secondary" | "danger" | "danger-ghost" | "ghost";
type ButtonSize = "sm" | "md";

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const sizeClass =
    size === "sm"
      ? "h-8 gap-1.5 rounded-lg px-2.5 text-[13px]"
      : "h-9 gap-1.5 rounded-lg px-3.5 text-sm";

  const styles: Record<ButtonVariant, string> = {
    primary:
      "bg-[var(--accent)] text-[var(--accent-on)] hover:bg-[var(--accent-hover)] border border-transparent",
    secondary:
      "bg-[var(--surface-subtle)] text-[var(--ink)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--border)]/50",
    danger:
      "bg-[var(--danger)] text-white hover:bg-[var(--danger-hover)] border border-transparent",
    "danger-ghost":
      "bg-transparent text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] hover:border-[var(--danger-border)]",
    ghost:
      "bg-transparent text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]",
  };

  return (
    <button
      type={type}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${sizeClass} ${styles[variant]} ${className}`}
      {...props}
    />
  );
}

const controlBase =
  "w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] outline-none transition-colors focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 disabled:cursor-not-allowed disabled:opacity-60";

export function Input({
  mono = false,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { mono?: boolean }) {
  return (
    <input
      className={`${controlBase} h-9 ${mono ? "font-mono text-[13px]" : ""} ${className}`}
      {...props}
    />
  );
}

export function Textarea({
  mono = false,
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { mono?: boolean }) {
  return (
    <textarea
      className={`${controlBase} py-2 leading-relaxed ${mono ? "font-mono text-xs" : ""} ${className}`}
      {...props}
    />
  );
}

export function Select({
  className = "",
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${controlBase} h-9 pr-7 ${className}`} {...props} />;
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-[var(--ink)]">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block max-w-[68ch] text-xs leading-relaxed text-[var(--ink-muted)]">{hint}</span>}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  ariaLabel,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  description?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel ?? (label || undefined)}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`group inline-flex cursor-pointer items-start gap-2.5 text-left disabled:cursor-not-allowed disabled:opacity-55 ${
        description ? "w-full justify-between" : "items-center"
      }`}
    >
      {description ? (
        <span className="min-w-0 flex-1 pr-3">
          {label && <span className="block text-sm font-medium text-[var(--ink)]">{label}</span>}
          <span className="mt-0.5 block max-w-[64ch] text-xs leading-relaxed text-[var(--ink-secondary)]">
            {description}
          </span>
        </span>
      ) : null}
      <span
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
          checked
            ? "border-[var(--accent)] bg-[var(--accent)]"
            : "border-[var(--border-strong)] bg-[var(--surface-subtle)]"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full shadow-sm transition-transform ${
            checked
              ? "translate-x-[18px] bg-[var(--accent-on)]"
              : "translate-x-[2px] bg-[var(--ink-muted)]"
          }`}
        />
      </span>
      {!description && label && (
        <span className="text-sm font-medium text-[var(--ink)]">{label}</span>
      )}
    </button>
  );
}

export function Panel({
  title,
  description,
  actions,
  padding = "md",
  className = "",
  children,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  padding?: "none" | "md";
  className?: string;
  children: ReactNode;
}) {
  const hasHeader = Boolean(title || description || actions);
  return (
    <section
      className={`overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] ${className}`}
    >
      {hasHeader && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold text-[var(--ink)]">{title}</h2>}
            {description && (
              <p className="mt-0.5 max-w-[68ch] text-xs leading-relaxed text-[var(--ink-secondary)]">
                {description}
              </p>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={padding === "md" ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export const Card = Panel;

export function PageHeader({
  title,
  description,
  actions,
  badge,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)] sm:text-2xl">{title}</h1>
          {badge}
        </div>
        {description && (
          <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export interface MetricItem {
  label: string;
  value: string | number;
  tone?: "default" | "ok" | "error" | "tailscale" | "muted";
}

export function MetricStrip({ items }: { items: MetricItem[] }) {
  const toneClass: Record<NonNullable<MetricItem["tone"]>, string> = {
    default: "text-[var(--ink)]",
    ok: "text-[var(--ok)]",
    error: "text-[var(--danger)]",
    tailscale: "text-[var(--tailscale-ink)]",
    muted: "text-[var(--ink-muted)]",
  };
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] sm:grid-cols-4">
      {items.map((item, i) => (
        <div
          key={item.label}
          className={`px-4 py-3.5 ${
            i >= 2 ? "border-t border-[var(--border)] sm:border-t-0" : ""
          } ${i % 2 === 1 ? "border-l border-[var(--border)]" : ""} ${
            i >= 1 ? "sm:border-l sm:border-[var(--border)]" : ""
          }`}
        >
          <dt className="text-xs font-medium text-[var(--ink-secondary)]">{item.label}</dt>
          <dd
            className={`mt-1 text-lg font-semibold tabular-nums tracking-tight ${
              toneClass[item.tone ?? "default"]
            }`}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

type BadgeKind = "ok" | "error" | "warn" | "muted" | "accent" | "tailscale";

export function Badge({
  kind,
  dot = false,
  className = "",
  children,
}: {
  kind: BadgeKind;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const styles: Record<BadgeKind, { wrap: string; dot: string }> = {
    ok: {
      wrap: "border-[var(--ok-border)] bg-[var(--ok-soft)] text-[var(--ok)]",
      dot: "bg-[var(--ok)]",
    },
    error: {
      wrap: "border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]",
      dot: "bg-[var(--danger)]",
    },
    warn: {
      wrap: "border-[var(--warn-border)] bg-[var(--warn-soft)] text-[var(--warn)]",
      dot: "bg-[var(--warn)]",
    },
    muted: {
      wrap: "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]",
      dot: "bg-[var(--ink-muted)]",
    },
    accent: {
      wrap: "border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent-ink)]",
      dot: "bg-[var(--accent)]",
    },
    tailscale: {
      wrap: "border-[var(--tailscale-border)] bg-[var(--tailscale-soft)] text-[var(--tailscale-ink)]",
      dot: "bg-[var(--tailscale)]",
    },
  };
  const s = styles[kind];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${s.wrap} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.dot}`} />}
      {children}
    </span>
  );
}

export function Alert({
  kind,
  className = "",
  children,
}: {
  kind: "error" | "warn" | "ok" | "info";
  className?: string;
  children: ReactNode;
}) {
  const styles = {
    error: {
      wrap: "border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]",
      icon: <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />,
    },
    warn: {
      wrap: "border-[var(--warn-border)] bg-[var(--warn-soft)] text-[var(--warn)]",
      icon: <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />,
    },
    ok: {
      wrap: "border-[var(--ok-border)] bg-[var(--ok-soft)] text-[var(--ok)]",
      icon: <IconCheckCircle className="mt-0.5 h-4 w-4 shrink-0" />,
    },
    info: {
      wrap: "border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]",
      icon: <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />,
    },
  }[kind];

  return (
    <div
      role={kind === "error" || kind === "warn" ? "alert" : "status"}
      className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px] leading-relaxed ${styles.wrap} ${className}`}
    >
      {styles.icon}
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}

export function ErrorText({ children, className = "" }: { children: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <Alert kind="error" className={className}>
      {children}
    </Alert>
  );
}

/** Skeleton rows shown while a tab's first load is in flight (data === null). */
export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 px-5 py-5" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="h-9 animate-pulse rounded-lg bg-[var(--surface-subtle)]"
          style={{ width: `${100 - i * 12}%` }}
        />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
        {icon}
      </div>
      <h3 className="text-[15px] font-semibold text-[var(--ink)]">{title}</h3>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-[var(--ink-secondary)]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  actions,
  maxWidth = "lg",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  actions?: ReactNode;
  maxWidth?: "md" | "lg" | "xl";
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  const widthClass = {
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
  }[maxWidth];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl ${widthClass}`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--ink)]">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">{description}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {actions}
            <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
              <IconX className="h-4 w-4" />
            </Button>
          </div>
        </header>
        <div className="code-scroll min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function Avatar({
  src,
  name,
  className = "h-8 w-8 text-sm",
}: {
  src?: string;
  name: string;
  className?: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${className} shrink-0 rounded-full border border-[var(--border)] object-cover`}
      />
    );
  }
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  return (
    <span
      className={`${className} inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] font-semibold text-[var(--accent-ink)]`}
    >
      {initial}
    </span>
  );
}

export function CopyButton({
  text,
  label,
  size = "sm",
  variant = "secondary",
}: {
  text: string;
  label?: string;
  size?: ButtonSize;
  variant?: ButtonVariant;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size={size}
      variant={variant}
      onClick={async () => {
        if (await copyText(text)) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }
      }}
    >
      {copied ? <IconCheck className="h-3.5 w-3.5 text-[var(--ok)]" /> : <IconCopy className="h-3.5 w-3.5" />}
      <span>{copied ? t("common.copied") : (label ?? t("common.copy"))}</span>
    </Button>
  );
}
