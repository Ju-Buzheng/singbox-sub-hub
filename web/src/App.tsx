import { useCallback, useEffect, useState } from "react";
import { api, UNAUTHORIZED_EVENT, type Profile } from "./api";
import { prefetch } from "./data";
import { Account } from "./Account";
import { useI18n, type Key } from "./i18n";
import { Login } from "./Login";
import { Nodes } from "./Nodes";
import { SettingsPage } from "./SettingsPage";
import { Subscriptions } from "./Subscriptions";
import { Tokens } from "./Tokens";
import { Avatar, Button } from "./ui";

type Tab = "subscriptions" | "nodes" | "settings" | "tokens" | "account";

const TABS: { id: Tab; label: Key }[] = [
  { id: "subscriptions", label: "tab.subscriptions" },
  { id: "nodes", label: "tab.nodes" },
  { id: "settings", label: "tab.settings" },
  { id: "tokens", label: "tab.tokens" },
  { id: "account", label: "tab.account" },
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

  const controls = (
    <div className="flex items-center gap-1">
      <Button variant="ghost" onClick={() => setLang(lang === "en" ? "zh" : "en")}>
        {lang === "en" ? "中文" : "EN"}
      </Button>
      <Button variant="ghost" onClick={toggle} aria-label="Toggle dark mode">
        {dark ? t("theme.light") : t("theme.dark")}
      </Button>
    </div>
  );

  if (state === "loading") {
    return <div className="flex min-h-screen items-center justify-center text-sm text-zinc-500">{t("app.loading")}</div>;
  }
  if (state === "setup" || state === "login") {
    return (
      <div className="relative">
        <div className="absolute right-4 top-4">{controls}</div>
        <Login setup={state === "setup"} onAuthed={() => setState("ready")} />
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">
          singbox-sub-hub
          <span className="ml-2 align-middle text-xs font-normal text-zinc-400">{t("app.subtitle")}</span>
        </h1>
        <div className="ml-auto flex items-center gap-2">
          {profile && (
            <button
              onClick={() => setTab("account")}
              className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
              title={t("tab.account")}
            >
              <Avatar src={profile.avatar || undefined} name={profile.nickname || profile.username} />
              <span className="max-w-40 truncate text-sm font-medium">{profile.nickname || profile.username}</span>
            </button>
          )}
          {controls}
        </div>
      </header>

      <nav className="mb-6 flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-800">
        {TABS.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              tab === item.id
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            }`}
          >
            {t(item.label)}
          </button>
        ))}
      </nav>

      <main>
        {tab === "subscriptions" && <Subscriptions />}
        {tab === "nodes" && <Nodes />}
        {tab === "settings" && <SettingsPage />}
        {tab === "tokens" && <Tokens />}
        {tab === "account" && <Account profile={profile} onProfile={setProfile} onLogout={() => setState("login")} />}
      </main>

      <footer className="mt-10 text-center text-xs text-zinc-400 dark:text-zinc-600">{t("app.footer")}</footer>
    </div>
  );
}