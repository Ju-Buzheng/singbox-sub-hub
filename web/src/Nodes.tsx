import { Fragment, useState } from "react";
import { api, type NodeInfo } from "./api";
import { useData } from "./data";
import { useI18n } from "./i18n";
import { Badge, Button, Card, CopyButton, ErrorText, Loading } from "./ui";

export function Nodes() {
  const { t } = useI18n();
  const { data, error: loadError, reload } = useData<{ nodes: NodeInfo[] }>("nodes", "/api/nodes");
  const nodes = data?.nodes ?? [];
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, string>>({});
  const [detailBusy, setDetailBusy] = useState<string | null>(null);
  const [detailError, setDetailError] = useState("");

  async function load() {
    setDetails({});
    setOpenId(null);
    await reload();
  }

  async function showPreview() {
    setBusy(true);
    setError("");
    try {
      const config = await api<unknown>("/api/preview");
      setPreview(JSON.stringify(config, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("nodes.previewFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function toggleDetail(n: NodeInfo) {
    const key = String(n.id);
    setDetailError("");
    if (openId === key) {
      setOpenId(null);
      return;
    }
    setOpenId(key);
    if (details[key]) return;
    setDetailBusy(key);
    try {
      const data = await api<{ detail: unknown }>(`/api/nodes/${key}`);
      setDetails((d) => ({ ...d, [key]: JSON.stringify(data.detail, null, 2) }));
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : t("nodes.detailFailed"));
      setOpenId(null);
    } finally {
      setDetailBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card
        title={t("nodes.title", { n: nodes.length })}
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => load()}>{t("nodes.reload")}</Button>
            <Button onClick={showPreview} disabled={busy}>{busy ? "…" : t("nodes.preview")}</Button>
          </div>
        }
      >
        <ErrorText>{error || loadError}</ErrorText>
        {data === null && !loadError ? (
          <Loading rows={4} />
        ) : nodes.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500">{t("nodes.empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-xs uppercase text-zinc-500 dark:border-zinc-800">
                  <th className="py-2 pr-3">{t("nodes.colTag")}</th>
                  <th className="py-2 pr-3">{t("nodes.colType")}</th>
                  <th className="py-2 pr-3">{t("nodes.colServer")}</th>
                  <th className="py-2 pr-3">{t("nodes.colSub")}</th>
                  <th className="py-2 pr-3">{t("nodes.colState")}</th>
                  <th className="py-2">{t("nodes.colDetail")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                {nodes.map((n, i) => {
                  const isTailscale = n.type === "tailscale";
                  const key = String(n.id);
                  const open = openId === key;
                  return (
                    <Fragment key={i}>
                      <tr>
                        <td className="py-2 pr-3 font-medium">{n.tag}</td>
                        <td className="py-2 pr-3"><Badge kind="muted">{n.type}</Badge></td>
                        <td className="py-2 pr-3 font-mono text-xs">{isTailscale ? n.server : `${n.server}:${n.server_port}`}</td>
                        <td className="py-2 pr-3 text-zinc-500">{isTailscale ? t("nodes.tailscale") : n.subscription}</td>
                        <td className="py-2 pr-3">
                          {n.enabled ? <Badge kind="ok">{t("nodes.active")}</Badge> : <Badge kind="muted">{t("nodes.disabled")}</Badge>}
                        </td>
                        <td className="py-2">
                          <Button variant="secondary" onClick={() => toggleDetail(n)} disabled={detailBusy === key}>
                            {detailBusy === key ? "…" : open ? t("nodes.hideDetail") : t("nodes.detail")}
                          </Button>
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={6} className="pb-3">
                            <div className="rounded-lg bg-zinc-100 p-3 dark:bg-zinc-950">
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <span className="text-xs text-zinc-500">{t("nodes.detailTitle")}</span>
                                {details[key] && <CopyButton text={details[key]} label={t("nodes.copyJson")} />}
                              </div>
                              <pre className="max-h-80 overflow-auto font-mono text-xs leading-relaxed">
                                {details[key] ?? "…"}
                              </pre>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            <ErrorText>{detailError}</ErrorText>
          </div>
        )}
      </Card>

      {preview !== null && (
        <Card
          title={t("nodes.previewTitle")}
          actions={
            <div className="flex gap-2">
              <CopyButton text={preview} label={t("nodes.copyJson")} />
              <Button variant="secondary" onClick={() => setPreview(null)}>{t("nodes.close")}</Button>
            </div>
          }
        >
          <pre className="max-h-[32rem] overflow-auto rounded-lg bg-zinc-100 p-3 font-mono text-xs leading-relaxed dark:bg-zinc-950">
            {preview}
          </pre>
        </Card>
      )}
    </div>
  );
}