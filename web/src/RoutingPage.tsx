import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { CustomRule, RuleAction, RuleKind, RoutingSettings, Settings } from "./api";
import { useI18n, type Key } from "./i18n";
import {
  IconArrowDown,
  IconArrowUp,
  IconEdit,
  IconPlus,
  IconRoute,
  IconTrash,
} from "./Icons";
import { SettingsForm, SettingsLoading, useSettings } from "./settings";
import {
  Badge,
  Button,
  EmptyState,
  ErrorText,
  Field,
  Input,
  Modal,
  Panel,
  Select,
  Textarea,
  Toggle,
} from "./ui";

const RULE_ACTIONS: {
  value: RuleAction;
  label: Key;
  desc: Key;
  badgeKind: "ok" | "accent" | "error";
}[] = [
  {
    value: "direct",
    label: "settings.rule.direct",
    desc: "settings.ruleActionDirectDesc",
    badgeKind: "ok",
  },
  {
    value: "proxy",
    label: "settings.rule.proxy",
    desc: "settings.ruleActionProxyDesc",
    badgeKind: "accent",
  },
  {
    value: "reject",
    label: "settings.rule.reject",
    desc: "settings.ruleActionRejectDesc",
    badgeKind: "error",
  },
];

const ACTION_META: Record<RuleAction, { label: Key; badgeKind: "ok" | "accent" | "error" }> = {
  direct: { label: "settings.rule.direct", badgeKind: "ok" },
  proxy: { label: "settings.rule.proxy", badgeKind: "accent" },
  reject: { label: "settings.rule.reject", badgeKind: "error" },
};

const RULE_KINDS: { value: RuleKind; label: Key }[] = [
  { value: "domain_suffix", label: "settings.kind.domain_suffix" },
  { value: "domain_keyword", label: "settings.kind.domain_keyword" },
  { value: "domain", label: "settings.kind.domain" },
  { value: "ip_cidr", label: "settings.kind.ip_cidr" },
];

const KIND_LABEL: Record<RuleKind, Key> = {
  domain_suffix: "settings.kind.domain_suffix",
  domain_keyword: "settings.kind.domain_keyword",
  domain: "settings.kind.domain",
  ip_cidr: "settings.kind.ip_cidr",
};

/** This tab owns the routing slice plus the global node filters. */
type RoutingDraft = Pick<Settings, "routing" | "include_regex" | "exclude_regex">;

interface RuleEditorState {
  /** null = adding a new rule, number = editing existing rule index. */
  index: number | null;
  kind: RuleKind;
  action: RuleAction;
  rawValues: string;
}

interface PipelineStage {
  key: string;
  title: string;
  detail: ReactNode;
  badgeLabel: string;
  badgeKind: "ok" | "accent" | "error" | "tailscale" | "muted";
}

function toDraft(settings: Settings): RoutingDraft {
  return {
    routing: settings.routing,
    include_regex: settings.include_regex,
    exclude_regex: settings.exclude_regex,
  };
}

function parseValues(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,，;\n]+/)) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function isValidIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d+$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function isValidIpv6(ip: string): boolean {
  if (!/^[0-9a-fA-F:]+$/.test(ip)) return false;
  const halves = ip.split("::");
  if (halves.length > 2) return false;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const groups = [...left, ...right];
  if (groups.some((g) => g.length < 1 || g.length > 4)) return false;
  if (halves.length === 1) return left.length === 8;
  return left.length + right.length < 8;
}

function isValidCidr(raw: string): boolean {
  const parts = raw.split("/");
  if (parts.length !== 2) return false;
  const [ip, prefixRaw] = parts;
  if (!/^\d+$/.test(prefixRaw)) return false;
  const prefix = Number(prefixRaw);
  if (isValidIpv4(ip)) return prefix >= 0 && prefix <= 32;
  if (isValidIpv6(ip)) return prefix >= 0 && prefix <= 128;
  return false;
}

function ruleKey(r: CustomRule): string {
  const normalized = r.values.map((v) => v.trim()).filter(Boolean);
  return JSON.stringify({ kind: r.kind, action: r.action, values: normalized });
}

function dnsHintKey(rule: CustomRule, fakeip: boolean): Key {
  if (rule.kind === "ip_cidr") return "settings.ruleIpOnly";
  if (rule.action === "direct") return "settings.ruleDnsLocal";
  if (rule.action === "reject") return "settings.ruleDnsReject";
  return fakeip ? "settings.ruleDnsFakeip" : "settings.ruleDnsProxy";
}

export function RoutingPage() {
  const { t } = useI18n();
  const { data, loadError, busy, error, saved, save } = useSettings();
  // Local draft: edits stay here until saved; the shared cache only holds server state.
  const [draft, setDraft] = useState<RoutingDraft | null>(null);
  const prevServerRef = useRef<string | null>(null);
  const [editor, setEditor] = useState<RuleEditorState | null>(null);
  const [editorError, setEditorError] = useState("");

  useEffect(() => {
    if (!data) return;
    const nextServer = JSON.stringify(toDraft(data));
    if (draft === null) {
      prevServerRef.current = nextServer;
      setDraft(toDraft(data));
      return;
    }
    // Sync background revalidation updates only while the local draft matches the last server copy.
    if (
      prevServerRef.current !== null &&
      prevServerRef.current !== nextServer &&
      JSON.stringify(draft) === prevServerRef.current
    ) {
      setDraft(toDraft(data));
    }
    prevServerRef.current = nextServer;
  }, [data, draft]);

  const isDirty = useMemo(() => {
    if (!draft || !data) return false;
    return JSON.stringify(draft) !== JSON.stringify(toDraft(data));
  }, [draft, data]);

  const savedRuleKeys = useMemo(() => {
    return new Set((data?.routing.custom_rules ?? []).map(ruleKey));
  }, [data]);

  const parsedEditorValues = useMemo(
    () => (editor ? parseValues(editor.rawValues) : []),
    [editor],
  );

  if (!draft) {
    return <SettingsLoading title={t("tab.routing")} error={loadError} />;
  }

  const rt = draft.routing;
  const setRt = (patch: Partial<RoutingSettings>) =>
    setDraft({ ...draft, routing: { ...rt, ...patch } });

  function openAddRule() {
    setEditorError("");
    setEditor({ index: null, kind: "domain_suffix", action: "direct", rawValues: "" });
  }

  function openEditRule(index: number) {
    const r = rt.custom_rules[index];
    if (!r) return;
    setEditorError("");
    setEditor({
      index,
      kind: r.kind,
      action: r.action,
      rawValues: r.values.join("\n"),
    });
  }

  function closeEditor() {
    setEditor(null);
    setEditorError("");
  }

  function applyEditor() {
    if (!editor) return;
    const values = parseValues(editor.rawValues);
    if (values.length === 0) {
      setEditorError(t("settings.ruleValuesEmpty"));
      return;
    }
    if (editor.kind === "ip_cidr") {
      const bad = values.find((v) => !isValidCidr(v));
      if (bad) {
        setEditorError(t("settings.ruleCidrInvalid", { value: bad }));
        return;
      }
    }
    const nextRule: CustomRule = { kind: editor.kind, values, action: editor.action };
    const nextRules =
      editor.index === null
        ? [...rt.custom_rules, nextRule]
        : rt.custom_rules.map((r, i) => (i === editor.index ? nextRule : r));
    setRt({ custom_rules: nextRules });
    closeEditor();
  }

  function moveRule(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= rt.custom_rules.length) return;
    const next = [...rt.custom_rules];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setRt({ custom_rules: next });
  }

  function removeRule(index: number) {
    setRt({ custom_rules: rt.custom_rules.filter((_, i) => i !== index) });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!data) return;
    // PUT replaces the whole document, so keep the Tailscale slice from the latest server copy.
    const savedSettings = await save({ ...data, ...draft });
    if (savedSettings) {
      const nextDraft = toDraft(savedSettings);
      prevServerRef.current = JSON.stringify(nextDraft);
      setDraft(nextDraft);
    }
  }

  const allCustomValues = rt.custom_rules.flatMap((r) =>
    r.values.map((v) => v.trim()).filter(Boolean),
  );
  const previewValues = allCustomValues.slice(0, 4);
  const remainingValues = Math.max(0, allCustomValues.length - previewValues.length);

  const pipelineStages: PipelineStage[] = [
    {
      key: "private",
      title: t("settings.chainPrivate"),
      detail: t("settings.chainPrivateDetail"),
      badgeLabel: t("settings.rule.direct"),
      badgeKind: "ok",
    },
    {
      key: "hub",
      title: t("settings.chainHub"),
      detail: t("settings.chainHubDetail"),
      badgeLabel: t("settings.rule.direct"),
      badgeKind: "ok",
    },
  ];

  if (data?.tailscale.enabled) {
    const tsTargets = [
      "100.64.0.0/10",
      ...(data.tailscale.magicdns_suffix.trim()
        ? [data.tailscale.magicdns_suffix.trim().replace(/^\./, "")]
        : []),
      ...data.tailscale.subnets.map((s) => s.trim()).filter(Boolean),
    ];
    pipelineStages.push({
      key: "tailscale",
      title: t("settings.chainTailscale"),
      detail: (
        <span className="flex flex-wrap items-center gap-1.5">
          {tsTargets.map((item) => (
            <span
              key={item}
              className="rounded border border-[var(--tailscale-border)] bg-[var(--tailscale-soft)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--tailscale-ink)]"
            >
              {item}
            </span>
          ))}
        </span>
      ),
      badgeLabel: t("settings.chainTailscaleOut"),
      badgeKind: "tailscale",
    });
  }

  if (rt.block_quic) {
    pipelineStages.push({
      key: "quic",
      title: t("settings.chainQuic"),
      detail: t("settings.chainQuicDetail"),
      badgeLabel: t("settings.rule.reject"),
      badgeKind: "error",
    });
  }

  if (rt.block_ads) {
    pipelineStages.push({
      key: "ads",
      title: t("settings.chainAds"),
      detail: t("settings.chainAdsDetail"),
      badgeLabel: t("settings.rule.reject"),
      badgeKind: "error",
    });
  }

  pipelineStages.push({
    key: "custom",
    title: t("settings.chainCustom", { n: rt.custom_rules.length }),
    detail:
      rt.custom_rules.length === 0 ? (
        t("settings.chainCustomEmpty")
      ) : (
        <span className="flex flex-wrap items-center gap-1.5">
          {previewValues.map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              className="rounded border border-[var(--border)] bg-[var(--surface-code)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]"
            >
              {item}
            </span>
          ))}
          {remainingValues > 0 && (
            <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
              +{remainingValues}
            </span>
          )}
        </span>
      ),
    badgeLabel:
      rt.custom_rules.length === 0 ? t("nodes.disabled") : t("settings.chainCustomOut"),
    badgeKind: rt.custom_rules.length === 0 ? "muted" : "accent",
  });

  if (rt.mode === "cn_direct") {
    pipelineStages.push({
      key: "cn",
      title: t("settings.chainCn"),
      detail: t("settings.chainCnDetail"),
      badgeLabel: t("settings.rule.direct"),
      badgeKind: "ok",
    });
  }

  pipelineStages.push({
    key: "fallback",
    title: t("settings.chainFallback"),
    detail: rt.fakeip
      ? t("settings.chainFallbackFakeip")
      : t("settings.chainFallbackDetail"),
    badgeLabel: t("settings.rule.proxy"),
    badgeKind: "accent",
  });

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
          title={`${t("settings.customRules")} (${rt.custom_rules.length})`}
          actions={
            <Button size="sm" variant="secondary" onClick={openAddRule}>
              <IconPlus className="h-3.5 w-3.5" />
              <span>{t("settings.addRule")}</span>
            </Button>
          }
        >
          {rt.custom_rules.length === 0 ? (
            <EmptyState
              icon={<IconRoute className="h-5 w-5" />}
              title={t("settings.noRulesTitle")}
              description={t("settings.noRules")}
              action={
                <Button size="sm" variant="secondary" onClick={openAddRule}>
                  <IconPlus className="h-3.5 w-3.5" />
                  <span>{t("settings.addRule")}</span>
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {rt.custom_rules.map((r, i) => {
                const actionMeta = ACTION_META[r.action];
                const unsaved = !savedRuleKeys.has(ruleKey(r));
                return (
                  <li key={i} className="space-y-3 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-[var(--surface-subtle)] px-1.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                          {i + 1}
                        </span>
                        <Badge kind={actionMeta.badgeKind} dot>
                          {t(actionMeta.label)}
                        </Badge>
                        <Badge kind="muted">{t(KIND_LABEL[r.kind])}</Badge>
                        <span className="text-xs text-[var(--ink-muted)]">
                          {t(dnsHintKey(r, rt.fakeip))}
                        </span>
                        {unsaved && <Badge kind="warn">{t("settings.ruleUnsaved")}</Badge>}
                      </div>

                      <div className="flex items-center gap-1">
                        {rt.custom_rules.length > 1 && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={i === 0}
                              aria-label={t("settings.moveRuleUp")}
                              onClick={() => moveRule(i, -1)}
                              className="px-2"
                            >
                              <IconArrowUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={i === rt.custom_rules.length - 1}
                              aria-label={t("settings.moveRuleDown")}
                              onClick={() => moveRule(i, 1)}
                              className="px-2"
                            >
                              <IconArrowDown className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => openEditRule(i)}>
                          <IconEdit className="h-3.5 w-3.5" />
                          <span>{t("settings.editRule")}</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="danger-ghost"
                          aria-label={t("settings.removeRule")}
                          onClick={() => removeRule(i)}
                          className="px-2"
                        >
                          <IconTrash className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pl-7">
                      {r.values.map((v, vi) => (
                        <span
                          key={`${v}-${vi}`}
                          className="rounded-md border border-[var(--border)] bg-[var(--surface-code)] px-2 py-0.5 font-mono text-xs text-[var(--ink)]"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </section>

      {/* Section 3: Effective rule order */}
      <section className="grid gap-5 border-t border-[var(--border)] pt-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--ink)]">{t("settings.chainTitle")}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
            {t("settings.chainDesc")}
          </p>
        </div>

        <Panel
          padding="none"
          title={t("settings.chainPanelTitle", { n: pipelineStages.length })}
        >
          <ol className="divide-y divide-[var(--border)]">
            {pipelineStages.map((stage, idx) => (
              <li
                key={stage.key}
                className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 sm:flex-nowrap sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="mt-0.5 inline-flex h-5 w-6 shrink-0 items-center justify-center rounded bg-[var(--surface-subtle)] font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-medium ${
                        stage.badgeKind === "muted" ? "text-[var(--ink-secondary)]" : "text-[var(--ink)]"
                      }`}
                    >
                      {stage.title}
                    </div>
                    <div className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {stage.detail}
                    </div>
                  </div>
                </div>
                <div className="pl-9 sm:pl-0">
                  <Badge kind={stage.badgeKind} dot={stage.badgeKind !== "muted"}>
                    {stage.badgeLabel}
                  </Badge>
                </div>
              </li>
            ))}
          </ol>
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

      {/* Add / edit rule modal */}
      <Modal
        open={editor !== null}
        onClose={closeEditor}
        title={editor?.index === null ? t("settings.ruleAddTitle") : t("settings.ruleEditTitle")}
        description={t("settings.ruleModalDesc")}
        maxWidth="lg"
      >
        {editor && (
          <div className="space-y-5">
            <div>
              <span className="mb-2 block text-[13px] font-medium text-[var(--ink)]">
                {t("settings.ruleAction")}
              </span>
              <div
                className="grid gap-2.5 sm:grid-cols-3"
                role="radiogroup"
                aria-label={t("settings.ruleAction")}
              >
                {RULE_ACTIONS.map((opt) => {
                  const selected = editor.action === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setEditor({ ...editor, action: opt.value })}
                      className={`flex cursor-pointer flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-colors ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
                          : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <Badge kind={opt.badgeKind} dot>
                        {t(opt.label)}
                      </Badge>
                      <span className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {t(opt.desc)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <Field label={t("settings.ruleKind")}>
              <Select
                value={editor.kind}
                onChange={(e) => {
                  setEditorError("");
                  setEditor({ ...editor, kind: e.target.value as RuleKind });
                }}
              >
                {RULE_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {`${t(k.label)} (${k.value})`}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label={t("settings.ruleValues")}
              hint={
                editor.kind === "ip_cidr"
                  ? t("settings.ruleValuesHintCidr")
                  : t("settings.ruleValuesHintDomain")
              }
            >
              <Textarea
                mono
                rows={4}
                autoFocus
                value={editor.rawValues}
                onChange={(e) => {
                  setEditorError("");
                  setEditor({ ...editor, rawValues: e.target.value });
                }}
                placeholder={
                  editor.kind === "ip_cidr"
                    ? "10.20.0.0/16\n192.168.50.0/24"
                    : "example.com\ninternal.corp"
                }
              />
            </Field>

            {parsedEditorValues.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[var(--ink-secondary)]">
                  {t("settings.ruleValuesPreview", { n: parsedEditorValues.length })}
                </span>
                <div className="flex flex-wrap gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]/40 p-2.5">
                  {parsedEditorValues.map((v) => (
                    <span
                      key={v}
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-xs text-[var(--ink)]"
                    >
                      {v}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <ErrorText>{editorError}</ErrorText>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
              <Button variant="secondary" onClick={closeEditor}>
                {t("subs.cancel")}
              </Button>
              <Button onClick={applyEditor}>{t("settings.ruleApply")}</Button>
            </div>
          </div>
        )}
      </Modal>
    </SettingsForm>
  );
}
