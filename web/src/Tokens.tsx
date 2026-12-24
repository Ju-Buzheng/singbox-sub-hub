import { type FormEvent, useEffect, useState } from "react";
import QRCode from "qrcode";
import { api, fmtTime, importLink, subUrl, type TokenInfo } from "./api";
import { useData } from "./data";
import { useI18n } from "./i18n";
import { Button, Card, CopyButton, ErrorText, Field, Input, Loading } from "./ui";

function Qr({ text, placeholder }: { text: string; placeholder: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(text, { width: 260, margin: 1 })
      .then(setSrc)
      .catch(() => setSrc(""));
  }, [text]);
  if (!src) return <p className="text-xs text-zinc-400">{placeholder}</p>;
  return <img src={src} alt="SFA import QR code" className="h-65 w-65 rounded-lg bg-white p-2" width={260} height={260} />;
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
    await api(`/api/tokens/${tok.id}/rotate`, { method: "POST", body: "{}" });
    await reload();
  }

  async function revoke(tok: TokenInfo) {
    if (!window.confirm(t("tokens.confirmRevoke", { name: tok.name }))) return;
    await api(`/api/tokens/${tok.id}`, { method: "DELETE" });
    if (qrFor === tok.id) setQrFor(null);
    await reload();
  }

  return (
    <div className="space-y-4">
      <Card title={t("tokens.createTitle")}>
        <form onSubmit={create} className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <Field label={t("tokens.deviceName")} hint={t("tokens.deviceHint")}>
              <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Pixel Phone" />
            </Field>
          </div>
          <Button type="submit" disabled={busy}>{busy ? "…" : t("tokens.create")}</Button>
        </form>
        <ErrorText>{error}</ErrorText>
        <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">{t("tokens.note")}</p>
      </Card>

      <Card title={t("tokens.listTitle", { n: tokens.length })}>
        <ErrorText>{loadError}</ErrorText>
        {data === null && !loadError && <Loading />}
        {data !== null && tokens.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">{t("tokens.empty")}</p>}
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {tokens.map((tok) => (
            <li key={tok.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{tok.name}</span>
                <span className="text-xs text-zinc-500">{t("tokens.created", { t: fmtTime(tok.created_at) })}</span>
                <div className="ml-auto flex flex-wrap gap-2">
                  <CopyButton text={subUrl(tok.token)} label={t("tokens.copyUrl")} />
                  <CopyButton text={importLink(tok.token)} label={t("tokens.copyLink")} />
                  <Button variant="secondary" onClick={() => setQrFor(qrFor === tok.id ? null : tok.id)}>
                    {qrFor === tok.id ? t("tokens.hideQr") : t("tokens.showQr")}
                  </Button>
                  <Button variant="secondary" onClick={() => rotate(tok)}>{t("tokens.rotate")}</Button>
                  <Button variant="danger" onClick={() => revoke(tok)}>{t("tokens.revoke")}</Button>
                </div>
              </div>
              <div className="mt-1 break-all font-mono text-xs text-zinc-500 dark:text-zinc-400">{subUrl(tok.token)}</div>
              {qrFor === tok.id && (
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <Qr text={importLink(tok.token)} placeholder={t("tokens.rendering")} />
                  <div className="max-w-md text-xs text-zinc-500 dark:text-zinc-400">
                    <p className="mb-2">{t("tokens.sfaHelp")}</p>
                    <div className="break-all font-mono">{importLink(tok.token)}</div>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}