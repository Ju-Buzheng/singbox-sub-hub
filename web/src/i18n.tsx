import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Lang = "en" | "zh";

const en = {
  // app shell
  "app.subtitle": "sing-box 1.12+ · Tailscale",
  "app.footer": "Self-hosted subscription hub · configs generated for sing-box 1.12+ (SFA compatible)",
  "app.loading": "Loading…",
  "theme.light": "☀ Light",
  "theme.dark": "☾ Dark",
  "tab.subscriptions": "Subscriptions",
  "tab.nodes": "Nodes & Preview",
  "tab.settings": "Tailscale & Routing",
  "tab.tokens": "Tokens & Import",
  "tab.account": "Account",
  "common.copy": "Copy",
  "common.copied": "Copied ✓",
  "time.never": "never",

  // login / setup
  "login.setup": "Create the admin account to get started",
  "login.signin": "Sign in to manage subscriptions",
  "login.username": "Username",
  "login.password": "Password",
  "login.passwordHint": "At least 8 characters",
  "login.confirm": "Confirm password",
  "login.mismatch": "Passwords do not match",
  "login.create": "Create account",
  "login.submit": "Sign in",
  "login.failed": "Request failed",

  // subscriptions
  "subs.title": "Upstream subscriptions",
  "subs.refreshAll": "Refresh all",
  "subs.refreshing": "Refreshing…",
  "subs.add": "Add subscription",
  "subs.empty": "No subscriptions yet. Add a Just My Socks, URI-list or Clash YAML subscription URL.",
  "subs.nodes": "{n} nodes · last sync {t}",
  "subs.refresh": "Refresh",
  "subs.edit": "Edit",
  "subs.delete": "Delete",
  "subs.confirmDelete": 'Delete subscription "{name}" and its cached nodes?',
  "subs.addTitle": "Add subscription",
  "subs.editTitle": "Edit: {name}",
  "subs.name": "Name",
  "subs.url": "Subscription URL",
  "subs.ua": "Custom User-Agent",
  "subs.uaHint": "Empty = server default (clash.meta)",
  "subs.interval": "Refresh interval (minutes)",
  "subs.include": "Include regex (node name)",
  "subs.includeHint": "Only keep matching nodes; empty = keep all",
  "subs.exclude": "Exclude regex (node name)",
  "subs.headers": "Extra headers (JSON object)",
  "subs.headersHint": 'e.g. {"Authorization": "Bearer …"}',
  "subs.enabled": "Enabled",
  "subs.cancel": "Cancel",
  "subs.save": "Save",
  "subs.saving": "Saving…",
  "subs.headersInvalid": 'Headers must be valid JSON, e.g. {"X-Token": "abc"}',
  "subs.saveFailed": "Save failed",
  "subs.refreshFailed": "Refresh failed",
  "subs.status.never": "never",
  "subs.status.ok": "ok",
  "subs.status.error": "error",

  // nodes & preview
  "nodes.title": "Nodes ({n})",
  "nodes.reload": "Reload",
  "nodes.preview": "Preview sing-box JSON",
  "nodes.empty": "No cached nodes. Add and refresh a subscription first.",
  "nodes.colTag": "Tag",
  "nodes.colType": "Type",
  "nodes.colServer": "Server",
  "nodes.colSub": "Subscription",
  "nodes.colState": "State",
  "nodes.active": "active",
  "nodes.disabled": "disabled",
  "nodes.tailscale": "Tailscale endpoint",
  "nodes.previewTitle": "Generated config preview (secrets redacted)",
  "nodes.copyJson": "Copy JSON",
  "nodes.close": "Close",
  "nodes.previewFailed": "Preview failed",

  // settings
  "settings.loading": "Loading…",
  "settings.tsTitle": "Tailscale endpoint (sing-box 1.12+)",
  "settings.tsEnable": "Enable native Tailscale endpoint",
  "settings.hostname": "Hostname",
  "settings.hostnameHint": "Node name shown in your tailnet",
  "settings.magicdns": "MagicDNS suffix",
  "settings.magicdnsHint": "DNS + routing for this suffix go to Tailscale",
  "settings.exitNode": "Exit node (name or IP)",
  "settings.exitNodeHint": "Empty = no exit node",
  "settings.controlUrl": "Control URL (Headscale)",
  "settings.controlUrlHint": "Empty = official Tailscale control plane",
  "settings.subnets": "Extra tailnet subnets (CIDRs, comma-separated)",
  "settings.subnetsHint": "100.64.0.0/10 is always routed to Tailscale",
  "settings.acceptRoutes": "Accept advertised routes",
  "settings.lanAccess": "Exit node: allow LAN access",
  "settings.ephemeral": "Ephemeral node",
  "settings.authKey": "Auth key (optional — NOT recommended)",
  "settings.authKeyHint": "Leave empty: SFA will show an interactive Tailscale login URL on first connect.",
  "settings.authKeyWarn":
    "⚠ An auth key embedded in the subscription JSON is visible to everyone who holds any subscription URL. Anyone with it can join your tailnet. Prefer interactive login, or use a single-use, ephemeral, pre-approved key and rotate it after enrollment.",
  "settings.routingTitle": "Routing profile",
  "settings.mode": "Mode",
  "settings.modeCn": "CN direct — CN domains/IPs direct, rest proxied",
  "settings.modeGlobal": "Global — everything proxied (LAN/tailnet still direct)",
  "settings.blockAds": "Block ads (geosite ads rule-set)",
  "settings.blockQuic": "Block QUIC (UDP/443)",
  "settings.fakeip": "Fake-IP DNS for proxied queries",
  "settings.customRules": "Custom rules (evaluated before the CN/global fallback)",
  "settings.addRule": "Add rule",
  "settings.noRules": "No custom rules.",
  "settings.globalInclude": "Global include regex (node name)",
  "settings.globalIncludeHint": "Applied across all subscriptions",
  "settings.globalExclude": "Global exclude regex (node name)",
  "settings.save": "Save settings",
  "settings.saving": "Saving…",
  "settings.saved": "Saved ✓",
  "settings.saveFailed": "Save failed",
  "settings.rule.proxy": "proxy",
  "settings.rule.direct": "direct",
  "settings.rule.reject": "reject",

  // tokens
  "tokens.createTitle": "Create access token",
  "tokens.deviceName": "Device name",
  "tokens.deviceHint": "e.g. Pixel Phone, Tablet, Laptop",
  "tokens.create": "Create token",
  "tokens.note": "Tokens authenticate subscription pulls only — they never expose the admin account. Revoke or rotate per device at any time.",
  "tokens.listTitle": "Access tokens ({n})",
  "tokens.empty": "No tokens yet. Create one to get a subscription URL for your device.",
  "tokens.created": "created {t}",
  "tokens.copyUrl": "Copy URL",
  "tokens.copyLink": "Copy SFA link",
  "tokens.hideQr": "Hide QR",
  "tokens.showQr": "QR code",
  "tokens.rotate": "Rotate",
  "tokens.revoke": "Revoke",
  "tokens.confirmRotate": 'Rotate token "{name}"? Devices using the old URL must re-import.',
  "tokens.confirmRevoke": 'Revoke token "{name}"? Its subscription URL stops working immediately.',
  "tokens.rendering": "Rendering QR…",
  "tokens.sfaHelp":
    "SFA (sing-box for Android): Profiles → New Profile → Type: Remote → paste the URL, or use the one-click import link below. The QR encodes the plain subscription URL for manual entry.",
  "tokens.createFailed": "Create failed",

  // account
  "account.title": "Admin account",
  "account.signedIn": "Signed in as",
  "account.signOut": "Sign out",
  "account.changeTitle": "Change admin password",
  "account.current": "Current password",
  "account.new": "New password",
  "account.newHint": "At least 8 characters. Changing it signs out every session.",
  "account.confirm": "Confirm new password",
  "account.mismatch": "New passwords do not match",
  "account.updated": "Updated. All other sessions were signed out.",
  "account.updateFailed": "Update failed",
  "account.update": "Update",
};

export type Key = keyof typeof en;

const zh: Record<Key, string> = {
  "app.subtitle": "sing-box 1.12+ · Tailscale",
  "app.footer": "自托管订阅中心 · 生成的配置适用于 sing-box 1.12+（兼容 SFA）",
  "app.loading": "加载中…",
  "theme.light": "☀ 浅色",
  "theme.dark": "☾ 深色",
  "tab.subscriptions": "订阅",
  "tab.nodes": "节点与预览",
  "tab.settings": "Tailscale 与路由",
  "tab.tokens": "令牌与导入",
  "tab.account": "账号",
  "common.copy": "复制",
  "common.copied": "已复制 ✓",
  "time.never": "从未",

  "login.setup": "创建管理员账号以开始使用",
  "login.signin": "登录以管理订阅",
  "login.username": "用户名",
  "login.password": "密码",
  "login.passwordHint": "至少 8 个字符",
  "login.confirm": "确认密码",
  "login.mismatch": "两次输入的密码不一致",
  "login.create": "创建账号",
  "login.submit": "登录",
  "login.failed": "请求失败",

  "subs.title": "上游订阅",
  "subs.refreshAll": "全部刷新",
  "subs.refreshing": "刷新中…",
  "subs.add": "添加订阅",
  "subs.empty": "还没有订阅。添加一个 Just My Socks、URI 列表或 Clash YAML 订阅地址。",
  "subs.nodes": "{n} 个节点 · 上次同步 {t}",
  "subs.refresh": "刷新",
  "subs.edit": "编辑",
  "subs.delete": "删除",
  "subs.confirmDelete": "删除订阅“{name}”及其缓存节点？",
  "subs.addTitle": "添加订阅",
  "subs.editTitle": "编辑：{name}",
  "subs.name": "名称",
  "subs.url": "订阅地址",
  "subs.ua": "自定义 User-Agent",
  "subs.uaHint": "留空 = 使用服务端默认值 (clash.meta)",
  "subs.interval": "刷新间隔（分钟）",
  "subs.include": "保留正则（节点名）",
  "subs.includeHint": "只保留匹配的节点；留空 = 全部保留",
  "subs.exclude": "排除正则（节点名）",
  "subs.headers": "额外请求头（JSON 对象）",
  "subs.headersHint": "例如 {\"Authorization\": \"Bearer …\"}",
  "subs.enabled": "启用",
  "subs.cancel": "取消",
  "subs.save": "保存",
  "subs.saving": "保存中…",
  "subs.headersInvalid": "请求头必须是合法 JSON，例如 {\"X-Token\": \"abc\"}",
  "subs.saveFailed": "保存失败",
  "subs.refreshFailed": "刷新失败",
  "subs.status.never": "未同步",
  "subs.status.ok": "成功",
  "subs.status.error": "失败",

  "nodes.title": "节点（{n}）",
  "nodes.reload": "重新加载",
  "nodes.preview": "预览 sing-box JSON",
  "nodes.empty": "暂无缓存节点。请先添加并刷新订阅。",
  "nodes.colTag": "标签",
  "nodes.colType": "类型",
  "nodes.colServer": "服务器",
  "nodes.colSub": "来源订阅",
  "nodes.colState": "状态",
  "nodes.active": "生效中",
  "nodes.disabled": "已停用",
  "nodes.tailscale": "Tailscale 端点",
  "nodes.previewTitle": "生成的配置预览（敏感信息已脱敏）",
  "nodes.copyJson": "复制 JSON",
  "nodes.close": "关闭",
  "nodes.previewFailed": "预览失败",

  "settings.loading": "加载中…",
  "settings.tsTitle": "Tailscale 端点（sing-box 1.12+）",
  "settings.tsEnable": "启用原生 Tailscale 端点",
  "settings.hostname": "主机名",
  "settings.hostnameHint": "在 tailnet 中显示的节点名",
  "settings.magicdns": "MagicDNS 后缀",
  "settings.magicdnsHint": "该后缀的 DNS 与路由都走 Tailscale",
  "settings.exitNode": "出口节点（名称或 IP）",
  "settings.exitNodeHint": "留空 = 不使用出口节点",
  "settings.controlUrl": "控制地址（Headscale）",
  "settings.controlUrlHint": "留空 = 官方 Tailscale 控制面",
  "settings.subnets": "额外 tailnet 子网（CIDR，逗号分隔）",
  "settings.subnetsHint": "100.64.0.0/10 始终走 Tailscale",
  "settings.acceptRoutes": "接受广播的路由",
  "settings.lanAccess": "出口节点：允许访问局域网",
  "settings.ephemeral": "临时节点",
  "settings.authKey": "Auth key（可选，不推荐）",
  "settings.authKeyHint": "留空即可：首次连接时 SFA 会给出交互式 Tailscale 登录链接。",
  "settings.authKeyWarn":
    "⚠ 内嵌在订阅 JSON 里的 auth key 对任何持有订阅地址的人可见，拿到它的人都能加入你的 tailnet。建议使用交互式登录；若必须使用，请用一次性、临时、预审批的 key，并在设备注册后立即撤销。",
  "settings.routingTitle": "路由策略",
  "settings.mode": "模式",
  "settings.modeCn": "国内直连 — 国内域名/IP 直连，其余走代理",
  "settings.modeGlobal": "全局代理 — 全部走代理（局域网 / tailnet 仍直连）",
  "settings.blockAds": "屏蔽广告（geosite 广告规则集）",
  "settings.blockQuic": "屏蔽 QUIC（UDP/443）",
  "settings.fakeip": "对代理查询使用 Fake-IP DNS",
  "settings.customRules": "自定义规则（在 CN / 全局回退规则之前生效）",
  "settings.addRule": "添加规则",
  "settings.noRules": "暂无自定义规则。",
  "settings.globalInclude": "全局保留正则（节点名）",
  "settings.globalIncludeHint": "对所有订阅生效",
  "settings.globalExclude": "全局排除正则（节点名）",
  "settings.save": "保存设置",
  "settings.saving": "保存中…",
  "settings.saved": "已保存 ✓",
  "settings.saveFailed": "保存失败",
  "settings.rule.proxy": "代理",
  "settings.rule.direct": "直连",
  "settings.rule.reject": "拒绝",

  "tokens.createTitle": "创建访问令牌",
  "tokens.deviceName": "设备名称",
  "tokens.deviceHint": "例如 Pixel Phone、Tablet、Laptop",
  "tokens.create": "创建令牌",
  "tokens.note": "令牌仅用于拉取订阅，不会暴露管理员账号。可随时按设备撤销或轮换。",
  "tokens.listTitle": "访问令牌（{n}）",
  "tokens.empty": "还没有令牌。创建一个以获取设备可用的订阅地址。",
  "tokens.created": "创建于 {t}",
  "tokens.copyUrl": "复制地址",
  "tokens.copyLink": "复制 SFA 链接",
  "tokens.hideQr": "隐藏二维码",
  "tokens.showQr": "二维码",
  "tokens.rotate": "轮换",
  "tokens.revoke": "撤销",
  "tokens.confirmRotate": "轮换令牌“{name}”？使用旧地址的设备需要重新导入。",
  "tokens.confirmRevoke": "撤销令牌“{name}”？其订阅地址将立即失效。",
  "tokens.rendering": "正在生成二维码…",
  "tokens.sfaHelp":
    "SFA（sing-box for Android）：Profiles → New Profile → Type: Remote → 粘贴地址，或使用下面的一键导入链接。二维码内容是纯订阅地址，可手动填入。",
  "tokens.createFailed": "创建失败",

  "account.title": "管理员账号",
  "account.signedIn": "当前登录",
  "account.signOut": "退出登录",
  "account.changeTitle": "修改管理员密码",
  "account.current": "当前密码",
  "account.new": "新密码",
  "account.newHint": "至少 8 个字符。修改后所有会话都会退出。",
  "account.confirm": "确认新密码",
  "account.mismatch": "两次输入的新密码不一致",
  "account.updated": "已更新，其他所有会话已退出。",
  "account.updateFailed": "更新失败",
  "account.update": "更新",
};

const dict: Record<Lang, Record<Key, string>> = { en, zh };
const STORAGE_KEY = "sbh-lang";

export type I18n = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: Key, params?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18n | null>(null);

function initialLang(): Lang {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "zh" || saved === "en") return saved;
  return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    localStorage.setItem(STORAGE_KEY, lang);
  }, [lang]);

  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang,
      t: (key, params) => {
        let text = dict[lang][key] ?? en[key];
        if (params) {
          for (const [name, v] of Object.entries(params)) {
            text = text.replaceAll(`{${name}}`, String(v));
          }
        }
        return text;
      },
    }),
    [lang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}