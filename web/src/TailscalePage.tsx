import { type FormEvent, useEffect, useMemo, useState } from "react";
import type { TailscaleSettings } from "./api";
import { useI18n } from "./i18n";
import { IconEye, IconEyeOff, IconTailscale } from "./Icons";
import { SettingsForm, SettingsLoading, useSettings } from "./settings";
import { Alert, Badge, Field, Input, Panel, Toggle } from "./ui";

/** Extra tailnet subnets are edited as one comma-separated line, then normalized on save. */
type TailscaleDraft = Omit<TailscaleSettings, "subnets"> & { subnets: string };

function normalizeSubnets(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function toDraft(tailscale: TailscaleSettings): TailscaleDraft {
  return { ...tailscale, subnets: tailscale.subnets.join(", ") };
}

function toSettings(draft: TailscaleDraft): TailscaleSettings {
  return { ...draft, subnets: normalizeSubnets(draft.subnets) };
}

export function TailscalePage() {
  const { t } = useI18n();
  const { data, loadError, busy, error, saved, save } = useSettings();
  // Local draft: edits stay here until saved; the shared cache only holds server state.
  const [draft, setDraft] = useState<TailscaleDraft | null>(null);
  const [showAuthKey, setShowAuthKey] = useState(false);

  useEffect(() => {
    if (data && draft === null) setDraft(toDraft(data.tailscale));
  }, [data, draft]);

  const isDirty = useMemo(() => {
    if (!draft || !data) return false;
    return JSON.stringify(toSettings(draft)) !== JSON.stringify(data.tailscale);
  }, [draft, data]);

  if (!draft) {
    return <SettingsLoading title={t("tab.tailscale")} error={loadError} />;
  }

  const ts = draft;
  const setTs = (patch: Partial<TailscaleDraft>) => setDraft({ ...draft, ...patch });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!data) return;
    // PUT replaces the whole document, so keep the routing slice from the latest server copy.
    const savedSettings = await save({ ...data, tailscale: toSettings(ts) });
    if (savedSettings) setDraft(toDraft(savedSettings.tailscale));
  }

  return (
    <SettingsForm
      title={t("tab.tailscale")}
      idleHint={t("settings.tsEnableDesc")}
      isDirty={isDirty}
      busy={busy}
      error={error}
      saved={saved}
      onSubmit={submit}
    >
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
                      value={ts.subnets}
                      onChange={(e) => setTs({ subnets: e.target.value })}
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
    </SettingsForm>
  );
}
