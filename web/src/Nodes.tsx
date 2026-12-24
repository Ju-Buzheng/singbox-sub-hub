import { useCallback, useEffect, useState } from "react";
import { api, type NodeInfo } from "./api";
import { Badge, Button, Card, CopyButton, ErrorText } from "./ui";

export function Nodes() {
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
      setError(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card
        title={`Parsed nodes (${nodes.length})`}
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => load()}>Reload</Button>
            <Button onClick={showPreview} disabled={busy}>{busy ? "…" : "Preview sing-box JSON"}</Button>
          </div>
        }
      >
        <ErrorText>{error}</ErrorText>
        {nodes.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500">No cached nodes. Add and refresh a subscription first.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-xs uppercase text-zinc-500 dark:border-zinc-800">
                  <th className="py-2 pr-3">Tag</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Server</th>
                  <th className="py-2 pr-3">Subscription</th>
                  <th className="py-2">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                {nodes.map((n, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-3 font-medium">{n.tag}</td>
                    <td className="py-2 pr-3"><Badge kind="muted">{n.type}</Badge></td>
                    <td className="py-2 pr-3 font-mono text-xs">{n.server}:{n.server_port}</td>
                    <td className="py-2 pr-3 text-zinc-500">{n.subscription}</td>
                    <td className="py-2">{n.enabled ? <Badge kind="ok">active</Badge> : <Badge kind="muted">disabled</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {preview !== null && (
        <Card
          title="Generated config preview (secrets redacted)"
          actions={
            <div className="flex gap-2">
              <CopyButton text={preview} label="Copy JSON" />
              <Button variant="secondary" onClick={() => setPreview(null)}>Close</Button>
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