import { type FormEvent, useEffect, useMemo, useState } from "react";
import { api, type CustomRule, type RuleAction, type RuleKind, type Settings } from "./api";
import { setData, useData } from "./data";
import { useI18n } from "./i18n";
import { IconCheck, IconEye, IconEyeOff, IconPlus, IconTailscale, IconTrash } from "./Icons";
import {
  Alert,
  Badge,
  Button,
  ErrorText,
  Field,
  Input,
  Loading,
  PageHeader,
  Panel,
  Select,
  Toggle,
} from "./ui";

const RULE_ACTIONS: {
  value: RuleAction;
  label: "settings.rule.proxy" | "settings.rule.direct" | "settings.rule.reject";
}[] = [
  { value: "proxy", label: "settings.rule.proxy" },
  { value: "direct", label: "settings.rule.direct" },
  { value: "reject", label: "settings.rule.reject" },
];

const ACTION_SELECT_CLASS: Record<RuleAction, string> = {
  proxy: "border-[var(--accent)]/40 text-[var(--accent-ink)]",
  direct: "border-[var(--ok-border)] text-[var(--ok)]",
  reject: "border-[var(--danger-border)] text-[var(--danger)]",
};

function normalizeSubnets(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function serializeSettings(s: Settings, subnetsRaw: string): string {
  return JSON.stringify({
    ...s,
    tailscale: {
      ...s.tailscale,
      subnets: normalizeSubnets(subnetsRaw),
    },
  });
}

export function SettingsPage() {
  const { t } = useI18n();
  const { data, error: loadError } = useData<Settings>("settings", "/api/settings");
  // Local draft: edits stay here until saved; the shared cache only holds server state.
  const [settings, setSettings] = useState<Settings | null>(null);
  const [subnets, setSubnets] = useState("");
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [showAuthKey, setShowAuthKey] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data && settings === null) {
      const subText = data.tailscale.subnets.join(", ");
      setSettings(data);
      setSubnets(subText);
      setSavedSnapshot(serializeSettings(data, subText));
    }
  }, [data, settings]);

  const isDirty = useMemo(() => {
    if (!settings) return false;
    return serializeSettings(settings, subnets) !== savedSnapshot;
  }, [settings, subnets, savedSnapshot]);

  if (!settings) {
    return (
      <div className="space-y-5">
        <PageHeader title={t("settings.title")} description={t("settings.subtitle")} />
        <Panel padding="none">
          {loadError ? <ErrorText className="m-5">{loadError}</ErrorText> : <Loading rows={4} />}
        </Panel>
      </div>
    );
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
          subnets: normalizeSubnets(subnets),
        },
      };
      const savedSettings = await api<Settings>("/api/settings", {
        method: "PUT",
        body: JSON.stringify(body),
      });
      setData("settings", savedSettings);
      const subText = savedSettings.tailscale.subnets.join(", ");
      setSettings(savedSettings);
      setSubnets(subText);
      setSavedSnapshot(serializeSettings(savedSettings, subText));
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("settings.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-8">
      <PageHeader
        title={t("settings.title")}
        description={t("settings.subtitle")}
        badge={isDirty ? <Badge kind="warn" dot>{t("settings.unsaved")}</Badge> : undefined}
        actions={
          <Button type="submit" disabled={busy}>
            {busy ? t("settings.saving") : t("settings.save")}
          </Button>
        }
      />

      {/* Section 1: Tailscale endpoint */}
      <section className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
        <div>
          <div className="flex items-center gap-2">
            <IconTailscale className="h-4 w-4 text-[var(--tailscale)]" />
            <h2 className="text-[15px] font-semibold text-[var(--ink)]">{t("settings.tsTitle")}</h2>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
            {t("settings.tsDesc")}
          </p>
          <div className="mt-3">
            {ts.enabled ? (
              <Badge kind="tailscale" dot>
                {t("settings.enabledBadge")}
              </Badge>
            ) : (
              <Badge kind="muted" dot>
                {t("settings.disabledBadge")}
              </Badge>
            )}
          </div>
        </div>

        <Panel padding="none">
          <div className="p-5">
            <Toggle
              checked={ts.enabled}
              onChange={(v) => setTs({ enabled: v })}
              label={t("settings.tsEnable")}
              description={t("settings.tsEnableDesc")}
            />
          </div>

          {ts.enabled && (
            <>
              <div className="grid gap-4 border-t border-[var(--border)] p-5 sm:grid-cols-2">
                <Field label={t("settings.hostname")} hint={t("settings.hostnameHint")}>
                  <Input
                    mono
                    value={ts.hostname}
                    onChange={(e) => setTs({ hostname: e.target.value })}
                    placeholder="sing-box"
                  />
                </Field>
                <Field label={t("settings.magicdns")} hint={t("settings.magicdnsHint")}>
                  <Input
                    mono
                    value={ts.magicdns_suffix}
                    onChange={(e) => setTs({ magicdns_suffix: e.target.value })}
                    placeholder="ts.net"
                  />
                </Field>
                <Field label={t("settings.exitNode")} hint={t("settings.exitNodeHint")}>
                  <Input
                    mono
                    value={ts.exit_node}
                    onChange={(e) => setTs({ exit_node: e.target.value })}
                  />
                </Field>
                <Field label={t("settings.controlUrl")} hint={t("settings.controlUrlHint")}>
                  <Input
                    mono
                    value={ts.control_url}
                    onChange={(e) => setTs({ control_url: e.target.value })}
                    placeholder="https://headscale.example.com"
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field label={t("settings.subnets")} hint={t("settings.subnetsHint")}>
                    <Input
                      mono
                      value={subnets}
                      onChange={(e) => setSubnets(e.target.value)}
                      placeholder="192.168.50.0/24, 10.10.0.0/16"
                    />
                  </Field>
                </div>
              </div>

              <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                <div className="px-5 py-3.5">
                  <Toggle
                    checked={ts.accept_routes}
                    onChange={(v) => setTs({ accept_routes: v })}
                    label={t("settings.acceptRoutes")}
                    description={t("settings.acceptRoutesDesc")}
                  />
                </div>
                <div className="px-5 py-3.5">
                  <Toggle
                    checked={ts.exit_node_allow_lan_access}
                    onChange={(v) => setTs({ exit_node_allow_lan_access: v })}
                    label={t("settings.lanAccess")}
                    description={t("settings.lanAccessDesc")}
                  />
                </div>
                <div className="px-5 py-3.5">
                  <Toggle
                    checked={ts.ephemeral}
                    onChange={(v) => setTs({ ephemeral: v })}
                    label={t("settings.ephemeral")}
                    description={t("settings.ephemeralDesc")}
                  />
                </div>
              </div>

              <div className="space-y-3 border-t border-[var(--border)] p-5">
                <Field label={t("settings.authKey")} hint={t("settings.authKeyHint")}>
                  <div className="relative">
                    <Input
                      mono
                      type={showAuthKey ? "text" : "password"}
                      value={ts.auth_key}
                      onChange={(e) => setTs({ auth_key: e.target.value })}
                      placeholder="tskey-auth-…"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAuthKey((v) => !v)}
                      aria-label={showAuthKey ? t("settings.hideKey") : t("settings.showKey")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    >
                      {showAuthKey ? <IconEyeOff className="h-4 w-4" /> : <IconEye className="h-4 w-4" />}
                    </button>
                  </div>
                </Field>
                {ts.auth_key.trim() !== "" && (
                  <Alert kind="warn">{t("settings.authKeyWarn")}</Alert>
                )}
              </div>
            </>
          )}
        </Panel>
      </section>

      {/* Section 2: Routing profile */}
      <section className="grid gap-5 border-t border-[var(--border)] pt-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--ink)]">{t("settings.routingTitle")}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
            {t("settings.routingDesc")}
          </p>
        </div>

        <Panel padding="none">
          <div className="p-5">
            <span className="mb-2.5 block text-[13px] font-medium text-[var(--ink)]">
              {t("settings.mode")}
            </span>
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t("settings.mode")}>
              {(
                [
                  {
                    value: "cn_direct" as const,
                    title: t("settings.modeCnTitle"),
                    desc: t("settings.modeCnDesc"),
                  },
                  {
                    value: "global" as const,
                    title: t("settings.modeGlobalTitle"),
                    desc: t("settings.modeGlobalDesc"),
                  },
                ]
              ).map((option) => {
                const selected = rt.mode === option.value;
                return (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]/55"
                        : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="routing-mode"
                      value={option.value}
                      checked={selected}
                      onChange={() => setRt({ mode: option.value })}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--accent)]"
                          : "border-[var(--border-strong)] bg-[var(--surface)]"
                      }`}
                    >
                      {selected && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-on)]" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[var(--ink)]">{option.title}</span>
                      <span className="mt-1 block text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {option.desc}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
            <div className="px-5 py-3.5">
              <Toggle
                checked={rt.block_ads}
                onChange={(v) => setRt({ block_ads: v })}
                label={t("settings.blockAds")}
                description={t("settings.blockAdsDesc")}
              />
            </div>
            <div className="px-5 py-3.5">
              <Toggle
                checked={rt.block_quic}
                onChange={(v) => setRt({ block_quic: v })}
                label={t("settings.blockQuic")}
                description={t("settings.blockQuicDesc")}
              />
            </div>
            <div className="px-5 py-3.5">
              <Toggle
                checked={rt.fakeip}
                onChange={(v) => setRt({ fakeip: v })}
                label={t("settings.fakeip")}
                description={t("settings.fakeipDesc")}
              />
            </div>
          </div>
        </Panel>
      </section>

      {/* Section 3: Custom rules */}
      <section className="grid gap-5 border-t border-[var(--border)] pt-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--ink)]">{t("settings.customRules")}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
            {t("settings.customRulesDesc")}
          </p>
        </div>

        <Panel
          padding="none"
          actions={
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setRt({
                  custom_rules: [
                    ...rt.custom_rules,
                    { kind: "domain_suffix", values: [], action: "proxy" },
                  ],
                })
              }
            >
              <IconPlus className="h-3.5 w-3.5" />
              <span>{t("settings.addRule")}</span>
            </Button>
          }
          title={`${t("settings.customRules")} (${rt.custom_rules.length})`}
        >
          {rt.custom_rules.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-[var(--ink-muted)]">
              {t("settings.noRules")}
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {rt.custom_rules.map((r, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2.5 px-5 py-3">
                  <div className="w-40">
                    <Select
                      value={r.kind}
                      onChange={(e) => setRule(i, { kind: e.target.value as RuleKind })}
                    >
                      <option value="domain_suffix">domain_suffix</option>
                      <option value="domain_keyword">domain_keyword</option>
                      <option value="domain">domain (exact)</option>
                      <option value="ip_cidr">ip_cidr</option>
                    </Select>
                  </div>
                  <div className="min-w-48 flex-1">
                    <Input
                      mono
                      value={r.values.join(", ")}
                      onChange={(e) =>
                        setRule(i, {
                          values: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="example.com, corp.internal"
                    />
                  </div>
                  <div className="w-28">
                    <Select
                      value={r.action}
                      onChange={(e) => setRule(i, { action: e.target.value as RuleAction })}
                      className={`font-medium ${ACTION_SELECT_CLASS[r.action]}`}
                    >
                      {RULE_ACTIONS.map((a) => (
                        <option key={a.value} value={a.value}>
                          {t(a.label)}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button
                    size="sm"
                    variant="danger-ghost"
                    aria-label={t("settings.removeRule")}
                    onClick={() =>
                      setRt({ custom_rules: rt.custom_rules.filter((_, j) => j !== i) })
                    }
                  >
                    <IconTrash className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </section>

      {/* Section 4: Global node filters */}
      <section className="grid gap-5 border-t border-[var(--border)] pt-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--ink)]">{t("settings.filtersTitle")}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
            {t("settings.filtersDesc")}
          </p>
        </div>

        <Panel>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("settings.globalInclude")} hint={t("settings.globalIncludeHint")}>
              <Input
                mono
                value={settings.include_regex}
                onChange={(e) => setSettings({ ...settings, include_regex: e.target.value })}
                placeholder="^(HK|JP|SG|US)"
              />
            </Field>
            <Field label={t("settings.globalExclude")} hint={t("settings.globalExcludeHint")}>
              <Input
                mono
                value={settings.exclude_regex}
                onChange={(e) => setSettings({ ...settings, exclude_regex: e.target.value })}
                placeholder="到期|剩余流量"
              />
            </Field>
          </div>
        </Panel>
      </section>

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
              <span className="text-xs text-[var(--ink-muted)]">{t("settings.tsEnableDesc")}</span>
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
