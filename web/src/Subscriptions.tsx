import { type FormEvent, useState } from "react";
import { api, fmtTime, type Subscription } from "./api";
import { setData, useData } from "./data";
import { useI18n, type Key } from "./i18n";
import {
  IconChevronDown,
  IconChevronRight,
  IconEdit,
  IconFilter,
  IconLayers,
  IconPlus,
  IconRefresh,
  IconTrash,
} from "./Icons";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorText,
  Field,
  Input,
  Loading,
  MetricStrip,
  Modal,
  PageHeader,
  Panel,
  Textarea,
  Toggle,
} from "./ui";

interface FormState {
  id: number | null;
  name: string;
  url: string;
  enabled: boolean;
  user_agent: string;
  headers: string;
  include_regex: string;
  exclude_regex: string;
  interval_min: number;
}

const emptyForm: FormState = {
  id: null,
  name: "",
  url: "",
  enabled: true,
  user_agent: "",
  headers: "",
  include_regex: "",
  exclude_regex: "",
  interval_min: 60,
};

const STATUS_KINDS: Record<string, "ok" | "error" | "muted"> = {
  ok: "ok",
  error: "error",
};

function hasAdvancedValues(s: Subscription): boolean {
  return Boolean(
    s.user_agent?.trim() ||
      s.include_regex?.trim() ||
      s.exclude_regex?.trim() ||
      Object.keys(s.headers ?? {}).length > 0,
  );
}

export function Subscriptions() {
  const { t } = useI18n();
  const { data, error: loadError, reload } = useData<{ subscriptions: Subscription[] }>("subs", "/api/subscriptions");
  const subs = data?.subscriptions ?? [];
  const [form, setForm] = useState<FormState | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState<number | "all" | "form" | null>(null);

  function openAdd() {
    setForm({ ...emptyForm });
    setAdvancedOpen(false);
    setFormError("");
  }

  function edit(s: Subscription) {
    setForm({
      id: s.id,
      name: s.name,
      url: s.url,
      enabled: s.enabled,
      user_agent: s.user_agent,
      headers: Object.keys(s.headers ?? {}).length ? JSON.stringify(s.headers, null, 2) : "",
      include_regex: s.include_regex,
      exclude_regex: s.exclude_regex,
      interval_min: Math.max(1, Math.round(s.refresh_interval / 60)),
    });
    setAdvancedOpen(hasAdvancedValues(s));
    setFormError("");
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    let headers: unknown = {};
    if (form.headers.trim()) {
      try {
        headers = JSON.parse(form.headers);
      } catch {
        setFormError(t("subs.headersInvalid"));
        return;
      }
    }
    const body = {
      name: form.name,
      url: form.url,
      enabled: form.enabled,
      user_agent: form.user_agent,
      headers,
      include_regex: form.include_regex,
      exclude_regex: form.exclude_regex,
      refresh_interval: Math.max(60, form.interval_min * 60),
    };
    setBusy("form");
    setFormError("");
    try {
      if (form.id === null) {
        await api("/api/subscriptions", { method: "POST", body: JSON.stringify(body) });
      } else {
        await api(`/api/subscriptions/${form.id}`, { method: "PUT", body: JSON.stringify(body) });
      }
      setForm(null);
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t("subs.saveFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function refresh(id: number | "all") {
    setBusy(id);
    setError("");
    try {
      if (id === "all") {
        const data = await api<{
          errors?: { name: string; error: string }[];
          subscriptions: Subscription[];
        }>("/api/refresh-all", {
          method: "POST",
          body: "{}",
        });
        if (Array.isArray(data.errors) && data.errors.length > 0) {
          const detail = data.errors.map((item) => `${item.name}: ${item.error}`).join("; ");
          setError(t("subs.refreshPartialError", { detail }));
        }
        // The response already carries the fresh list; skip an extra round-trip.
        setData("subs", { subscriptions: data.subscriptions });
      } else {
        const data = await api<{ error?: string }>(`/api/subscriptions/${id}/refresh`, {
          method: "POST",
          body: "{}",
        });
        if (data.error) setError(data.error);
        await reload();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("subs.refreshFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function remove(s: Subscription) {
    if (!window.confirm(t("subs.confirmDelete", { name: s.name }))) return;
    try {
      await api(`/api/subscriptions/${s.id}`, { method: "DELETE" });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function toggle(s: Subscription) {
    try {
      await api(`/api/subscriptions/${s.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: s.name,
          url: s.url,
          enabled: !s.enabled,
          user_agent: s.user_agent,
          headers: s.headers,
          include_regex: s.include_regex,
          exclude_regex: s.exclude_regex,
          refresh_interval: s.refresh_interval,
        }),
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const enabledCount = subs.filter((s) => s.enabled).length;
  const totalNodes = subs.reduce((acc, s) => acc + (s.node_count || 0), 0);
  const errorCount = subs.filter((s) => s.last_status === "error").length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("subs.title")}
        description={t("subs.subtitle")}
        actions={
          <>
            <Button
              variant="secondary"
              disabled={busy !== null || subs.length === 0}
              onClick={() => refresh("all")}
            >
              <IconRefresh className={`h-4 w-4 ${busy === "all" ? "animate-spin" : ""}`} />
              <span>{busy === "all" ? t("subs.refreshing") : t("subs.refreshAll")}</span>
            </Button>
            <Button onClick={openAdd}>
              <IconPlus className="h-4 w-4" />
              <span>{t("subs.add")}</span>
            </Button>
          </>
        }
      />

      {subs.length > 0 && (
        <MetricStrip
          items={[
            { label: t("subs.statSources"), value: subs.length },
            { label: t("subs.statEnabled"), value: enabledCount, tone: enabledCount > 0 ? "ok" : "muted" },
            { label: t("subs.statNodes"), value: totalNodes },
            { label: t("subs.statErrors"), value: errorCount, tone: errorCount > 0 ? "error" : "muted" },
          ]}
        />
      )}

      <ErrorText>{error || loadError}</ErrorText>

      <Panel padding="none">
        {data === null && !loadError ? (
          <Loading />
        ) : data !== null && subs.length === 0 ? (
          <EmptyState
            icon={<IconLayers className="h-5 w-5" />}
            title={t("subs.emptyTitle")}
            description={t("subs.empty")}
            action={
              <Button onClick={openAdd}>
                <IconPlus className="h-4 w-4" />
                <span>{t("subs.add")}</span>
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {subs.map((s) => {
              const filtered = Boolean(s.include_regex.trim() || s.exclude_regex.trim());
              const intervalMin = Math.max(1, Math.round(s.refresh_interval / 60));
              const isRefreshing = busy === s.id || busy === "all";
              return (
                <li
                  key={s.id}
                  className={`flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-start ${
                    s.enabled ? "" : "bg-[var(--surface-subtle)]/35"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <div className="pt-0.5">
                      <Toggle
                        checked={s.enabled}
                        onChange={() => toggle(s)}
                        ariaLabel={`${t("subs.enabled")}: ${s.name}`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[15px] font-semibold ${
                            s.enabled ? "text-[var(--ink)]" : "text-[var(--ink-secondary)]"
                          }`}
                        >
                          {s.name}
                        </span>
                        <Badge kind={STATUS_KINDS[s.last_status] ?? "muted"} dot>
                          {t(`subs.status.${s.last_status}` as Key)}
                        </Badge>
                        {!s.enabled && <Badge kind="muted">{t("subs.disabledBadge")}</Badge>}
                        {filtered && (
                          <Badge kind="accent">
                            <IconFilter className="h-3 w-3" />
                            <span>{t("subs.filteredBadge")}</span>
                          </Badge>
                        )}
                      </div>

                      <div className="mt-1 truncate font-mono text-xs text-[var(--ink-muted)]" title={s.url}>
                        {s.url}
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-[var(--ink-secondary)]">
                        <span>{t("subs.nodeCount", { n: s.node_count })}</span>
                        <span>
                          {t("subs.lastSync", {
                            t: s.last_refresh_at ? fmtTime(s.last_refresh_at) : t("time.never"),
                          })}
                        </span>
                        <span>{t("subs.intervalBadge", { m: intervalMin })}</span>
                      </div>

                      {s.last_error && (
                        <Alert kind="error" className="mt-2.5">
                          {s.last_error}
                        </Alert>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-12 sm:pl-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy !== null}
                      onClick={() => refresh(s.id)}
                    >
                      <IconRefresh className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                      <span>{t("subs.refresh")}</span>
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => edit(s)}>
                      <IconEdit className="h-3.5 w-3.5" />
                      <span>{t("subs.edit")}</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="danger-ghost"
                      onClick={() => remove(s)}
                      aria-label={`${t("subs.delete")}: ${s.name}`}
                    >
                      <IconTrash className="h-3.5 w-3.5" />
                      <span className="sm:hidden">{t("subs.delete")}</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Modal
        open={form !== null}
        onClose={() => {
          if (busy !== "form") setForm(null);
        }}
        title={form?.id === null ? t("subs.addTitle") : t("subs.editTitle")}
        description={form?.id === null ? t("subs.addDesc") : t("subs.editDesc")}
        maxWidth="lg"
      >
        {form && (
          <form onSubmit={save} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("subs.name")}>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  autoFocus
                  placeholder="Just My Socks"
                />
              </Field>
              <Field label={t("subs.interval")}>
                <Input
                  type="number"
                  min={1}
                  value={form.interval_min}
                  onChange={(e) => setForm({ ...form, interval_min: Number(e.target.value) })}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label={t("subs.url")}>
                  <Input
                    mono
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                    required
                    placeholder="https://example.com/subscription"
                  />
                </Field>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]/40 px-4 py-3">
              <Toggle
                checked={form.enabled}
                onChange={(v) => setForm({ ...form, enabled: v })}
                label={t("subs.enabled")}
                description={t("subs.enabledDesc")}
              />
            </div>

            <div className="overflow-hidden rounded-lg border border-[var(--border)]">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 bg-[var(--surface-subtle)]/45 px-4 py-2.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
              >
                <div>
                  <span className="text-[13px] font-medium text-[var(--ink)]">{t("subs.advanced")}</span>
                  <span className="ml-2 text-xs text-[var(--ink-muted)]">{t("subs.advancedHint")}</span>
                </div>
                {advancedOpen ? (
                  <IconChevronDown className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                ) : (
                  <IconChevronRight className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                )}
              </button>

              {advancedOpen && (
                <div className="grid gap-4 border-t border-[var(--border)] p-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Field label={t("subs.ua")} hint={t("subs.uaHint")}>
                      <Input
                        mono
                        value={form.user_agent}
                        onChange={(e) => setForm({ ...form, user_agent: e.target.value })}
                        placeholder="clash.meta"
                      />
                    </Field>
                  </div>
                  <Field label={t("subs.include")} hint={t("subs.includeHint")}>
                    <Input
                      mono
                      value={form.include_regex}
                      onChange={(e) => setForm({ ...form, include_regex: e.target.value })}
                      placeholder="^(HK|JP|SG)"
                    />
                  </Field>
                  <Field label={t("subs.exclude")}>
                    <Input
                      mono
                      value={form.exclude_regex}
                      onChange={(e) => setForm({ ...form, exclude_regex: e.target.value })}
                      placeholder="倍率|过期"
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label={t("subs.headers")} hint={t("subs.headersHint")}>
                      <Textarea
                        mono
                        rows={3}
                        value={form.headers}
                        onChange={(e) => setForm({ ...form, headers: e.target.value })}
                        placeholder='{"Authorization": "Bearer …"}'
                      />
                    </Field>
                  </div>
                </div>
              )}
            </div>

            <ErrorText>{formError}</ErrorText>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
              <Button
                type="button"
                variant="secondary"
                disabled={busy === "form"}
                onClick={() => setForm(null)}
              >
                {t("subs.cancel")}
              </Button>
              <Button type="submit" disabled={busy === "form"}>
                {busy === "form" ? t("subs.saving") : t("subs.save")}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
