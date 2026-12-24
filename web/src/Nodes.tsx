import { useCallback, useEffect, useState } from "react";
import { api, type NodeInfo } from "./api";
import { useI18n } from "./i18n";
import { Badge, Button, Card, CopyButton, ErrorText } from "./ui";

export function Nodes() {
  const { t } = useI18n();
  const [nodes, setNodes] = useState<NodeInfo[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const data = await api<{ nodes: NodeInfo[] }>("/api/nodes");
    setNodes(data.nodes);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(String(e)));
  }, [load]);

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
        <ErrorText>{error}</ErrorText>
        {nodes.length === 0 ? (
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
                  <th className="py-2">{t("nodes.colState")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                {nodes.map((n, i) => {
                  const isTailscale = n.type === "tailscale";
                  return (
                    <tr key={i}>
                      <td className="py-2 pr-3 font-medium">{n.tag}</td>
                      <td className="py-2 pr-3"><Badge kind="muted">{n.type}</Badge></td>
                      <td className="py-2 pr-3 font-mono text-xs">{isTailscale ? n.server : `${n.server}:${n.server_port}`}</td>
                      <td className="py-2 pr-3 text-zinc-500">{isTailscale ? t("nodes.tailscale") : n.subscription}</td>
                      <td className="py-2">
                        {n.enabled ? <Badge kind="ok">{t("nodes.active")}</Badge> : <Badge kind="muted">{t("nodes.disabled")}</Badge>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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