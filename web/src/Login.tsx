import { type FormEvent, useState } from "react";
import { api } from "./api";
import { useI18n } from "./i18n";
import { Button, Card, ErrorText, Field, Input } from "./ui";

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
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-center text-2xl font-bold">singbox-sub-hub</h1>
        <p className="mb-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
          {setup ? t("login.setup") : t("login.signin")}
        </p>
        <Card>
          <form onSubmit={submit} className="space-y-3">
            <Field label={t("login.username")}>
              <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus />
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
                <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
              </Field>
            )}
            <ErrorText>{error}</ErrorText>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "…" : setup ? t("login.create") : t("login.submit")}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}