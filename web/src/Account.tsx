import { type FormEvent, useEffect, useState } from "react";
import { api } from "./api";
import { useI18n } from "./i18n";
import { Button, Card, ErrorText, Field, Input } from "./ui";

export function Account({ onLogout }: { onLogout: () => void }) {
  const { t } = useI18n();
  const [username, setUsername] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ username: string }>("/api/me")
      .then((d) => setUsername(d.username))
      .catch((e) => setError(String(e)));
  }, []);

  async function changePw(e: FormEvent) {
    e.preventDefault();
    setError("");
    setOk("");
    if (next !== confirm) {
      setError(t("account.mismatch"));
      return;
    }
    setBusy(true);
    try {
      await api("/api/account/password", {
        method: "POST",
        body: JSON.stringify({ current, new: next }),
      });
      setCurrent("");
      setNext("");
      setConfirm("");
      setOk(t("account.updated"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("account.updateFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await api("/api/logout", { method: "POST", body: "{}" });
    onLogout();
  }

  return (
    <div className="space-y-4">
      <Card title={t("account.title")}>
        <p className="text-sm">
          {t("account.signedIn")} <strong>{username || "…"}</strong>
        </p>
        <div className="mt-3">
          <Button variant="secondary" onClick={logout}>{t("account.signOut")}</Button>
        </div>
      </Card>

      <Card title={t("account.changeTitle")}>
        <form onSubmit={changePw} className="max-w-sm space-y-3">
          <Field label={t("account.current")}>
            <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          </Field>
          <Field label={t("account.new")} hint={t("account.newHint")}>
            <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
          </Field>
          <Field label={t("account.confirm")}>
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
          </Field>
          <ErrorText>{error}</ErrorText>
          {ok && <p className="text-sm text-emerald-600 dark:text-emerald-400">{ok}</p>}
          <Button type="submit" disabled={busy}>{busy ? "…" : t("account.update")}</Button>
        </form>
      </Card>
    </div>
  );
}