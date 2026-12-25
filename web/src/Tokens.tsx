import { type FormEvent, useEffect, useState } from "react";
import QRCode from "qrcode";
import { api, fmtTime, importLink, subUrl, type TokenInfo } from "./api";
import { useData } from "./data";
import { useI18n } from "./i18n";
import { IconKey, IconLink, IconPlus, IconQrCode, IconRotateCw, IconTrash } from "./Icons";
import {
  Button,
  CopyButton,
  EmptyState,
  ErrorText,
  Field,
  Input,
  Loading,
  PageHeader,
  Panel,
} from "./ui";

function Qr({ text, placeholder }: { text: string; placeholder: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(text, {
      width: 240,
      margin: 1,
      color: { dark: "#111820", light: "#FFFFFF" },
    })
      .then(setSrc)
      .catch(() => setSrc(""));
  }, [text]);
  if (!src) return <p className="text-xs text-[var(--ink-muted)]">{placeholder}</p>;
  return (
    <div className="shrink-0 rounded-xl border border-[var(--border)] bg-white p-3">
      <img
        src={src}
        alt="SFA import QR code"
        className="h-48 w-48 sm:h-52 sm:w-52"
        width={208}
        height={208}
      />
    </div>
  );
}

export function Tokens() {
  const { t } = useI18n();
  const { data, error: loadError, reload } = useData<{ tokens: TokenInfo[] }>("tokens", "/api/tokens");
  const tokens = data?.tokens ?? [];
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [qrFor, setQrFor] = useState<number | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/tokens", { method: "POST", body: JSON.stringify({ name }) });
      setName("");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("tokens.createFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function rotate(tok: TokenInfo) {
    if (!window.confirm(t("tokens.confirmRotate", { name: tok.name }))) return;
    try {
      await api(`/api/tokens/${tok.id}/rotate`, { method: "POST", body: "{}" });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function revoke(tok: TokenInfo) {
    if (!window.confirm(t("tokens.confirmRevoke", { name: tok.name }))) return;
    try {
      await api(`/api/tokens/${tok.id}`, { method: "DELETE" });
      if (qrFor === tok.id) setQrFor(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title={t("tokens.title")} description={t("tokens.subtitle")} />

      <Panel title={t("tokens.createTitle")} description={t("tokens.createDesc")}>
        <form onSubmit={create} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label={t("tokens.deviceName")}>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="Pixel Phone"
              />
            </Field>
          </div>
          <Button type="submit" disabled={busy}>
            <IconPlus className="h-4 w-4" />
            <span>{busy ? "…" : t("tokens.create")}</span>
          </Button>
        </form>
        <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-muted)]">{t("tokens.note")}</p>
        <ErrorText className="mt-3">{error || loadError}</ErrorText>
      </Panel>

      <Panel title={t("tokens.listTitle", { n: tokens.length })} padding="none">
        {data === null && !loadError ? (
          <Loading />
        ) : data !== null && tokens.length === 0 ? (
          <EmptyState
            icon={<IconKey className="h-5 w-5" />}
            title={t("tokens.emptyTitle")}
            description={t("tokens.empty")}
          />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {tokens.map((tok) => {
              const url = subUrl(tok.token);
              const sfaLink = importLink(tok.token);
              const qrOpen = qrFor === tok.id;
              return (
                <li key={tok.id} className="px-5 py-4">
                  {/* Top row: identity + destructive lifecycle */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <IconKey className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                        <span className="text-[15px] font-semibold text-[var(--ink)]">{tok.name}</span>
                      </div>
                      <div className="mt-0.5 pl-6 text-xs tabular-nums text-[var(--ink-muted)]">
                        {t("tokens.created", { t: fmtTime(tok.created_at) })}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => rotate(tok)}>
                        <IconRotateCw className="h-3.5 w-3.5" />
                        <span>{t("tokens.rotate")}</span>
                      </Button>
                      <Button size="sm" variant="danger-ghost" onClick={() => revoke(tok)}>
                        <IconTrash className="h-3.5 w-3.5" />
                        <span>{t("tokens.revoke")}</span>
                      </Button>
                    </div>
                  </div>

                  {/* URL well + import actions */}
                  <div className="mt-3 flex flex-col gap-2.5 lg:flex-row lg:items-center">
                    <div className="min-w-0 flex-1 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-code)] px-3 py-2 font-mono text-xs text-[var(--ink-secondary)]">
                      <div className="truncate select-all" title={url}>
                        {url}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <CopyButton text={url} label={t("tokens.copyUrl")} />
                      <CopyButton text={sfaLink} label={t("tokens.copyLink")} />
                      <Button
                        size="sm"
                        variant={qrOpen ? "primary" : "secondary"}
                        onClick={() => setQrFor(qrOpen ? null : tok.id)}
                      >
                        <IconQrCode className="h-3.5 w-3.5" />
                        <span>{qrOpen ? t("tokens.hideQr") : t("tokens.showQr")}</span>
                      </Button>
                    </div>
                  </div>

                  {/* Expandable QR import drawer */}
                  {qrOpen && (
                    <div className="mt-4 flex flex-col items-start gap-5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/40 p-4 sm:flex-row sm:items-center">
                      <Qr text={sfaLink} placeholder={t("tokens.rendering")} />
                      <div className="min-w-0 flex-1 space-y-3">
                        <p className="max-w-lg text-[13px] leading-relaxed text-[var(--ink-secondary)]">
                          {t("tokens.sfaHelp")}
                        </p>
                        <div>
                          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--ink)]">
                            <IconLink className="h-3.5 w-3.5 text-[var(--accent)]" />
                            <span>{t("tokens.sfaSteps")}</span>
                          </div>
                          <div className="break-all rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs leading-relaxed text-[var(--ink-secondary)] select-all">
                            {sfaLink}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
