# Contributing

## Start with an Issue

Search existing Issues and PRs first. Use the **Bug report** form for reproducible incorrect
behavior and the **Feature request** form for a problem that needs new behavior. Include the
requested context so another contributor can reproduce or evaluate the proposal without a private
follow-up.

Redact subscription URLs, tokens, passwords, cookies, upstream credentials, and Tailscale auth keys
from logs, configuration, screenshots, and examples. Use placeholder domains and credentials.

## Development setup

Install current stable Rust with `rustfmt` and Clippy. The frontend toolchain is Node.js 22 and the
pnpm version declared in `web/package.json`. Commit-message tooling is isolated in `tools/commitlint`
and uses the same pnpm version. Backend tests use temporary SQLite files and loopback servers; no
external services or environment variables are required.

### Branching model

Use a trunk-based workflow with `main` as the only long-lived integration branch. Do not add a
long-lived `develop` branch.

- Update your local `main` from `origin/main`, then create one focused topic branch per Issue or
  coherent change. Do not stack unrelated work on an existing feature branch.
- Name topic branches `<type>/<short-description>`, using the commit types below and lowercase
  ASCII letters, digits, and single hyphens: for example, `feat/custom-routing-rules` or
  `fix/base64-padding`. Do not include usernames, spaces, underscores, or a trailing slash.
- Open a PR into `main` and address review and required checks before merging. Direct pushes and
  force-pushes to `main` are not part of the normal workflow; never rewrite published topic-branch
  history while others are reviewing it.
- Keep the branch scoped to its PR, merge or close it promptly, and delete it after merging. Do not
  reuse a merged branch for a new change. Existing branches do not need to be renamed solely to
  adopt this convention.
- `release/X.Y.Z` is an optional short-lived stabilization branch from `main`; after it is cut,
  accept only release fixes, tests, documentation, and version metadata for that release. Continue
  ordinary feature work on separate branches targeting `main`.
- Use `hotfix/X.Y.Z-short-description` only to patch an already tagged release that cannot wait for
  the next release from `main`. Start it from that release's `vX.Y.Z` tag, and port the code fix to
  `main` without reverting `main` to the older release version.

These branch names are contributor conventions; they are not currently enforced by CI. The GitHub
branch protection on `main`, rather than a branch-name check, enforces the required PR checks.

## Commit messages

This repository uses [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)
with commitlint's conventional configuration:

```text
<type>(<optional scope>)!: <description>

<optional body>

<optional footer>
```

Allowed types are `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`,
`style`, and `test`.

- Make each commit atomic and revertable. Keep mechanical formatting in a separate `style:` commit.
- Use a concise imperative description of at most 100 characters, without a trailing period. Scopes
  are optional and lowercase; choose a stable area such as `api`, `parser`, `singbox`, `ui`, or
  `docker` when it helps identification.
- Add a blank line before the body. Use the body to explain motivation, tradeoffs, or migration
  impact when the subject is insufficient.
- Mark incompatible changes with `!` and include a `BREAKING CHANGE:` footer explaining the required
  migration. Reference related work with footers such as `Refs: #123`.
- Give PR titles the same format. For squash merges, derive the final commit title and body from the
  reviewed PR rather than an accumulated fixup message.

Example:

```text
fix(parser): accept padded Base64 subscription input

Fall back to the standard padded alphabet before rejecting the payload so
existing Just My Socks subscriptions continue to refresh.
```

The `commitlint` check validates the full local Git range for PR commits and direct pushes to
`main`. The `pr-title` check pipes the PR title through the same commitlint configuration, so a
squash title cannot pass PR review and then fail on `main`. Edit the title to rerun `pr-title`.

## Versions and releases

This is a single-versioned application. The root `Cargo.toml` package version is the authoritative
release version; `web/package.json` is not an independent frontend release. Do not derive a service
version from a branch name, an arbitrary dependency version, or the sing-box version it supports.

Use [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html) with `MAJOR.MINOR.PATCH` and
no build metadata in release tags:

- **MAJOR**: incompatible administrator, API, configuration, database, or deployment changes that
  require a documented migration.
- **MINOR**: backward-compatible functionality, including compatible API additions and new
  generated-configuration options.
- **PATCH**: backward-compatible fixes and security corrections.
- Dependency-only updates use the smallest component justified by the application-facing change;
  they do not automatically bump MAJOR.
- Do not bump the version in every feature or fix PR. Version metadata belongs in a dedicated
  `chore(release): vX.Y.Z` release PR or commit on a release stabilization branch.
- Do not rewrite a published tag or reuse its version for different artifacts. If a release is
  defective, publish the next appropriate PATCH or MINOR version with an explicit correction.

### Release checklist

1. Confirm the release PR contains only `main` plus reviewed changes and required checks pass.
2. Set the same `X.Y.Z` in the root `Cargo.toml`, the `singbox-sub-hub` entry in `Cargo.lock`, and
   `web/package.json`. `web/pnpm-lock.yaml` currently has no root-package version entry; update it
   only if the declared pnpm version requires one.
3. Record user-visible changes, compatibility and migration notes, and rollback implications in the
   GitHub Release. Start the first entry with `## 0.1.0 - YYYY-MM-DD` when establishing the release
   history; keep earlier versions below newer ones.
4. Run the full release verification in [Verification](#verification), then build the UI before the
   binary: `pnpm build` in `web/` followed by `cargo build --release --locked` at the repository
   root.
5. Create an annotated tag from the exact reviewed release commit:

   ```sh
   git tag -a vX.Y.Z <full-commit-sha> -m "singbox-sub-hub vX.Y.Z"
   ```

   The release commit must contain the same version as its tag. A release is identified by
   `vX.Y.Z`, not by a mutable `latest` branch or an unversioned local binary.
6. A maintainer pushes the reviewed tag and publishes the GitHub Release with the same `vX.Y.Z`
   name. Build each Docker image from that tagged source and publish at least `X.Y.Z` and `vX.Y.Z`
   aliases; `latest` may be moved only to the newest stable release. Image publication is a manual
   maintainer step until release automation is added.

The current checked-in version is `0.1.0`; no Git tag exists yet. Establish its release history and
artifacts before using versioned upgrade or rollback procedures. Version and release rules are not
currently enforced by CI.

## Verification

Run focused regression tests for behavior changes, then run the relevant CI-equivalent checks from
the repository root unless a command says otherwise.

| Changed surface | Required local checks |
| --- | --- |
| Rust, migrations, or build script | `cargo fmt --all -- --check` |
| | `CARGO_BUILD_WARNINGS=deny cargo clippy --all-targets --all-features --locked` |
| | `cargo test --locked` |
| Frontend | `pnpm install --frozen-lockfile` in `web/` |
| | `pnpm build` in `web/` |
| API contracts or embedded assets | Both Rust and frontend checks |
| Documentation or templates only | `git diff --check` and inspect the affected rendered surface |
| Commit tooling or conventions | `pnpm install --frozen-lockfile` in `tools/commitlint` |
| | `pnpm exec commitlint --from origin/main --to HEAD` in `tools/commitlint` |
| Workflows | Validate workflow syntax and run the checks affected by the workflow change |

For a release build, run `pnpm build` in `web/` first, then `cargo build --release --locked` at the
root. This order ensures that the binary embeds the real UI rather than the development placeholder.

Do not claim an unrun check in a commit, PR, or handoff. If a check cannot run, state the exact
limitation and the remaining risk.

## Pull requests

Open one PR per coherent change and complete `.github/pull_request_template.md`:

1. Use a Conventional Commits title and link the motivating Issue with `Closes #123` when applicable.
2. Summarize behavior and important design decisions, not just the changed filenames.
3. Provide verification evidence: exact commands and results, plus before/after screenshots for UI
   changes. List unrun checks explicitly.
4. Describe blast radius and rollback, especially for migrations, authentication, generated sing-box
   output, and release packaging.
5. Update user-facing documentation and these contribution rules when behavior or commands change.

Keep the PR draft until it is reviewable and relevant checks pass. Prefer small follow-up commits
during review; squash fixups before merging when they would obscure the final history.

## Continuous integration

- `.github/workflows/ci.yml` runs the `backend` and `frontend` jobs for PRs and pushes to `main`.
- `.github/workflows/commits.yml` runs `commitlint` on PRs and pushes, and `pr-title` on PRs.
- Commit and title checks use the locked CLI in `tools/commitlint`, not a mutable container image.
- Actions are pinned to full commit SHAs and tokens have read-only permissions. Preserve these
  constraints and lockfile-based installs when updating workflows.

The `main` branch protection requires `backend`, `frontend`, `commitlint`, and `pr-title`. Do not
require the PR-only `pr-title` check for direct-push events.

The official sources and adoption decisions behind these rules are recorded in
[docs/standards/research.md](docs/standards/research.md).
