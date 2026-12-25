import { type FormEvent, useEffect, useMemo, useState } from "react";
import type { CustomRule, RuleAction, RuleKind, RoutingSettings, Settings } from "./api";
import { useI18n } from "./i18n";
import { IconPlus, IconTrash } from "./Icons";
import { SettingsForm, SettingsLoading, useSettings } from "./settings";
import { Button, Field, Input, Panel, Select, Toggle } from "./ui";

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

/** This tab owns the routing slice plus the global node filters. */
type RoutingDraft = Pick<Settings, "routing" | "include_regex" | "exclude_regex">;

function toDraft(settings: Settings): RoutingDraft {
  return {
    routing: settings.routing,
    include_regex: settings.include_regex,
    exclude_regex: settings.exclude_regex,
  };
}

export function RoutingPage() {
  const { t } = useI18n();
  const { data, loadError, busy, error, saved, save } = useSettings();
  // Local draft: edits stay here until saved; the shared cache only holds server state.
  const [draft, setDraft] = useState<RoutingDraft | null>(null);

  useEffect(() => {
    if (data && draft === null) setDraft(toDraft(data));
  }, [data, draft]);

  const isDirty = useMemo(() => {
    if (!draft || !data) return false;
    return JSON.stringify(draft) !== JSON.stringify(toDraft(data));
  }, [draft, data]);

  if (!draft) {
    return <SettingsLoading title={t("tab.routing")} error={loadError} />;
  }

  const rt = draft.routing;
  const setRt = (patch: Partial<RoutingSettings>) =>
    setDraft({ ...draft, routing: { ...rt, ...patch } });

  function setRule(i: number, patch: Partial<CustomRule>) {
    const rules = rt.custom_rules.map((r, j) => (j === i ? { ...r, ...patch } : r));
    setRt({ custom_rules: rules });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!data) return;
    // PUT replaces the whole document, so keep the Tailscale slice from the latest server copy.
    const savedSettings = await save({ ...data, ...draft });
    if (savedSettings) setDraft(toDraft(savedSettings));
  }

  return (
    <SettingsForm
      title={t("tab.routing")}
      idleHint={t("settings.routingDesc")}
      isDirty={isDirty}
      busy={busy}
      error={error}
      saved={saved}
      onSubmit={submit}
    >
      {/* Section 1: Routing profile */}
      <section className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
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

      {/* Section 2: Custom rules */}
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

      {/* Section 3: Global node filters */}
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
                value={draft.include_regex}
                onChange={(e) => setDraft({ ...draft, include_regex: e.target.value })}
                placeholder="^(HK|JP|SG|US)"
              />
            </Field>
            <Field label={t("settings.globalExclude")} hint={t("settings.globalExcludeHint")}>
              <Input
                mono
                value={draft.exclude_regex}
                onChange={(e) => setDraft({ ...draft, exclude_regex: e.target.value })}
                placeholder="到期|剩余流量"
              />
            </Field>
          </div>
        </Panel>
      </section>
    </SettingsForm>
  );
}
