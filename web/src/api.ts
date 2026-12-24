export interface Subscription {
  id: number;
  name: string;
  url: string;
  enabled: boolean;
  user_agent: string;
  headers: Record<string, string>;
  include_regex: string;
  exclude_regex: string;
  refresh_interval: number;
  last_refresh_at: number | null;
  last_status: "never" | "ok" | "error" | string;
  last_error: string;
  node_count: number;
}

export interface TokenInfo {
  id: number;
  name: string;
  token: string;
  created_at: number;
}

export interface TailscaleSettings {
  enabled: boolean;
  hostname: string;
  accept_routes: boolean;
  exit_node: string;
  exit_node_allow_lan_access: boolean;
  control_url: string;
  auth_key: string;
  ephemeral: boolean;
  subnets: string[];
  magicdns_suffix: string;
}

export type RuleKind = "domain_suffix" | "domain_keyword" | "domain" | "ip_cidr";
export type RuleAction = "proxy" | "direct" | "reject";

export interface CustomRule {
  kind: RuleKind;
  values: string[];
  action: RuleAction;
}

export interface RoutingSettings {
  mode: "cn_direct" | "global";
  block_ads: boolean;
  block_quic: boolean;
  fakeip: boolean;
  custom_rules: CustomRule[];
}

export interface Settings {
  tailscale: TailscaleSettings;
  routing: RoutingSettings;
  include_regex: string;
  exclude_regex: string;
}

export interface Profile {
  username: string;
  nickname: string;
  /** Data URL of a small raster image, or "" when unset. */
  avatar: string;
}

export interface NodeInfo {
  id: number | "tailscale";
  tag: string;
  type: string;
  server: string;
  server_port: number;
  subscription: string;
  enabled: boolean;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const UNAUTHORIZED_EVENT = "sbh:unauthorized";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (resp.status === 401 && !path.startsWith("/api/login") && !path.startsWith("/api/status") && !path.startsWith("/api/setup")) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
  const text = await resp.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON error body */
  }
  if (!resp.ok) {
    const msg =
      data && typeof data === "object" && "error" in data
        ? String(data.error)
        : `HTTP ${resp.status}`;
    throw new ApiError(resp.status, msg);
  }
  return data as T;
}

export function fmtTime(ts: number | null): string {
  if (!ts) return "never";
  return new Date(ts * 1000).toLocaleString();
}

export function subUrl(token: string): string {
  return `${window.location.origin}/sub/${token}`;
}

export function importLink(token: string): string {
  return `sing-box://import-remote-profile?url=${encodeURIComponent(subUrl(token))}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  }
}