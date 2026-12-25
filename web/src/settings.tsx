// Shared plumbing for the Tailscale and Routing tabs.
//
// Both tabs read the same `/api/settings` document but edit different slices of it.
// Saving still sends the whole document, so each tab merges its own slice over the
// latest cached copy instead of overwriting the fields owned by the other tab.

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { api, type Settings } from "./api";
import { setData, useData } from "./data";
import { useI18n } from "./i18n";
import { IconCheck } from "./Icons";
import { Badge, Button, ErrorText, Loading, PageHeader, Panel } from "./ui";

export function useSettings() {
  const { t } = useI18n();
  const { data, error: loadError } = useData<Settings>("settings", "/api/settings");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(savedTimer.current), []);

  /** Persist the full document; resolves to the server copy, or null when the save failed. */
  async function save(body: Settings): Promise<Settings | null> {
    setBusy(true);
    setError("");
    setSaved(false);
    window.clearTimeout(savedTimer.current);
    try {
      const savedSettings = await api<Settings>("/api/settings", {
        method: "PUT",
        body: JSON.stringify(body),
      });
      setData("settings", savedSettings);
      setSaved(true);
      savedTimer.current = window.setTimeout(() => setSaved(false), 2500);
      return savedSettings;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("settings.saveFailed"));
      return null;
    } finally {
      setBusy(false);
    }
  }

  return { data, loadError, busy, error, saved, save };
}

export function SettingsLoading({ title, error }: { title: string; error: string }) {
  return (
    <div className="space-y-5">
      <PageHeader title={title} />
      <Panel padding="none">
        {error ? <ErrorText className="m-5">{error}</ErrorText> : <Loading rows={4} />}
      </Panel>
    </div>
  );
}

export function SettingsForm({
  title,
  idleHint,
  isDirty,
  busy,
  error,
  saved,
  onSubmit,
  children,
}: {
  title: string;
  idleHint: string;
  isDirty: boolean;
  busy: boolean;
  error: string;
  saved: boolean;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <form onSubmit={onSubmit} className="space-y-8">
      <PageHeader
        title={title}
        badge={isDirty ? <Badge kind="warn" dot>{t("settings.unsaved")}</Badge> : undefined}
        actions={
          <Button type="submit" disabled={busy}>
            {busy ? t("settings.saving") : t("settings.save")}
          </Button>
        }
      />

      {children}

      {/* Sticky bottom save bar */}
      <div className="sticky bottom-3 z-20 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-4 py-3 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 text-sm">
            {error ? (
              <ErrorText>{error}</ErrorText>
            ) : saved ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ok)]">
                <IconCheck className="h-4 w-4" />
                <span>{t("settings.saved")}</span>
              </span>
            ) : isDirty ? (
              <span className="inline-flex items-center gap-2 text-[var(--warn)]">
                <span className="h-2 w-2 rounded-full bg-[var(--warn)]" />
                <span className="font-medium">{t("settings.unsaved")}</span>
              </span>
            ) : (
              <span className="text-xs text-[var(--ink-muted)]">{idleHint}</span>
            )}
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? t("settings.saving") : t("settings.save")}
          </Button>
        </div>
      </div>
    </form>
  );
}
