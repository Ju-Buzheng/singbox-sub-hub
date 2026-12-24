import { type FormEvent, useCallback, useEffect, useState } from "react";
import { api, fmtTime, type Subscription } from "./api";
import { Badge, Button, Card, ErrorText, Field, Input, Toggle } from "./ui";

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

export function Subscriptions() {
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | "all" | "form" | null>(null);

  const load = useCallback(async () => {
    const data = await api<{ subscriptions: Subscription[] }>("/api/subscriptions");
    setSubs(data.subscriptions);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(String(e)));
  }, [load]);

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
        setError("Headers must be valid JSON, e.g. {\"X-Token\": \"abc\"}");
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
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(null);
    }
  }

  async function refresh(id: number | "all") {
    setBusy(id);
    setError("");
    try {
      const data = await api<{ error?: string }>(
        id === "all" ? "/api/refresh-all" : `/api/subscriptions/${id}/refresh`,
        { method: "POST", body: "{}" },
      );
      if (data.error) setError(data.error);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed");
    } finally {
      setBusy(null);
    }
  }

  async function remove(s: Subscription) {
    if (!window.confirm(`Delete subscription "${s.name}" and its cached nodes?`)) return;
    await api(`/api/subscriptions/${s.id}`, { method: "DELETE" });
    await load();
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
    await load();
  }

  return (
    <div className="space-y-4">
      <Card
        title="Upstream subscriptions"
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" disabled={busy !== null} onClick={() => refresh("all")}>
              {busy === "all" ? "Refreshing…" : "Refresh all"}
            </Button>
            <Button onClick={() => { setForm({ ...emptyForm }); setError(""); }}>Add subscription</Button>
          </div>
        }
      >
        <ErrorText>{error}</ErrorText>
        {subs.length === 0 && (
          <p className="py-6 text-center text-sm text-zinc-500">No subscriptions yet. Add a Just My Socks, URI-list or Clash YAML subscription URL.</p>
        )}
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {subs.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
              <Toggle checked={s.enabled} onChange={() => toggle(s)} label="" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{s.name}</span>
                  <Badge kind={s.last_status === "ok" ? "ok" : s.last_status === "error" ? "error" : "muted"}>
                    {s.last_status}
                  </Badge>
                  <span className="text-xs text-zinc-500">{s.node_count} nodes · last sync {fmtTime(s.last_refresh_at)}</span>
                </div>
                <div className="truncate text-xs text-zinc-400 dark:text-zinc-500">{s.url}</div>
                {s.last_error && <div className="mt-1 text-xs text-red-600 dark:text-red-400">{s.last_error}</div>}
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={busy !== null} onClick={() => refresh(s.id)}>
                  {busy === s.id ? "…" : "Refresh"}
                </Button>
                <Button variant="secondary" onClick={() => edit(s)}>Edit</Button>
                <Button variant="danger" onClick={() => remove(s)}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {form && (
        <Card title={form.id === null ? "Add subscription" : `Edit: ${form.name}`}>
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Just My Socks" />
            </Field>
            <Field label="Subscription URL">
              <Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} required placeholder="https://…" />
            </Field>
            <Field label="Custom User-Agent" hint="Empty = server default (clash.meta)">
              <Input value={form.user_agent} onChange={(e) => setForm({ ...form, user_agent: e.target.value })} />
            </Field>
            <Field label="Refresh interval (minutes)">
              <Input type="number" min={1} value={form.interval_min} onChange={(e) => setForm({ ...form, interval_min: Number(e.target.value) })} />
            </Field>
            <Field label="Include regex (node name)" hint="Only keep matching nodes; empty = keep all">
              <Input value={form.include_regex} onChange={(e) => setForm({ ...form, include_regex: e.target.value })} placeholder="^(HK|JP)" />
            </Field>
            <Field label="Exclude regex (node name)">
              <Input value={form.exclude_regex} onChange={(e) => setForm({ ...form, exclude_regex: e.target.value })} placeholder="倍率|过期" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Extra headers (JSON object)" hint='e.g. {"Authorization": "Bearer …"}'>
                <textarea
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-900"
                  rows={2}
                  value={form.headers}
                  onChange={(e) => setForm({ ...form, headers: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex items-center gap-4 sm:col-span-2">
              <Toggle checked={form.enabled} onChange={(v) => setForm({ ...form, enabled: v })} label="Enabled" />
              <div className="ml-auto flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
                <Button type="submit" disabled={busy === "form"}>{busy === "form" ? "Saving…" : "Save"}</Button>
              </div>
            </div>
            <div className="sm:col-span-2"><ErrorText>{error}</ErrorText></div>
          </form>
        </Card>
      )}
    </div>
  );
}