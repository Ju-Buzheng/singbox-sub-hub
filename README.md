# singbox-sub-hub

Self-hosted subscription converter & manager for **sing-box 1.12+** — aggregates upstream proxy
subscriptions (Just My Socks Base64, plain proxy URI lists, Clash/Mihomo YAML), adds a **native
Tailscale endpoint**, and serves login-protected remote profiles for the official
**SFA (sing-box for Android)** and desktop clients.

Single Rust binary with the web UI embedded. SQLite storage. No external services required.

## Features

- **Multi-source aggregation** — any number of upstream subscriptions, each with enable/disable,
  custom User-Agent/headers, include/exclude regex filters, refresh interval and manual refresh.
- **Parsers** — Base64 URI lists (Just My Socks style), plain `ss://` (SIP002 + legacy),
  `vmess://`, `vless://` (incl. REALITY), `trojan://`, `hysteria2://` / `hy2://`, and Clash YAML
  `proxies:` (ss / vmess / vless / trojan / hysteria2).
- **Resilient caching** — parsed nodes live in SQLite; if an upstream fails, the last good cache
  keeps serving. Background refresh plus per-subscription status/error reporting.
- **Deterministic naming** — duplicate tags across subscriptions are disambiguated with the
  subscription name; global and per-subscription regex filters.
- **sing-box 1.12+ output** — modern `rule_set`, `action: "sniff" / "hijack-dns" / "reject"`,
  typed DNS servers, `default_domain_resolver`; no deprecated `geosite:`/`geoip:` inline fields,
  no `block`/`dns-out` outbounds. TUN inbound tuned for SFA (`auto_route`, `strict_route`).
  Remote rule-sets download via `http_client` on sing-box 1.14+; clients advertising an older
  core automatically get the legacy `download_detour` field instead.
- **Native Tailscale endpoint** — `endpoints: [{ "type": "tailscale", ... }]` with hostname,
  `accept_routes`, exit node (+ LAN access), Headscale `control_url`, extra subnet CIDRs and
  MagicDNS (`.ts.net`) routing to `100.100.100.100` via the endpoint.
- **Dual-layer auth** — argon2-hashed admin login with HttpOnly session cookies and login rate
  limiting; separate high-entropy per-device subscription tokens (create / rotate / revoke).
- **Web UI** — subscriptions, nodes (including the Tailscale endpoint) with per-node redacted
  detail preview & full config preview, Tailscale/routing settings, tokens with copy-URL,
  **SFA one-click import link** and client-rendered **QR code**, account management
  (username & password change, nickname and avatar shown in the header). Bilingual **English / 中文** (switch in the
  header, remembered per browser) and configurable color themes with light, dark, and system appearance modes.

## Architecture

```
upstreams (JMS base64 / URI lists / Clash YAML)
        │  reqwest fetch (custom UA/headers, per-sub filters)
        ▼
   parsers ──► SQLite cache (nodes, subscriptions, tokens, sessions, settings)
        │            ▲
        │            │ background refresh (interval per subscription)
        ▼            │
  sing-box 1.12+ generator ◄── settings (Tailscale, routing profile, custom rules)
        │
        ├── GET /sub/{token} · /sub?token= · Basic · Bearer ──► SFA / desktop clients
        └── /api/* (session cookie) ──► embedded React UI (rust-embed, SPA fallback)
```

## Quick start (Docker)

```sh
cp .env.example .env          # edit ADMIN_PASSWORD
docker compose up -d --build
```

Open `http://localhost:8080`, sign in with the bootstrap admin account, then:

1. **Subscriptions** → add your upstream URL(s) → Refresh.
2. **Tailscale** → enable the Tailscale endpoint → Save; **Routing** → pick a routing profile → Save.
3. **Tokens & Import** → create a token per device → copy the URL / SFA link / QR.

## Quick start (binary)

```sh
cd web && pnpm install && pnpm build && cd ..
cargo build --release
ADMIN_USERNAME=admin ADMIN_PASSWORD='a-long-random-secret' \
  ./target/release/singbox-sub-hub
```

Without `ADMIN_USERNAME`/`ADMIN_PASSWORD` (or `ADMIN_PASSWORD_HASH`, an argon2 PHC string), the
first visit shows a one-time setup form. Env bootstrap only applies while no admin exists.

### Configuration (environment)

| Variable | Default | Meaning |
| --- | --- | --- |
| `BIND` | `0.0.0.0:8080` | Listen address |
| `DATABASE_PATH` | `data/singbox-sub-hub.db` | SQLite file (parent dirs auto-created) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | – | First-run admin bootstrap |
| `ADMIN_PASSWORD_HASH` | – | argon2 PHC hash instead of a plaintext env secret |
| `COOKIE_SECURE` | `false` | Mark session cookie `Secure` (set `true` behind HTTPS) |
| `TRUST_PROXY` | `false` | Use `X-Forwarded-For` for login rate limiting (trusted proxy only) |
| `SESSION_TTL_HOURS` | `168` | Admin session lifetime |
| `DEFAULT_USER_AGENT` | `clash.meta` | Upstream fetch UA (per-subscription override in UI) |
| `FETCH_TIMEOUT_SECS` | `20` | Upstream fetch timeout |

## Importing into SFA (sing-box for Android)

1. Install the official **sing-box** app (SFA) from GitHub releases or the Play Store.
2. In this hub: **Tokens & Import** → create a token (e.g. `Pixel Phone`).
3. Either:
   - tap **Copy SFA link** (`sing-box://import-remote-profile?url=…`) and open it on the phone —
     SFA opens with the profile pre-filled; or
   - in SFA: **Profiles → New Profile → Type: Remote**, paste the subscription URL
     (`https://your-host/sub/<token>`), set a name, save; or
   - scan the **QR code** (it encodes the same one-click import link).
4. Enable the profile. SFA re-fetches it periodically (`Profile-Update-Interval` is sent).

Desktop clients (sing-box CLI, SFM, etc.) can use the same URL as a remote profile, or pull the
JSON directly:

```sh
curl -H "Authorization: Bearer <token>" https://your-host/sub -o config.json
sing-box run -c config.json
```

### Rule-set mirror

`GET /ruleset/{tag}.srs` (public, no token) serves `geosite-cn`, `geoip-cn` and
`geosite-category-ads-all`. Generated configs point `rule_set` URLs at the hub origin
the client used, with `download_detour: "direct"`, and add a direct route/DNS rule for
that origin. sing-box downloads remote rule-sets *before* any proxy exists, so pointing
them at GitHub raw makes service startup fail on networks that cannot reach GitHub;
the hub fetches upstream (GitHub raw, then jsDelivr mirrors), caches under
`<data dir>/rulesets/` for 7 days and serves stale copies if every upstream fails.

### Subscription endpoint & auth modes

`GET /sub/{token}` · `GET /sub?token=…` · `GET /sub` with `Authorization: Basic base64(any:<token>)`
or `Authorization: Bearer <token>`. Responses carry
`Content-Type: application/json; charset=utf-8`, `Profile-Title`, `Subscription-Userinfo`,
`Profile-Update-Interval` and `Cache-Control: no-store`. Admin credentials and raw upstream URLs
never appear in the output.

## Tailscale

Enable the endpoint under the **Tailscale** tab. The generated config contains:

- `endpoints: [{ "type": "tailscale", "tag": "tailscale-ep", "state_directory": "tailscale", ... }]`
- route rules sending `100.64.0.0/10`, your extra tailnet CIDRs and the MagicDNS suffix
  (default `ts.net`) to `tailscale-ep`;
- a DNS server `100.100.100.100` used for the MagicDNS suffix (routed through the endpoint).

**Auth note — read this.** By default **no `auth_key` is embedded**. On first connect sing-box
logs a Tailscale login URL; open it on the device and approve the node in your tailnet admin
console (SFA surfaces the URL in its logs/dashboard). State persists in the client's
`tailscale` state directory, so login is one-time per device.

The UI offers an optional `auth_key` field with an explicit warning: a key embedded in the
subscription JSON is readable by **anyone holding any subscription URL** and lets them join your
tailnet. If you must use one, prefer a **single-use, ephemeral, pre-approved** key and revoke it
after enrollment.

### Headscale

Set **Control URL** to your Headscale server (e.g. `https://headscale.example.com`) and set the
**MagicDNS suffix** to your Headscale `dns.base_domain` (e.g. `ts.example.com`) — not `ts.net`,
which only applies to the official control plane. `100.64.0.0/10` routing is unchanged. DERP
relays are discovered from the control server's DERP map, so nothing extra is needed for a
self-hosted DERP.

Registration differs from Tailscale: sing-box logs a registration URL containing an Auth ID;
approve it on the Headscale server with `headscale auth register <AUTH_ID> <USER>` (older
versions: `headscale nodes register --user <USER> --key <KEY>`), or pre-create a key with
`headscale auth keys create <USER>` and paste it into the optional auth-key field. Subnet routes
and exit nodes must be approved in Headscale before `accept_routes` / `exit_node` take effect.

On Android only one VPN can be active: if the official Tailscale app is connected, SFA's TUN
cannot run at the same time. Either use the endpoint built into this config (and disconnect the
Tailscale app) or keep the Tailscale app and leave the endpoint disabled here.

Exit-node usage: set `exit_node` (name or IP) and optionally `exit_node_allow_lan_access`;
`accept_routes` accepts subnet routes advertised by other nodes.

## Routing profiles

- **CN direct** — `geosite-cn`/`geoip-cn` remote rule-sets go direct; everything else through the
  `proxy` selector (`auto` urltest by default). Private/LAN IPs always direct.
- **Global** — everything through the selector except LAN and tailnet.
- Options: ad blocking (geosite ads rule-set, `action: "reject"`), QUIC blocking (UDP/443),
  fake-ip DNS for proxied A/AAAA queries, and custom `domain_suffix` / `domain_keyword` /
  `domain` / `ip_cidr` rules with proxy/direct/reject actions. Domain custom rules also apply to
  DNS so direct domains use local UDP DNS and bypass fake-ip.
- DNS: local UDP resolver + DoH via the proxy (`domain_resolver` wired per 1.12 rules),
  MagicDNS routing when Tailscale is on, optional fake-ip. CN direct answers A records only
  (`ipv4_only`): handing out AAAA makes apps dial IPv6 through the TUN, which the direct
  outbound cannot reach on v4-only WLAN/cellular links.

Rule-set binaries are served by the hub's `/ruleset/` mirror (see above), which fetches them from
the SagerNet `sing-geosite`/`sing-geoip` repositories and caches them on disk. Downloads always go
direct: sing-box 1.14+ uses `http_client: {"detour": "direct"}`, while 1.12/1.13 clients (detected
from the User-Agent) keep the legacy `download_detour` field, so no deprecation warning on current
cores and no unknown-field errors on older ones.

## Security model

- **Admin plane** (`/api/*`, UI): single account, argon2id hashing, DB-backed sessions
  (SHA-256 token at rest) in `HttpOnly; SameSite=Lax` cookies (`Secure` via `COOKIE_SECURE`),
  7-day default TTL, logout and credential change invalidate sessions. Login is rate limited
  per IP (5 attempts/minute; `TRUST_PROXY` to honor `X-Forwarded-For`).
- **Subscription plane** (`/sub`): independent 256-bit tokens, one per device, revocable and
  rotatable without touching the admin account. SFA cannot send custom headers, hence the
  token-in-URL design; Basic/Bearer are supported for CLI use.
- **Secrets**: upstream URLs and node credentials stay server-side; the admin config preview is
  redacted. Subscription JSON necessarily contains node credentials (that is what a proxy
  subscription is) — treat subscription URLs as secrets and revoke leaked tokens.
- **Tailscale**: interactive login by default; see the auth note above before embedding keys.
- Run behind an HTTPS reverse proxy for anything beyond localhost; set `COOKIE_SECURE=true`
  and `TRUST_PROXY=true` there.

## Development

```sh
cargo test                 # unit + integration tests (parsers, generator, auth, /sub pipeline)
cd web && pnpm install && pnpm build
cargo build --release      # embeds web/dist into the binary
```

Backend: axum · tokio · sqlx (SQLite, embedded migrations) · argon2 · reqwest (rustls) ·
rust-embed. Frontend: React 19 · TypeScript · Vite · Tailwind CSS 4 · qrcode (client-side).

For UI development with hot reload: `cargo run` in one terminal (serves the API on :8080) and
`pnpm dev` in `web/` (Vite proxies `/api`, `/sub`, `/healthz` to :8080).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development checks, Conventional Commits, and Issue/PR
expectations. AI coding agents should also read [AGENTS.md](AGENTS.md).

## License

MIT — see [LICENSE](LICENSE).