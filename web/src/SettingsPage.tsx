import { type FormEvent, useEffect, useState } from "react";
import { api, type CustomRule, type RuleAction, type RuleKind, type Settings } from "./api";
import { Button, Card, ErrorText, Field, Input, Select, Toggle } from "./ui";

export function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [subnets, setSubnets] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Settings>("/api/settings")
      .then((s) => {
        setSettings(s);
        setSubnets(s.tailscale.subnets.join(", "));
      })
      .catch((e) => setError(String(e)));
  }, []);

  if (!settings) {
    return <Card><ErrorText>{error || "Loading…"}</ErrorText></Card>;
  }

  const ts = settings.tailscale;
  const rt = settings.routing;
  const setTs = (patch: Partial<Settings["tailscale"]>) =>
    setSettings({ ...settings, tailscale: { ...ts, ...patch } });
  const setRt = (patch: Partial<Settings["routing"]>) =>
    setSettings({ ...settings, routing: { ...rt, ...patch } });

  function setRule(i: number, patch: Partial<CustomRule>) {
    const rules = rt.custom_rules.map((r, j) => (j === i ? { ...r, ...patch } : r));
    setRt({ custom_rules: rules });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const body: Settings = {
        ...settings!,
        tailscale: {
          ...ts,
          subnets: subnets.split(",").map((s) => s.trim()).filter(Boolean),
        },
      };
      const savedSettings = await api<Settings>("/api/settings", { method: "PUT", body: JSON.stringify(body) });
      setSettings(savedSettings);
      setSubnets(savedSettings.tailscale.subnets.join(", "));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card title="Tailscale endpoint (sing-box 1.12+)">
        <div className="space-y-3">
          <Toggle checked={ts.enabled} onChange={(v) => setTs({ enabled: v })} label="Enable native Tailscale endpoint" />
          {ts.enabled && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Hostname" hint="Node name shown in your tailnet">
                  <Input value={ts.hostname} onChange={(e) => setTs({ hostname: e.target.value })} />
                </Field>
                <Field label="MagicDNS suffix" hint="DNS + routing for this suffix go to Tailscale">
                  <Input value={ts.magicdns_suffix} onChange={(e) => setTs({ magicdns_suffix: e.target.value })} placeholder="ts.net" />
                </Field>
                <Field label="Exit node (name or IP)" hint="Empty = no exit node">
                  <Input value={ts.exit_node} onChange={(e) => setTs({ exit_node: e.target.value })} />
                </Field>
                <Field label="Control URL (Headscale)" hint="Empty = official Tailscale control plane">
                  <Input value={ts.control_url} onChange={(e) => setTs({ control_url: e.target.value })} placeholder="https://headscale.example.com" />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Extra tailnet subnets (CIDRs, comma-separated)" hint="100.64.0.0/10 is always routed to Tailscale">
                    <Input value={subnets} onChange={(e) => setSubnets(e.target.value)} placeholder="192.168.50.0/24, 10.10.0.0/16" />
                  </Field>
                </div>
              </div>
              <div className="flex flex-wrap gap-4">
                <Toggle checked={ts.accept_routes} onChange={(v) => setTs({ accept_routes: v })} label="Accept advertised routes" />
                <Toggle checked={ts.exit_node_allow_lan_access} onChange={(v) => setTs({ exit_node_allow_lan_access: v })} label="Exit node: allow LAN access" />
                <Toggle checked={ts.ephemeral} onChange={(v) => setTs({ ephemeral: v })} label="Ephemeral node" />
              </div>
              <Field label="Auth key (optional — NOT recommended)" hint="Leave empty: SFA will show an interactive Tailscale login URL on first connect.">
                <Input value={ts.auth_key} onChange={(e) => setTs({ auth_key: e.target.value })} placeholder="tskey-auth-…" />
              </Field>
              {ts.auth_key.trim() !== "" && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
                  ⚠ An auth key embedded in the subscription JSON is visible to <strong>everyone who holds any subscription URL</strong>.
                  Anyone with it can join your tailnet. Prefer interactive login, or use a single-use, ephemeral, pre-approved key and rotate it after enrollment.
                </p>
              )}
            </>
          )}
        </div>
      </Card>

      <Card title="Routing profile">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mode">
              <Select value={rt.mode} onChange={(e) => setRt({ mode: e.target.value === "global" ? "global" : "cn_direct" })}>
                <option value="cn_direct">CN direct — CN domains/IPs direct, rest proxied</option>
                <option value="global">Global — everything proxied (LAN/tailnet still direct)</option>
              </Select>
            </Field>
            <div className="flex flex-col justify-end gap-2 pb-1">
              <Toggle checked={rt.block_ads} onChange={(v) => setRt({ block_ads: v })} label="Block ads (geosite ads rule-set)" />
              <Toggle checked={rt.block_quic} onChange={(v) => setRt({ block_quic: v })} label="Block QUIC (UDP/443)" />
              <Toggle checked={rt.fakeip} onChange={(v) => setRt({ fakeip: v })} label="Fake-IP DNS for proxied queries" />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Custom rules (evaluated before the CN/global fallback)</span>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRt({ custom_rules: [...rt.custom_rules, { kind: "domain_suffix", values: [], action: "proxy" }] })}
              >
                Add rule
              </Button>
            </div>
            {rt.custom_rules.length === 0 && <p className="text-xs text-zinc-400">No custom rules.</p>}
            <div className="space-y-2">
              {rt.custom_rules.map((r, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <div className="w-40">
                    <Select value={r.kind} onChange={(e) => setRule(i, { kind: e.target.value as RuleKind })}>
                      <option value="domain_suffix">domain_suffix</option>
                      <option value="domain_keyword">domain_keyword</option>
                      <option value="domain">domain (exact)</option>
                      <option value="ip_cidr">ip_cidr</option>
                    </Select>
                  </div>
                  <div className="min-w-48 flex-1">
                    <Input
                      value={r.values.join(", ")}
                      onChange={(e) => setRule(i, { values: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
                      placeholder="example.com, corp.internal"
                    />
                  </div>
                  <div className="w-28">
                    <Select value={r.action} onChange={(e) => setRule(i, { action: e.target.value as RuleAction })}>
                      <option value="proxy">proxy</option>
                      <option value="direct">direct</option>
                      <option value="reject">reject</option>
                    </Select>
                  </div>
                  <Button type="button" variant="danger" onClick={() => setRt({ custom_rules: rt.custom_rules.filter((_, j) => j !== i) })}>
                    ✕
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Global include regex (node name)" hint="Applied across all subscriptions">
              <Input value={settings.include_regex} onChange={(e) => setSettings({ ...settings, include_regex: e.target.value })} />
            </Field>
            <Field label="Global exclude regex (node name)">
              <Input value={settings.exclude_regex} onChange={(e) => setSettings({ ...settings, exclude_regex: e.target.value })} />
            </Field>
          </div>
        </div>
      </Card>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save settings"}</Button>
        {saved && <span className="text-sm text-emerald-600 dark:text-emerald-400">Saved ✓</span>}
        <ErrorText>{error}</ErrorText>
      </div>
    </form>
  );
}