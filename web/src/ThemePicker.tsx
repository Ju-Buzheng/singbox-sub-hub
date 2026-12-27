import { type ReactNode, useEffect, useRef, useState } from "react";
import { useI18n, type Key } from "./i18n";
import { IconCheck, IconMonitor, IconMoon, IconPalette, IconSun } from "./Icons";
import { THEME_PRESETS, type ThemeMode, type ThemeSwatch, useTheme } from "./theme";

const MODE_OPTIONS: { id: ThemeMode; labelKey: Key; icon: ReactNode }[] = [
  { id: "system", labelKey: "theme.system", icon: <IconMonitor className="h-3.5 w-3.5 shrink-0" /> },
  { id: "light", labelKey: "theme.light", icon: <IconSun className="h-3.5 w-3.5 shrink-0" /> },
  { id: "dark", labelKey: "theme.dark", icon: <IconMoon className="h-3.5 w-3.5 shrink-0" /> },
];

function SwatchDots({ swatch }: { swatch: ThemeSwatch }) {
  return (
    <span className="inline-flex shrink-0 items-center -space-x-1" aria-hidden="true">
      <span
        className="h-3 w-3 rounded-full border border-black/15"
        style={{ backgroundColor: swatch.canvas }}
      />
      <span
        className="h-3 w-3 rounded-full border border-black/15"
        style={{ backgroundColor: swatch.surface }}
      />
      <span
        className="h-3 w-3 rounded-full border border-black/15"
        style={{ backgroundColor: swatch.accent }}
      />
    </span>
  );
}

function ThemePreviewMini({ swatch }: { swatch: ThemeSwatch }) {
  return (
    <div
      aria-hidden="true"
      className="flex h-[84px] w-full overflow-hidden rounded-lg border"
      style={{
        backgroundColor: swatch.canvas,
        borderColor: swatch.border,
      }}
    >
      {/* Miniature left rail */}
      <div
        className="flex w-[28%] flex-col gap-1.5 border-r p-2"
        style={{
          backgroundColor: swatch.surface,
          borderColor: swatch.border,
        }}
      >
        <div className="flex items-center gap-1">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
            style={{ backgroundColor: swatch.accent }}
          />
          <span
            className="h-1.5 flex-1 rounded-full"
            style={{ backgroundColor: swatch.ink, opacity: 0.72 }}
          />
        </div>
        <div
          className="flex items-center gap-1 rounded px-1 py-1"
          style={{ backgroundColor: swatch.accentSoft }}
        >
          <span
            className="h-2 w-[2px] shrink-0 rounded-full"
            style={{ backgroundColor: swatch.accent }}
          />
          <span
            className="h-1.5 flex-1 rounded-full"
            style={{ backgroundColor: swatch.accent, opacity: 0.85 }}
          />
        </div>
        <div className="px-1">
          <span
            className="block h-1.5 w-4/5 rounded-full"
            style={{ backgroundColor: swatch.muted, opacity: 0.5 }}
          />
        </div>
        <div className="px-1">
          <span
            className="block h-1.5 w-3/5 rounded-full"
            style={{ backgroundColor: swatch.muted, opacity: 0.4 }}
          />
        </div>
      </div>

      {/* Miniature main workspace */}
      <div className="flex flex-1 flex-col gap-2 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span
            className="h-2 w-12 rounded-full"
            style={{ backgroundColor: swatch.ink, opacity: 0.8 }}
          />
          <span
            className="h-3 w-7 rounded"
            style={{ backgroundColor: swatch.accent }}
          />
        </div>
        <div
          className="flex flex-1 flex-col justify-center gap-1.5 rounded-md border p-2"
          style={{
            backgroundColor: swatch.surface,
            borderColor: swatch.border,
          }}
        >
          <div className="flex items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: swatch.ok }}
            />
            <span
              className="h-1.5 w-1/2 rounded-full"
              style={{ backgroundColor: swatch.ink, opacity: 0.65 }}
            />
            <span
              className="ml-auto h-2 w-6 rounded-full"
              style={{ backgroundColor: swatch.subtle }}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: swatch.accent }}
            />
            <span
              className="h-1.5 w-2/5 rounded-full"
              style={{ backgroundColor: swatch.muted, opacity: 0.6 }}
            />
            <span
              className="ml-auto h-2 w-5 rounded-full"
              style={{ backgroundColor: swatch.accentSoft }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ThemePopover({
  variant,
  placement,
}: {
  variant: "sidebar" | "compact";
  placement: "up-start" | "down-end";
}) {
  const { t } = useI18n();
  const { preset, presetMeta, mode, resolvedMode, setPreset, setMode } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const positionClass =
    placement === "up-start"
      ? "absolute bottom-full left-0 mb-2"
      : "absolute right-0 top-full mt-2";

  return (
    <div ref={rootRef} className={`relative ${variant === "sidebar" ? "w-full" : ""}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("theme.openAria")}
        className={
          variant === "sidebar"
            ? "inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]/60 px-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
            : "inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg border border-transparent px-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
        }
      >
        {variant === "sidebar" ? (
          <>
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/15"
              style={{ backgroundColor: "var(--accent)" }}
            />
            <span className="truncate">{t(presetMeta.shortKey)}</span>
          </>
        ) : (
          <>
            <IconPalette className="h-4 w-4 shrink-0" />
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full ring-1 ring-black/15"
              style={{ backgroundColor: "var(--accent)" }}
            />
          </>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("theme.pickerTitle")}
          className={`${positionClass} z-50 w-[272px] max-w-[calc(100vw-1.5rem)] space-y-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-xl shadow-black/10 dark:shadow-black/40`}
        >
          <div>
            <div className="mb-2 text-xs font-medium text-[var(--ink-secondary)]">
              {t("theme.modeLabel")}
            </div>
            <div
              role="radiogroup"
              aria-label={t("theme.modeLabel")}
              className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]/70 p-1"
            >
              {MODE_OPTIONS.map((opt) => {
                const selected = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setMode(opt.id)}
                    className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      selected
                        ? "bg-[var(--surface)] text-[var(--ink)] shadow-sm ring-1 ring-[var(--border)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {opt.icon}
                    <span className="truncate">{t(opt.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-medium text-[var(--ink-secondary)]">
              {t("theme.presetLabel")}
            </div>
            <div
              role="radiogroup"
              aria-label={t("theme.presetLabel")}
              className="grid grid-cols-2 gap-1.5"
            >
              {THEME_PRESETS.map((p) => {
                const selected = preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPreset(p.id)}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <SwatchDots swatch={p.preview[resolvedMode]} />
                    <span className="min-w-0 flex-1 truncate">{t(p.shortKey)}</span>
                    {selected && <IconCheck className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ThemeSettings() {
  const { t } = useI18n();
  const { preset, mode, resolvedMode, systemDark, setPreset, setMode } = useTheme();
  const osModeLabel = systemDark ? t("theme.dark") : t("theme.light");

  return (
    <div className="space-y-6">
      <div>
        <span className="mb-2.5 block text-[13px] font-medium text-[var(--ink)]">
          {t("theme.modeLabel")}
        </span>
        <div
          role="radiogroup"
          aria-label={t("theme.modeLabel")}
          className="grid gap-2.5 sm:grid-cols-3"
        >
          {MODE_OPTIONS.map((opt) => {
            const selected = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setMode(opt.id)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]/55 text-[var(--ink)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                    selected
                      ? "border-[var(--accent)]/30 bg-[var(--surface)] text-[var(--accent-ink)]"
                      : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                  }`}
                >
                  {opt.id === "system" ? (
                    <IconMonitor className="h-4 w-4" />
                  ) : opt.id === "light" ? (
                    <IconSun className="h-4 w-4" />
                  ) : (
                    <IconMoon className="h-4 w-4" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-[var(--ink)]">
                    {t(opt.labelKey)}
                  </span>
                  {opt.id === "system" && (
                    <span className="mt-0.5 block truncate text-xs text-[var(--ink-muted)]">
                      {t("theme.systemHint", { mode: osModeLabel })}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="mb-2.5 block text-[13px] font-medium text-[var(--ink)]">
          {t("theme.presetLabel")}
        </span>
        <div
          role="radiogroup"
          aria-label={t("theme.presetLabel")}
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
        >
          {THEME_PRESETS.map((p) => {
            const selected = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setPreset(p.id)}
                className={`flex cursor-pointer flex-col gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]/35 ring-1 ring-[var(--accent)]/25"
                    : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                }`}
              >
                <ThemePreviewMini swatch={p.preview[resolvedMode]} />
                <div className="min-w-0 px-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--ink)]">
                      {t(p.nameKey)}
                    </span>
                    {selected && (
                      <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-medium text-[var(--accent-on)]">
                        <IconCheck className="h-3 w-3" />
                        <span>{t("theme.active")}</span>
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {t(p.descKey)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-[var(--ink-muted)]">{t("theme.localHint")}</p>
    </div>
  );
}
