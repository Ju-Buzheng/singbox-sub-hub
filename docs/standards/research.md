# singbox-sub-hub 工程规范一手调研摘要

> 访问日期：2026-12-24
>
> 调研范围：仅采信各规范/工具官方文档（一手来源），服务于本仓库（Rust 后端 + `web/` React 前端，GitHub 托管）的最小可行规范落地。

---

## 1. AGENTS.md 官方定位、作用域与内容建议

- **核心结论**：
  - **定位**：AGENTS.md 是面向 AI 编码代理的开放 Markdown 格式（由 Linux Foundation 旗下 Agentic AI Foundation 托管），定位为“给 Agent 的 README”。它与面向人类的 `README.md` 互补，专门承载构建步骤、测试命令、代码风格与安全注意等细节，避免使 `README.md` 臃肿。
  - **就近作用域与优先级**：支持在子目录放置嵌套 `AGENTS.md`。Agent 会自动读取目录树中离被编辑文件最近的 `AGENTS.md`，就近文件优先级更高；用户对话中的显式指令覆盖所有 `AGENTS.md`。
  - **内容与格式**：无强制字段或 schema（纯标准 Markdown）。建议覆盖：项目概览、构建与测试命令（列出的检查命令会被 Agent 自动尝试执行）、代码风格、测试要求、安全注意事项、Commit/PR 规范，并作为活文档持续维护。
- **官方来源**：
  - AGENTS.md 官网规范与 FAQ：https://agents.md/ （访问日期：2026-12-24）
- **本仓库落地建议**：
  - 仓库体积较小（根 crate + `web/`），初期仅维护根级 `AGENTS.md` 即可，覆盖双栈目录边界、常用构建/检查命令、关键约束与规范指针；仅当 `web/` 前端规则独立膨胀时再按就近原则拆分 `web/AGENTS.md`。

---

## 2. GitHub Actions 安全、触发器与缓存

- **核心结论**：
  - **`pull_request` 与 `push` 触发**：`pull_request` 默认仅在 `opened`、`synchronize`、`reopened` 触发，运行在 PR 合并提交上下文（`refs/pull/<N>/merge`）；对来自 Fork 的 PR，`GITHUB_TOKEN` 自动降为只读且不传递 Repository Secrets。非必要不得使用 `pull_request_target` 检出并执行 PR 代码，因其运行在基分支上下文且具写权限与 Secrets 访问权。`push` 可限定 `branches: [main]` 用于主干合并后验证。
  - **最小 `permissions`**：`GITHUB_TOKEN` 应遵循最小特权原则，在 workflow 顶层显式声明 `permissions: contents: read`，仅在特定 job 按需放宽（如发布时再加权限）。
  - **依赖锁文件缓存**：通过 `hashFiles('**/Cargo.lock')` / `hashFiles('**/pnpm-lock.yaml')` 生成缓存 `key`。缓存按分支/tag 作用域共享；低信任触发（如 Fork PR）对默认分支缓存仅只读，严禁在缓存中存放密钥或将恢复的缓存视为可信输入。
  - **固定第三方 Action 与防注入**：最优先建议是启用 workflow dependency lockfiles；未启用时，应将所有 `uses:` 固定到**完整 40 位 commit SHA**（并核实来源为上游原仓库而非 fork），不要仅依赖可被移动/删除的可变 tag，可配合 Dependabot 自动更新与 `CODEOWNERS` 保护 `.github/workflows/`。同时避免在 `run:` 中直接插值 `${{ github.event.* }}`，须通过 `env:` 环境变量中转以防脚本注入。
- **官方来源**：
  - Events that trigger workflows：https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows （访问日期：2026-12-24）
  - Use GITHUB_TOKEN for authentication in workflows：https://docs.github.com/en/actions/tutorials/authenticate-with-github_token （访问日期：2026-12-24）
  - Dependency caching / Reference：https://docs.github.com/en/actions/concepts/workflows-and-actions/dependency-caching 、 https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching （访问日期：2026-12-24）
  - Secure use reference：https://docs.github.com/en/actions/reference/security/secure-use （访问日期：2026-12-24）
- **本仓库落地建议**：
  - CI workflow 触发器仅用 `push: { branches: [main] }` 与 `pull_request: { branches: [main] }`，顶层设 `permissions: contents: read`；所有 `uses:` 固定完整 commit SHA（行尾附 `# vX.Y.Z` 注释便于审阅）；Rust 与 `web/` 分 job 并行并基于锁文件缓存。

---

## 3. GitHub Issue Forms、`config.yml` 与 PR Template

- **核心结论**：
  - **目录位置**：Issue forms 与 `config.yml` 置于 `.github/ISSUE_TEMPLATE/`（按文件名字母数字排序且 `.yml` 优先于 `.md`，可用 `01-`、`02-` 前缀控序）。PR 模板支持根目录、`docs/` 或 `.github/pull_request_template.md`（多模板置于 `.github/PULL_REQUEST_TEMPLATE/` 配合 `?template=` 参数）。**Issue forms 不支持用于 Pull Request**。
  - **Issue form 关键 YAML 约束**：
    - 顶层必填：`name`（必须**超过 3 个字符**且在所有模板中唯一，否则不会显示）、`description`、`body`（数组）。可选：`title`、`labels`（仅自动附加仓库中**已存在**的标签）、`assignees`、`type`、`projects`（需提交者对 Project 有写权限）。
    - `body` 元素 `type` 仅支持：`markdown`、`textarea`、`input`、`dropdown`、`checkboxes`、`upload`。除 `markdown` 外建议设唯一 `id`（仅含字母数字、`-`、`_`）。
    - `validations.required` 仅对**公开仓库**强制校验。
    - `textarea` 若设置 `render: <lang>` 会自动包裹代码块，但同时禁用该输入框的文件拖拽上传与 Markdown 展开；`markdown` 元素的 `value` 若含 `#` 标题必须加引号，否则被 YAML 解析为注释；`dropdown` 指定 `default` 索引时 `options` 不能包含 `"None"` 或 `"n/a"`。
  - **`config.yml` 约束**：可设 `blank_issues_enabled: false`（对 Read/Triage 角色隐藏空白 Issue，Write 及以上维护者仍可见 `Maintainers only` 入口）及 `contact_links` 引导外部讨论或安全报告。
- **官方来源**：
  - Configuring issue templates：https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/configuring-issue-templates-for-your-repository （访问日期：2026-12-24）
  - Syntax for issue forms：https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms （访问日期：2026-12-24）
  - Syntax for GitHub's form schema：https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-githubs-form-schema （访问日期：2026-12-24）
  - Creating a pull request template：https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/creating-a-pull-request-template-for-your-repository （访问日期：2026-12-24）
- **本仓库落地建议**：
  - 仅建 `.github/ISSUE_TEMPLATE/01-bug.yml`、`02-feature.yml` 与 `config.yml`（`blank_issues_enabled: false`），以及单文件 `.github/pull_request_template.md`（仅含变更摘要、关联 Issue、验证清单三部分）。

---

## 4. Conventional Commits 与 commitlint PR 范围校验

- **核心结论**：
  - **Conventional Commits 1.0.0 规范**：
    - 格式：`<type>[optional scope]: <description>`，可选空行后接 `[optional body]` 与 `[optional footer(s)]`。
    - 语义化版本映射：`fix:` → `PATCH`，`feat:` → `MINOR`，footer `BREAKING CHANGE:`（或 `type`/`scope` 后加 `!`）→ `MAJOR`。其他常见类型（源自 `@commitlint/config-conventional`）：`build`、`chore`、`ci`、`docs`、`style`、`refactor`、`perf`、`test`、`revert`。
    - 语法硬约束：`type` + 可选 `(scope)` + 可选 `!` 后必须紧跟**冒号和空格**（`: `）；footer token 中的空格必须用 `-` 替代（如 `Refs: #123`、`Reviewed-by: Z`），仅 `BREAKING CHANGE`（必须全大写，或 `BREAKING-CHANGE`）例外。
    - Squash 合并兼容：官方 FAQ 明确说明，若仓库采用 PR Squash-and-merge，可由维护者在合并时按规范填写最终 commit message，无需强求所有外部贡献者本地配置 commit hook。
  - **commitlint CI PR 提交范围校验**：
    - `actions/checkout` 必须设置 `fetch-depth: 0` 以获取完整提交历史。
    - `push` 事件：`commitlint --from <before> --to <after> --verbose`；新建分支的零 SHA 场景回退到 `--last`。
    - `pull_request` 事件：`commitlint --from ${{ github.event.pull_request.base.sha }} --to ${{ github.event.pull_request.head.sha }} --verbose`。
    - 若不希望在仓库维护 `commitlint.config.*`，CLI 支持 `--default-config` 回退使用内置 `@commitlint/config-conventional`。
- **官方来源**：
  - Conventional Commits 1.0.0：https://www.conventionalcommits.org/en/v1.0.0/ （访问日期：2026-12-24）
  - commitlint CI Setup：https://commitlint.js.org/guides/ci-setup （访问日期：2026-12-24）
  - commitlint CLI Reference：https://commitlint.js.org/reference/cli （访问日期：2026-12-24）
- **本仓库落地建议**：
  - 使用隔离的 `tools/commitlint` 包与锁文件安装明确版本的 commitlint CLI；PR 与 push 都基于本地完整 Git history 执行 `--from ... --to ...`，PR 标题通过 stdin 复用同一配置。
  - **落地修订（2026-12-24）**：独立审核发现 `wagoid/commitlint-github-action` 的 Docker 标签可独立于 Git SHA 移动，且其 GitHub API 调用只取前 100 条提交；`amannn/action-semantic-pull-request` 不执行 commitlint 的尾句点、大小写和长度规则。最终实现移除这两个 Action，改用锁文件 CLI 与本地 Git range。

---

## 5. Rust (`cargo fmt`/`clippy`/`test`) 与 pnpm CI 建议

- **核心结论**：
  - **Rust 官方 CI 建议**：
    - 格式检查：`cargo fmt --check`（依赖 `rustfmt` 组件）。
    - Lint 检查：`cargo clippy --all-targets --all-features --keep-going`。将警告提升为错误时，Cargo 1.97+ 官方推荐使用 `CARGO_BUILD_WARNINGS=deny`（或 `.cargo/config.toml` 中 `[build] warnings = "deny"`）；旧版 Cargo 可用 `cargo clippy -- -D warnings`，但官方明确指出 `-- -D warnings` 会使构建缓存失效，不作为首选。同时应注意新版本工具链新增 lint 可能导致 CI 突然失败，建议固定或受控升级工具链。
    - 测试与锁文件：`cargo test --locked`（`--locked` 确保 `Cargo.lock` 存在且与 `Cargo.toml` 同步，禁止 CI 修改锁文件）；亦可用 `cargo update --workspace --locked` 单独校验锁文件未过期。
  - **pnpm 官方 CI 建议**：
    - `frozen-lockfile` 行为：pnpm 在检测到 CI 环境（`ci-info`）时**自动启用 `--frozen-lockfile`**，锁文件缺失或与 `package.json` 不一致会直接失败；若锁文件由更高主版本 pnpm 生成也会报错而非静默重写。
    - GitHub Actions 集成：官方推荐使用 `pnpm/setup`（从 `package.json` 的 `packageManager` 字段自动读取版本，本仓库 `web/package.json` 已声明 `pnpm@12.15.0`），并**明确不建议使用 Corepack**（Corepack 每次调用均通过 Node.js shim）。
    - 缓存安全：切勿让不可信任务（如 Fork PR）写入受信任的 pnpm store 或 metadata 缓存。
- **官方来源**：
  - The Cargo Book — Continuous Integration：https://doc.rust-lang.org/cargo/guide/continuous-integration.html （访问日期：2026-12-24）
  - The Cargo Book — cargo fmt / cargo test：https://doc.rust-lang.org/cargo/commands/cargo-fmt.html 、 https://doc.rust-lang.org/cargo/commands/cargo-test.html （访问日期：2026-12-24）
  - Clippy Documentation — Usage：https://doc.rust-lang.org/clippy/usage.html （访问日期：2026-12-24）
  - pnpm — Continuous Integration / pnpm install：https://pnpm.io/continuous-integration 、 https://pnpm.io/cli/install （访问日期：2026-12-24）
- **本仓库落地建议**：
  - Rust job：`cargo fmt --check` → `CARGO_BUILD_WARNINGS=deny cargo clippy --all-targets --all-features --locked` → `cargo test --locked`。
  - Frontend job（`working-directory: web`）：使用固定 SHA 的 `pnpm/setup`（对齐 `web/package.json` 的 `pnpm@12.15.0`）→ `pnpm install --frozen-lockfile` → `pnpm build`（当前已串联 `tsc --noEmit && vite build`）。
