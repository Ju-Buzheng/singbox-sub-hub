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

Create a focused branch from `main`. A `type/short-description` name such as
`fix/base64-padding` is recommended, but branch names are not CI-enforced.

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
