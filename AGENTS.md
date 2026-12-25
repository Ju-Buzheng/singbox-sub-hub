# AGENTS.md

## Scope

These instructions apply to the whole repository. A nested `AGENTS.md`, if added later, takes
precedence for files below its directory. Keep this file limited to repository-specific guidance
that is not already obvious from the manifests.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before changing verification commands, committing, or
opening a pull request. Official references behind these conventions are in
[docs/standards/research.md](docs/standards/research.md).

## Repository map

- The repository root is one Rust 2021 crate, not a Cargo workspace. `src/lib.rs` composes the
  application; `src/main.rs` owns startup and signal handling.
- `src/parse/` normalizes URI-list, Base64, and Clash/Mihomo inputs. `src/singbox.rs` generates and
  redacts sing-box 1.12+ configurations.
- `src/api.rs` is the session-authenticated admin plane. `src/sub.rs` is the token-authenticated
  subscription plane. `src/ruleset.rs` serves the allow-listed rule-set mirror.
- `src/db.rs` and `migrations/` own SQLite persistence. `src/refresh.rs` owns upstream refresh and
  last-good-cache behavior.
- `web/` is an independent pnpm package containing the React 19 + TypeScript UI. `web/src/api.ts`
  mirrors the API types; `web/src/i18n.tsx` owns the English and Chinese message catalogs.
- `rust-embed` packages `web/dist` into release binaries. `build.rs` deliberately creates a
  placeholder page so backend builds and tests work without a frontend build.

## Project invariants

### Data and parsing

- Append new SQL migrations; treat an applied migration as immutable. Preserve the single-admin
  schema and use serde defaults when adding settings so existing databases remain readable.
- Keep parsing tolerant per line: skip malformed entries and fail only when no valid nodes remain.
  Preserve deterministic filtering, naming, and deduplication; add regression cases for ambiguous
  input rather than changing output order implicitly.
- A failed upstream refresh retains the last good nodes and records the error. A successful refresh
  replaces the subscription's nodes transactionally.
- Tests use temporary SQLite databases and loopback mock servers. They need no external database,
  `DATABASE_URL`, frontend assets, or Internet access. Use a fresh app per test because login rate
  limiting is intentionally stateful.

### sing-box output

- Target sing-box 1.12+ typed DNS servers, route actions, remote rule sets, and Tailscale
  `endpoints`; do not reintroduce pre-1.12 inline geosite/geoip fields or legacy outbounds.
- Route order is behavior. Preserve hub-direct bypass, Tailscale, DNS, CN-direct, and fallback
  semantics, and update generator tests whenever an intentional change affects them.
- Rule sets generated with a hub base URL use the hub's `/ruleset/` mirror with direct download so
  clients can start before a proxy is available.
- Build the frontend before a release binary: `pnpm build` in `web/`, then
  `cargo build --release --locked` at the root. Otherwise the placeholder page can be embedded
  without a build error.

### Security and UI contracts

- Keep admin sessions and subscription tokens as separate trust domains. Never log or commit real
  subscription URLs, tokens, passwords, cookies, upstream credentials, or Tailscale auth keys.
- Admin previews and node details must pass through the existing redaction functions. Subscription
  JSON contains node credentials by design, but must not expose upstream URLs, admin credentials,
  or the subscription token itself.
- Preserve cookie flags, session invalidation behavior, and the rule that `X-Forwarded-For` is
  trusted only when `TRUST_PROXY=true`.
- Keep Rust and TypeScript API models synchronized. Add every new UI message to both `en` and `zh`;
  the TypeScript build enforces this catalog contract.
- The frontend currently has no separate lint or test script. `pnpm build` performs TypeScript
  checking and the Vite production build; update `web/package.json` and CI together when adding
  another frontend check.

## Verification and collaboration

- Use `Cargo.lock` with `--locked`, and `web/pnpm-lock.yaml` plus `tools/commitlint/pnpm-lock.yaml`
  with `--frozen-lockfile`; dependency changes must update lockfiles intentionally rather than
  letting CI rewrite them.
- Follow the trunk-based topic-branch rules in
  [CONTRIBUTING.md](CONTRIBUTING.md#branching-model): branch from current `main`, use
  `<type>/<short-description>`, and target `main` with a focused PR.
- The root `Cargo.toml` owns the application version. Keep it, the application entry in
  `Cargo.lock`, and `web/package.json` synchronized. Follow
  [CONTRIBUTING.md](CONTRIBUTING.md#versions-and-releases) for SemVer, dedicated release version
  changes, annotated `vX.Y.Z` tags, and release artifacts; do not bump versions in feature PRs.
- Run the checks for every changed surface using [CONTRIBUTING.md](CONTRIBUTING.md#verification).
  Add and run focused regression tests for behavior changes, and report only checks actually run.
- Follow [CONTRIBUTING.md](CONTRIBUTING.md#commit-messages) for commits and PR titles. Use the
  GitHub Issue Forms and PR template; their required evidence is part of the change, not decoration.
- Keep `.github/workflows/ci.yml` and `.github/workflows/commits.yml` aligned with documented
  commands. Commit and PR-title checks share `tools/commitlint/commitlint.config.mjs`; preserve
  read-only workflow permissions and full-SHA action pins when editing CI.
