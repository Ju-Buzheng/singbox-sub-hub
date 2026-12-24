import { type FormEvent, useState } from "react";
import { api, fmtTime, type Subscription } from "./api";
import { setData, useData } from "./data";
import { useI18n, type Key } from "./i18n";
import { Badge, Button, Card, ErrorText, Field, Input, Loading, Toggle } from "./ui";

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

export function Subscriptions() {
  const { t } = useI18n();
  const { data, error: loadError, reload } = useData<{ subscriptions: Subscription[] }>("subs", "/api/subscriptions");
  const subs = data?.subscriptions ?? [];
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | "all" | "form" | null>(null);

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
    setError("");
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    let headers: unknown = {};
    if (form.headers.trim()) {
      try {
        headers = JSON.parse(form.headers);
      } catch {
        setError(t("subs.headersInvalid"));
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
    setError("");
    try {
      if (form.id === null) {
        await api("/api/subscriptions", { method: "POST", body: JSON.stringify(body) });
      } else {
        await api(`/api/subscriptions/${form.id}`, { method: "PUT", body: JSON.stringify(body) });
      }
      setForm(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("subs.saveFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function refresh(id: number | "all") {
    setBusy(id);
    setError("");
    try {
      if (id === "all") {
        const data = await api<{ errors?: { name: string; error: string }[]; subscriptions: Subscription[] }>(
          "/api/refresh-all",
          { method: "POST", body: "{}" },
        );
        if (data.errors?.length) setError(data.errors.map((e) => `${e.name}: ${e.error}`).join("; "));
        // The response already carries the fresh list; skip an extra round-trip.
        setData("subs", { subscriptions: data.subscriptions });
      } else {
        const data = await api<{ error?: string }>(`/api/subscriptions/${id}/refresh`, { method: "POST", body: "{}" });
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
    await api(`/api/subscriptions/${s.id}`, { method: "DELETE" });
    await reload();
  }

  async function toggle(s: Subscription) {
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
  }

  return (
    <div className="space-y-4">
      <Card
        title={t("subs.title")}
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" disabled={busy !== null} onClick={() => refresh("all")}>
              {busy === "all" ? t("subs.refreshing") : t("subs.refreshAll")}
            </Button>
            <Button onClick={() => { setForm({ ...emptyForm }); setError(""); }}>{t("subs.add")}</Button>
          </div>
        }
      >
        <ErrorText>{error || loadError}</ErrorText>
        {data === null && !loadError && <Loading />}
        {data !== null && subs.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">{t("subs.empty")}</p>}
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {subs.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
              <Toggle checked={s.enabled} onChange={() => toggle(s)} label="" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{s.name}</span>
                  <Badge kind={STATUS_KINDS[s.last_status] ?? "muted"}>
                    {t(`subs.status.${s.last_status}` as Key)}
                  </Badge>
                  <span className="text-xs text-zinc-500">
                    {t("subs.nodes", { n: s.node_count, t: s.last_refresh_at ? fmtTime(s.last_refresh_at) : t("time.never") })}
                  </span>
                </div>
                <div className="truncate text-xs text-zinc-400 dark:text-zinc-500">{s.url}</div>
                {s.last_error && <div className="mt-1 text-xs text-red-600 dark:text-red-400">{s.last_error}</div>}
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={busy !== null} onClick={() => refresh(s.id)}>
                  {busy === s.id ? "…" : t("subs.refresh")}
                </Button>
                <Button variant="secondary" onClick={() => edit(s)}>{t("subs.edit")}</Button>
                <Button variant="danger" onClick={() => remove(s)}>{t("subs.delete")}</Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {form && (
        <Card title={form.id === null ? t("subs.addTitle") : t("subs.editTitle", { name: form.name })}>
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            <Field label={t("subs.name")}>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Just My Socks" />
            </Field>
            <Field label={t("subs.url")}>
              <Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} required placeholder="https://…" />
            </Field>
            <Field label={t("subs.ua")} hint={t("subs.uaHint")}>
              <Input value={form.user_agent} onChange={(e) => setForm({ ...form, user_agent: e.target.value })} />
            </Field>
            <Field label={t("subs.interval")}>
              <Input type="number" min={1} value={form.interval_min} onChange={(e) => setForm({ ...form, interval_min: Number(e.target.value) })} />
            </Field>
            <Field label={t("subs.include")} hint={t("subs.includeHint")}>
              <Input value={form.include_regex} onChange={(e) => setForm({ ...form, include_regex: e.target.value })} placeholder="^(HK|JP)" />
            </Field>
            <Field label={t("subs.exclude")}>
              <Input value={form.exclude_regex} onChange={(e) => setForm({ ...form, exclude_regex: e.target.value })} placeholder="倍率|过期" />
            </Field>
            <div className="sm:col-span-2">
              <Field label={t("subs.headers")} hint={t("subs.headersHint")}>
                <textarea
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-900"
                  rows={2}
                  value={form.headers}
                  onChange={(e) => setForm({ ...form, headers: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex items-center gap-4 sm:col-span-2">
              <Toggle checked={form.enabled} onChange={(v) => setForm({ ...form, enabled: v })} label={t("subs.enabled")} />
              <div className="ml-auto flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setForm(null)}>{t("subs.cancel")}</Button>
                <Button type="submit" disabled={busy === "form"}>{busy === "form" ? t("subs.saving") : t("subs.save")}</Button>
              </div>
            </div>
            <div className="sm:col-span-2"><ErrorText>{error}</ErrorText></div>
          </form>
        </Card>
      )}
    </div>
  );
}