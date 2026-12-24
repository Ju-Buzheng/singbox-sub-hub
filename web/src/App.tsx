import { useCallback, useEffect, useState } from "react";
import { api, UNAUTHORIZED_EVENT } from "./api";
import { Account } from "./Account";
import { Login } from "./Login";
import { Nodes } from "./Nodes";
import { SettingsPage } from "./SettingsPage";
import { Subscriptions } from "./Subscriptions";
import { Tokens } from "./Tokens";
import { Button } from "./ui";

type Tab = "subscriptions" | "nodes" | "settings" | "tokens" | "account";

const TABS: { id: Tab; label: string }[] = [
  { id: "subscriptions", label: "Subscriptions" },
  { id: "nodes", label: "Nodes & Preview" },
  { id: "settings", label: "Tailscale & Routing" },
  { id: "tokens", label: "Tokens & Import" },
  { id: "account", label: "Account" },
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
  const { dark, toggle } = useTheme();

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

  const themeButton = (
    <Button variant="ghost" onClick={toggle} aria-label="Toggle dark mode">
      {dark ? "☀ Light" : "☾ Dark"}
    </Button>
  );

  if (state === "loading") {
    return <div className="flex min-h-screen items-center justify-center text-sm text-zinc-500">Loading…</div>;
  }
  if (state === "setup" || state === "login") {
    return (
      <div className="relative">
        <div className="absolute right-4 top-4">{themeButton}</div>
        <Login setup={state === "setup"} onAuthed={() => setState("ready")} />
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">
          singbox-sub-hub
          <span className="ml-2 align-middle text-xs font-normal text-zinc-400">sing-box 1.12+ · Tailscale</span>
        </h1>
        <div className="ml-auto">{themeButton}</div>
      </header>

      <nav className="mb-6 flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-800">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              tab === t.id
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <main>
        {tab === "subscriptions" && <Subscriptions />}
        {tab === "nodes" && <Nodes />}
        {tab === "settings" && <SettingsPage />}
        {tab === "tokens" && <Tokens />}
        {tab === "account" && <Account onLogout={() => setState("login")} />}
      </main>

      <footer className="mt-10 text-center text-xs text-zinc-400 dark:text-zinc-600">
        Self-hosted subscription hub · configs generated for sing-box 1.12+ (SFA compatible)
      </footer>
    </div>
  );
}