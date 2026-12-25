import { Fragment, useMemo, useState } from "react";
import { api, type NodeInfo } from "./api";
import { useData } from "./data";
import { useI18n } from "./i18n";
import {
  IconChevronDown,
  IconChevronRight,
  IconCode,
  IconRefresh,
  IconSearch,
  IconServer,
  IconTailscale,
  IconX,
} from "./Icons";
import {
  Badge,
  Button,
  CopyButton,
  EmptyState,
  ErrorText,
  Loading,
  MetricStrip,
  Modal,
  PageHeader,
  Panel,
} from "./ui";

export function Nodes() {
  const { t } = useI18n();
  const { data, error: loadError, reload } = useData<{ nodes: NodeInfo[] }>("nodes", "/api/nodes");
  const nodes = data?.nodes ?? [];
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, string>>({});
  const [detailBusy, setDetailBusy] = useState<string | null>(null);
  const [detailError, setDetailError] = useState("");
  const [query, setQuery] = useState("");
  const [protocol, setProtocol] = useState<string>("all");

  async function load() {
    setLoading(true);
    setError("");
    setDetails({});
    setOpenId(null);
    try {
      await reload();
    } finally {
      setLoading(false);
    }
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

  const protocols = useMemo(() => {
    const set = new Set<string>();
    for (const n of nodes) {
      if (n.type) set.add(n.type);
    }
    return Array.from(set).sort();
  }, [nodes]);

  const activeProtocol = protocol === "all" || protocols.includes(protocol) ? protocol : "all";

  const filteredNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nodes.filter((n) => {
      if (activeProtocol !== "all" && n.type !== activeProtocol) return false;
      if (!q) return true;
      const source = n.type === "tailscale" ? t("nodes.tailscale") : n.subscription;
      return (
        n.tag.toLowerCase().includes(q) ||
        n.server.toLowerCase().includes(q) ||
        n.type.toLowerCase().includes(q) ||
        source.toLowerCase().includes(q)
      );
    });
  }, [nodes, query, activeProtocol, t]);

  const activeCount = nodes.filter((n) => n.enabled).length;
  const hasTailscale = nodes.some((n) => n.type === "tailscale");
  const isFiltered = query.trim() !== "" || activeProtocol !== "all";

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("nodes.title")}
        description={t("nodes.subtitle")}
        actions={
          <>
            <Button variant="secondary" disabled={loading} onClick={() => load()}>
              <IconRefresh className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              <span>{t("nodes.reload")}</span>
            </Button>
            <Button onClick={showPreview} disabled={busy}>
              <IconCode className="h-4 w-4" />
              <span>{busy ? "…" : t("nodes.preview")}</span>
            </Button>
          </>
        }
      />

      {nodes.length > 0 && (
        <MetricStrip
          items={[
            { label: t("nodes.statTotal"), value: nodes.length },
            { label: t("nodes.statActive"), value: activeCount, tone: activeCount > 0 ? "ok" : "muted" },
            { label: t("nodes.statProtocols"), value: protocols.length },
            {
              label: t("nodes.statTailscale"),
              value: hasTailscale ? t("nodes.tailscaleOn") : t("nodes.tailscaleOff"),
              tone: hasTailscale ? "tailscale" : "muted",
            },
          ]}
        />
      )}

      <ErrorText>{error || loadError}</ErrorText>

      <Panel padding="none">
        {data === null && !loadError ? (
          <Loading rows={4} />
        ) : data !== null && nodes.length === 0 ? (
          <EmptyState
            icon={<IconServer className="h-5 w-5" />}
            title={t("nodes.emptyTitle")}
            description={t("nodes.empty")}
          />
        ) : (
          <>
            <div className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-52 flex-1">
                  <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("nodes.searchPlaceholder")}
                    className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] pl-9 pr-8 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] outline-none transition-colors focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label={t("nodes.clearFilters")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    >
                      <IconX className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {isFiltered && (
                  <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                    <span className="tabular-nums">
                      {t("nodes.showing", { shown: filteredNodes.length, total: nodes.length })}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setProtocol("all");
                      }}
                      className="cursor-pointer font-medium text-[var(--accent-ink)] hover:underline"
                    >
                      {t("nodes.clearFilters")}
                    </button>
                  </div>
                )}
              </div>

              {protocols.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setProtocol("all")}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      activeProtocol === "all"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {t("nodes.filterAll")}
                  </button>
                  {protocols.map((proto) => {
                    const active = activeProtocol === proto;
                    const isTs = proto === "tailscale";
                    return (
                      <button
                        key={proto}
                        type="button"
                        onClick={() => setProtocol(proto)}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                          active
                            ? isTs
                              ? "border-[var(--tailscale-border)] bg-[var(--tailscale-soft)] text-[var(--tailscale-ink)]"
                              : "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {isTs && <IconTailscale className="h-3 w-3" />}
                        <span>{proto}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {filteredNodes.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <p className="text-sm text-[var(--ink-secondary)]">{t("nodes.noMatches")}</p>
                <div className="mt-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setQuery("");
                      setProtocol("all");
                    }}
                  >
                    {t("nodes.clearFilters")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)]/40 text-xs font-medium text-[var(--ink-secondary)]">
                      <th className="py-2.5 pl-5 pr-3">{t("nodes.colTag")}</th>
                      <th className="px-3 py-2.5">{t("nodes.colType")}</th>
                      <th className="px-3 py-2.5">{t("nodes.colServer")}</th>
                      <th className="px-3 py-2.5">{t("nodes.colSub")}</th>
                      <th className="px-3 py-2.5">{t("nodes.colState")}</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">{t("nodes.colDetail")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredNodes.map((n) => {
                      const isTailscale = n.type === "tailscale";
                      const key = String(n.id);
                      const open = openId === key;
                      return (
                        <Fragment key={key}>
                          <tr
                            className={`transition-colors ${
                              isTailscale
                                ? "bg-[var(--tailscale-soft)]/45 hover:bg-[var(--tailscale-soft)]/70"
                                : "hover:bg-[var(--surface-subtle)]/45"
                            }`}
                          >
                            <td className="py-3 pl-5 pr-3 font-medium text-[var(--ink)]">
                              <div className="flex items-center gap-2">
                                {isTailscale && (
                                  <IconTailscale className="h-4 w-4 shrink-0 text-[var(--tailscale)]" />
                                )}
                                <span className="truncate">{n.tag}</span>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              {isTailscale ? (
                                <Badge kind="tailscale">{n.type}</Badge>
                              ) : (
                                <Badge kind="muted">{n.type}</Badge>
                              )}
                            </td>
                            <td className="px-3 py-3 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                              {isTailscale ? n.server : `${n.server}:${n.server_port}`}
                            </td>
                            <td className="px-3 py-3 text-[13px] text-[var(--ink-secondary)]">
                              {isTailscale ? t("nodes.tailscale") : n.subscription}
                            </td>
                            <td className="px-3 py-3">
                              {n.enabled ? (
                                <Badge kind="ok" dot>
                                  {t("nodes.active")}
                                </Badge>
                              ) : (
                                <Badge kind="muted" dot>
                                  {t("nodes.disabled")}
                                </Badge>
                              )}
                            </td>
                            <td className="py-3 pl-3 pr-5 text-right">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => toggleDetail(n)}
                                disabled={detailBusy === key}
                              >
                                {open ? (
                                  <IconChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <IconChevronRight className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {detailBusy === key
                                    ? "…"
                                    : open
                                      ? t("nodes.hideDetail")
                                      : t("nodes.detail")}
                                </span>
                              </Button>
                            </td>
                          </tr>
                          {open && (
                            <tr className="bg-[var(--surface-code)]">
                              <td colSpan={6} className="border-t border-[var(--border)] px-5 py-4">
                                <div className="mb-2.5 flex items-center justify-between gap-2">
                                  <span className="text-xs font-medium text-[var(--ink-secondary)]">
                                    {t("nodes.detailTitle")}
                                  </span>
                                  {details[key] && (
                                    <CopyButton text={details[key]} label={t("nodes.copyJson")} />
                                  )}
                                </div>
                                <pre className="code-scroll max-h-80 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5 font-mono text-xs leading-relaxed text-[var(--ink)]">
                                  {details[key] ?? "…"}
                                </pre>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {detailError && (
              <div className="border-t border-[var(--border)] p-4">
                <ErrorText>{detailError}</ErrorText>
              </div>
            )}
          </>
        )}
      </Panel>

      <Modal
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={t("nodes.previewTitle")}
        description={t("nodes.previewDesc")}
        maxWidth="xl"
        actions={preview ? <CopyButton text={preview} label={t("nodes.copyJson")} /> : undefined}
      >
        <pre className="code-scroll max-h-[68vh] overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface-code)] p-4 font-mono text-xs leading-relaxed text-[var(--ink)]">
          {preview ?? ""}
        </pre>
      </Modal>
    </div>
  );
}
