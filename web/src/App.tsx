import { type ReactNode, useCallback, useEffect, useState } from "react";
import { api, UNAUTHORIZED_EVENT, type Profile } from "./api";
import { prefetch } from "./data";
import { Account } from "./Account";
import { BrandIcon } from "./BrandIcon";
import { useI18n, type Key } from "./i18n";
import { IconGlobe, IconKey, IconLayers, IconMoon, IconRoute, IconServer, IconSun, IconTailscale } from "./Icons";
import { Login } from "./Login";
import { Nodes } from "./Nodes";
import { RoutingPage } from "./RoutingPage";
import { Subscriptions } from "./Subscriptions";
import { TailscalePage } from "./TailscalePage";
import { Tokens } from "./Tokens";
import { Avatar } from "./ui";

type Tab = "subscriptions" | "nodes" | "tailscale" | "routing" | "tokens" | "account";

const NAV_TABS: { id: Exclude<Tab, "account">; label: Key; icon: ReactNode }[] = [
  { id: "subscriptions", label: "tab.subscriptions", icon: <IconLayers className="h-4 w-4 shrink-0" /> },
  { id: "nodes", label: "tab.nodes", icon: <IconServer className="h-4 w-4 shrink-0" /> },
  { id: "tailscale", label: "tab.tailscale", icon: <IconTailscale className="h-4 w-4 shrink-0" /> },
  { id: "routing", label: "tab.routing", icon: <IconRoute className="h-4 w-4 shrink-0" /> },
  { id: "tokens", label: "tab.tokens", icon: <IconKey className="h-4 w-4 shrink-0" /> },
];

function useTheme() {
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem("sbh-theme");
    if (saved) return saved === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("sbh-theme", dark ? "dark" : "light");
  }, [dark]);
  return { dark, toggle: () => setDark((d) => !d) };
}

export default function App() {
  const [state, setState] = useState<"loading" | "setup" | "login" | "ready">("loading");
  const [tab, setTab] = useState<Tab>("subscriptions");
  const [profile, setProfile] = useState<Profile | null>(null);
  const { dark, toggle } = useTheme();
  const { t, lang, setLang } = useI18n();

  const check = useCallback(async () => {
    try {
      const s = await api<{ initialized: boolean; authenticated: boolean }>("/api/status");
      setState(!s.initialized ? "setup" : s.authenticated ? "ready" : "login");
    } catch {
      setState("login");
    }
  }, []);

  useEffect(() => {
    check();
    const onUnauth = () => setState("login");
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauth);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauth);
  }, [check]);

  useEffect(() => {
    if (state !== "ready") {
      setProfile(null);
      return;
    }
    api<Profile>("/api/me").then(setProfile).catch(() => {});
    // Warm the two list tabs so their first open usually finds data ready.
    prefetch("subs", "/api/subscriptions");
    prefetch("nodes", "/api/nodes");
  }, [state]);

  const displayName = profile?.nickname || profile?.username || t("tab.account");

  const compactUtilities = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setLang(lang === "en" ? "zh" : "en")}
        aria-label={t("lang.toggleAria")}
        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-transparent px-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
      >
        <IconGlobe className="h-3.5 w-3.5" />
        <span>{lang === "en" ? "中文" : "EN"}</span>
      </button>
      <button
        type="button"
        onClick={toggle}
        aria-label={t("theme.toggleAria")}
        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
      >
        {dark ? <IconSun className="h-4 w-4" /> : <IconMoon className="h-4 w-4" />}
      </button>
    </div>
  );

  if (state === "loading") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--canvas)] text-sm text-[var(--ink-secondary)]">
        <BrandIcon className="h-11 w-11" />
        <span>{t("app.loading")}</span>
      </div>
    );
  }

  if (state === "setup" || state === "login") {
    return (
      <div className="relative min-h-screen">
        <div className="fixed right-4 top-4 z-10 rounded-xl border border-[var(--border)] bg-[var(--surface)]/90 px-1.5 py-1 backdrop-blur">
          {compactUtilities}
        </div>
        <Login setup={state === "setup"} onAuthed={() => setState("ready")} />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--canvas)] lg:flex-row">
      {/* Desktop persistent left rail */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-r lg:border-[var(--border)] lg:bg-[var(--surface)]">
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-4">
          <BrandIcon className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-[var(--ink)]">
              singbox-sub-hub
            </div>
            <div className="truncate text-xs text-[var(--ink-muted)]">{t("app.subtitle")}</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
          {NAV_TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-current={active ? "page" : undefined}
                className={`relative flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[var(--accent)]"
                  />
                )}
                {item.icon}
                <span className="truncate">{t(item.label)}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-[var(--border)] p-3">
          <button
            type="button"
            onClick={() => setTab("account")}
            aria-current={tab === "account" ? "page" : undefined}
            className={`relative flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
              tab === "account"
                ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                : "text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            }`}
          >
            {tab === "account" && (
              <span
                aria-hidden="true"
                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[var(--accent)]"
              />
            )}
            <Avatar
              src={profile?.avatar || undefined}
              name={displayName}
              className="h-8 w-8 text-xs"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium leading-tight">{displayName}</div>
              <div className="truncate text-xs text-[var(--ink-muted)]">{t("tab.account")}</div>
            </div>
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setLang(lang === "en" ? "zh" : "en")}
              aria-label={t("lang.toggleAria")}
              className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]/60 px-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
            >
              <IconGlobe className="h-3.5 w-3.5" />
              <span>{lang === "en" ? "中文" : "EN"}</span>
            </button>
            <button
              type="button"
              onClick={toggle}
              aria-label={t("theme.toggleAria")}
              className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]/60 px-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
            >
              {dark ? <IconSun className="h-3.5 w-3.5" /> : <IconMoon className="h-3.5 w-3.5" />}
              <span>{dark ? t("theme.light") : t("theme.dark")}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile / tablet sticky header + scrollable tab bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandIcon className="h-8 w-8 shrink-0" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold leading-tight text-[var(--ink)]">
                singbox-sub-hub
              </div>
              <div className="truncate text-[11px] text-[var(--ink-muted)]">{t("app.subtitle")}</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {compactUtilities}
            <button
              type="button"
              onClick={() => setTab("account")}
              aria-label={t("tab.account")}
              className={`rounded-full p-0.5 transition-colors ${
                tab === "account" ? "ring-2 ring-[var(--accent)]" : ""
              }`}
            >
              <Avatar
                src={profile?.avatar || undefined}
                name={displayName}
                className="h-7 w-7 text-xs"
              />
            </button>
          </div>
        </div>
        <nav
          className="flex gap-1 overflow-x-auto px-3 pb-0"
          aria-label="Primary navigation"
        >
          {[...NAV_TABS, { id: "account" as const, label: "tab.account" as Key, icon: null }].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "border-[var(--accent)] text-[var(--accent-ink)]"
                    : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                {item.icon}
                <span>{t(item.label)}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {tab === "subscriptions" && <Subscriptions />}
          {tab === "nodes" && <Nodes />}
          {/* Both settings tabs stay mounted so an unsaved draft survives switching between them. */}
          <div hidden={tab !== "tailscale"}>
            <TailscalePage />
          </div>
          <div hidden={tab !== "routing"}>
            <RoutingPage />
          </div>
          {tab === "tokens" && <Tokens />}
          {tab === "account" && (
            <Account profile={profile} onProfile={setProfile} onLogout={() => setState("login")} />
          )}
        </main>

        <footer className="mx-auto w-full max-w-5xl border-t border-[var(--border)] px-4 py-4 text-xs text-[var(--ink-muted)] sm:px-8">
          {t("app.footer")}
        </footer>
      </div>
    </div>
  );
}
