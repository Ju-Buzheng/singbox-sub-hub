import { type FormEvent, useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { api, fmtTime, importLink, subUrl, type TokenInfo } from "./api";
import { Button, Card, CopyButton, ErrorText, Field, Input } from "./ui";

function Qr({ text }: { text: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(text, { width: 220, margin: 1 })
      .then(setSrc)
      .catch(() => setSrc(""));
  }, [text]);
  if (!src) return <p className="text-xs text-zinc-400">Rendering QR…</p>;
  return <img src={src} alt="Subscription QR code" className="h-55 w-55 rounded-lg bg-white p-2" width={220} height={220} />;
}

export function Tokens() {
  const [tokens, setTokens] = useState<TokenInfo[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [qrFor, setQrFor] = useState<number | null>(null);

  const load = useCallback(async () => {
    const data = await api<{ tokens: TokenInfo[] }>("/api/tokens");
    setTokens(data.tokens);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(String(e)));
  }, [load]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/tokens", { method: "POST", body: JSON.stringify({ name }) });
      setName("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setBusy(false);
    }
  }

  async function rotate(t: TokenInfo) {
    if (!window.confirm(`Rotate token "${t.name}"? Devices using the old URL must re-import.`)) return;
    await api(`/api/tokens/${t.id}/rotate`, { method: "POST", body: "{}" });
    await load();
  }

  async function revoke(t: TokenInfo) {
    if (!window.confirm(`Revoke token "${t.name}"? Its subscription URL stops working immediately.`)) return;
    await api(`/api/tokens/${t.id}`, { method: "DELETE" });
    if (qrFor === t.id) setQrFor(null);
    await load();
  }

  return (
    <div className="space-y-4">
      <Card title="Create access token">
        <form onSubmit={create} className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <Field label="Device name" hint="e.g. Pixel Phone, Tablet, Laptop">
              <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Pixel Phone" />
            </Field>
          </div>
          <Button type="submit" disabled={busy}>{busy ? "…" : "Create token"}</Button>
        </form>
        <ErrorText>{error}</ErrorText>
        <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
          Tokens authenticate subscription pulls only — they never expose the admin account. Revoke or rotate per device at any time.
        </p>
      </Card>

      <Card title={`Access tokens (${tokens.length})`}>
        {tokens.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">No tokens yet. Create one to get a subscription URL for your device.</p>}
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {tokens.map((t) => (
            <li key={t.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{t.name}</span>
                <span className="text-xs text-zinc-500">created {fmtTime(t.created_at)}</span>
                <div className="ml-auto flex flex-wrap gap-2">
                  <CopyButton text={subUrl(t.token)} label="Copy URL" />
                  <CopyButton text={importLink(t.token)} label="Copy SFA link" />
                  <Button variant="secondary" onClick={() => setQrFor(qrFor === t.id ? null : t.id)}>
                    {qrFor === t.id ? "Hide QR" : "QR code"}
                  </Button>
                  <Button variant="secondary" onClick={() => rotate(t)}>Rotate</Button>
                  <Button variant="danger" onClick={() => revoke(t)}>Revoke</Button>
                </div>
              </div>
              <div className="mt-1 break-all font-mono text-xs text-zinc-500 dark:text-zinc-400">{subUrl(t.token)}</div>
              {qrFor === t.id && (
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <Qr text={subUrl(t.token)} />
                  <div className="max-w-md text-xs text-zinc-500 dark:text-zinc-400">
                    <p className="mb-2">
                      <strong>SFA (sing-box for Android):</strong> Profiles → New Profile → Type: Remote → paste the URL, or use the one-click import link below.
                      The QR encodes the plain subscription URL for manual entry.
                    </p>
                    <div className="break-all font-mono">{importLink(t.token)}</div>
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