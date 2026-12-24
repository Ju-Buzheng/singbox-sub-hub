import { type FormEvent, useEffect, useState } from "react";
import { api, type CustomRule, type RuleAction, type RuleKind, type Settings } from "./api";
import { setData, useData } from "./data";
import { useI18n } from "./i18n";
import { Button, Card, ErrorText, Field, Input, Loading, Select, Toggle } from "./ui";

const RULE_ACTIONS: { value: RuleAction; label: "settings.rule.proxy" | "settings.rule.direct" | "settings.rule.reject" }[] = [
  { value: "proxy", label: "settings.rule.proxy" },
  { value: "direct", label: "settings.rule.direct" },
  { value: "reject", label: "settings.rule.reject" },
];

export function SettingsPage() {
  const { t } = useI18n();
  const { data, error: loadError } = useData<Settings>("settings", "/api/settings");
  // Local draft: edits stay here until saved; the shared cache only holds server state.
  const [settings, setSettings] = useState<Settings | null>(null);
  const [subnets, setSubnets] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data && settings === null) {
      setSettings(data);
      setSubnets(data.tailscale.subnets.join(", "));
    }
  }, [data, settings]);

  if (!settings) {
    return <Card>{loadError ? <ErrorText>{loadError}</ErrorText> : <Loading rows={4} />}</Card>;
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
      setData("settings", savedSettings);
      setSettings(savedSettings);
      setSubnets(savedSettings.tailscale.subnets.join(", "));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("settings.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card title={t("settings.tsTitle")}>
        <div className="space-y-3">
          <Toggle checked={ts.enabled} onChange={(v) => setTs({ enabled: v })} label={t("settings.tsEnable")} />
          {ts.enabled && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("settings.hostname")} hint={t("settings.hostnameHint")}>
                  <Input value={ts.hostname} onChange={(e) => setTs({ hostname: e.target.value })} />
                </Field>
                <Field label={t("settings.magicdns")} hint={t("settings.magicdnsHint")}>
                  <Input value={ts.magicdns_suffix} onChange={(e) => setTs({ magicdns_suffix: e.target.value })} placeholder="ts.net" />
                </Field>
                <Field label={t("settings.exitNode")} hint={t("settings.exitNodeHint")}>
                  <Input value={ts.exit_node} onChange={(e) => setTs({ exit_node: e.target.value })} />
                </Field>
                <Field label={t("settings.controlUrl")} hint={t("settings.controlUrlHint")}>
                  <Input value={ts.control_url} onChange={(e) => setTs({ control_url: e.target.value })} placeholder="https://headscale.example.com" />
                </Field>
                <div className="sm:col-span-2">
                  <Field label={t("settings.subnets")} hint={t("settings.subnetsHint")}>
                    <Input value={subnets} onChange={(e) => setSubnets(e.target.value)} placeholder="192.168.50.0/24, 10.10.0.0/16" />
                  </Field>
                </div>
              </div>
              <div className="flex flex-wrap gap-4">
                <Toggle checked={ts.accept_routes} onChange={(v) => setTs({ accept_routes: v })} label={t("settings.acceptRoutes")} />
                <Toggle checked={ts.exit_node_allow_lan_access} onChange={(v) => setTs({ exit_node_allow_lan_access: v })} label={t("settings.lanAccess")} />
                <Toggle checked={ts.ephemeral} onChange={(v) => setTs({ ephemeral: v })} label={t("settings.ephemeral")} />
              </div>
              <Field label={t("settings.authKey")} hint={t("settings.authKeyHint")}>
                <Input value={ts.auth_key} onChange={(e) => setTs({ auth_key: e.target.value })} placeholder="tskey-auth-…" />
              </Field>
              {ts.auth_key.trim() !== "" && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
                  {t("settings.authKeyWarn")}
                </p>
              )}
            </>
          )}
        </div>
      </Card>

      <Card title={t("settings.routingTitle")}>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("settings.mode")}>
              <Select value={rt.mode} onChange={(e) => setRt({ mode: e.target.value === "global" ? "global" : "cn_direct" })}>
                <option value="cn_direct">{t("settings.modeCn")}</option>
                <option value="global">{t("settings.modeGlobal")}</option>
              </Select>
            </Field>
            <div className="flex flex-col justify-end gap-2 pb-1">
              <Toggle checked={rt.block_ads} onChange={(v) => setRt({ block_ads: v })} label={t("settings.blockAds")} />
              <Toggle checked={rt.block_quic} onChange={(v) => setRt({ block_quic: v })} label={t("settings.blockQuic")} />
              <Toggle checked={rt.fakeip} onChange={(v) => setRt({ fakeip: v })} label={t("settings.fakeip")} />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{t("settings.customRules")}</span>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRt({ custom_rules: [...rt.custom_rules, { kind: "domain_suffix", values: [], action: "proxy" }] })}
              >
                {t("settings.addRule")}
              </Button>
            </div>
            {rt.custom_rules.length === 0 && <p className="text-xs text-zinc-400">{t("settings.noRules")}</p>}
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
                      {RULE_ACTIONS.map((a) => (
                        <option key={a.value} value={a.value}>{t(a.label)}</option>
                      ))}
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
            <Field label={t("settings.globalInclude")} hint={t("settings.globalIncludeHint")}>
              <Input value={settings.include_regex} onChange={(e) => setSettings({ ...settings, include_regex: e.target.value })} />
            </Field>
            <Field label={t("settings.globalExclude")}>
              <Input value={settings.exclude_regex} onChange={(e) => setSettings({ ...settings, exclude_regex: e.target.value })} />
            </Field>
          </div>
        </div>
      </Card>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy}>{busy ? t("settings.saving") : t("settings.save")}</Button>
        {saved && <span className="text-sm text-emerald-600 dark:text-emerald-400">{t("settings.saved")}</span>}
        <ErrorText>{error}</ErrorText>
      </div>
    </form>
  );
}
