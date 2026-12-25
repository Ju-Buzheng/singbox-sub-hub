import { type FormEvent, useState } from "react";
import { api } from "./api";
import { BrandIcon } from "./BrandIcon";
import { useI18n } from "./i18n";
import { Badge, Button, ErrorText, Field, Input } from "./ui";

export function Login({ setup, onAuthed }: { setup: boolean; onAuthed: () => void }) {
  const { t } = useI18n();
  const [username, setUsername] = useState("");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (setup && pw !== confirm) {
      setError(t("login.mismatch"));
      return;
    }
    setBusy(true);
    try {
      await api(setup ? "/api/setup" : "/api/login", {
        method: "POST",
        body: JSON.stringify({ username, password: pw }),
      });
      onAuthed();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("login.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-grid-pattern flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <BrandIcon className="h-12 w-12 shadow-sm rounded-[14px]" />
          <div className="mt-3 text-lg font-semibold tracking-tight text-[var(--ink)]">
            singbox-sub-hub
          </div>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{t("login.brandTagline")}</p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-lg shadow-black/[0.04] sm:p-8 dark:shadow-black/30">
          <div className="mb-5">
            {setup && (
              <div className="mb-2.5">
                <Badge kind="accent" dot>
                  {t("login.setupBadge")}
                </Badge>
              </div>
            )}
            <h1 className="text-lg font-semibold tracking-tight text-[var(--ink)]">
              {setup ? t("login.setupTitle") : t("login.signinTitle")}
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {setup ? t("login.setup") : t("login.signin")}
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <Field label={t("login.username")}>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
                autoFocus
              />
            </Field>
            <Field label={t("login.password")} hint={setup ? t("login.passwordHint") : undefined}>
              <Input
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                autoComplete={setup ? "new-password" : "current-password"}
                required
              />
            </Field>
            {setup && (
              <Field label={t("login.confirm")}>
                <Input
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </Field>
            )}
            <ErrorText>{error}</ErrorText>
            <Button type="submit" disabled={busy} className="mt-1 w-full">
              {busy ? "…" : setup ? t("login.create") : t("login.submit")}
            </Button>
          </form>

          {setup && (
            <p className="mt-4 border-t border-[var(--border)] pt-3.5 text-xs leading-relaxed text-[var(--ink-muted)]">
              {t("login.setupNote")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
