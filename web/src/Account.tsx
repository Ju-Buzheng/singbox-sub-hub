import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, type Profile } from "./api";
import { useI18n } from "./i18n";
import { Avatar, Button, Card, ErrorText, Field, Input } from "./ui";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const AVATAR_SIZE = 128;

/** Downscale + center-crop an image file to a small square data URL. */
async function fileToAvatar(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("decode failed"));
      i.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    const side = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    return canvas.toDataURL("image/webp", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function Account({
  profile,
  onProfile,
  onLogout,
}: {
  profile: Profile | null;
  onProfile: (p: Profile) => void;
  onLogout: () => void;
}) {
  const { t } = useI18n();
  const username = profile?.username ?? "";

  // profile (nickname / avatar) form
  const [nickname, setNickname] = useState("");
  const [avatar, setAvatar] = useState("");
  const [pError, setPError] = useState("");
  const [pOk, setPOk] = useState("");
  const [pBusy, setPBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNickname(profile?.nickname ?? "");
    setAvatar(profile?.avatar ?? "");
  }, [profile]);

  // username form
  const [newUsername, setNewUsername] = useState("");
  const [unCurrent, setUnCurrent] = useState("");
  const [unError, setUnError] = useState("");
  const [unOk, setUnOk] = useState("");
  const [unBusy, setUnBusy] = useState(false);

  // password form
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  async function pickAvatar(file: File | undefined) {
    if (!file) return;
    setPError("");
    setPOk("");
    if (!file.type.startsWith("image/")) {
      setPError(t("account.avatarInvalid"));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setPError(t("account.avatarTooLarge"));
      return;
    }
    try {
      setAvatar(await fileToAvatar(file));
    } catch {
      setPError(t("account.avatarInvalid"));
    }
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setPError("");
    setPOk("");
    setPBusy(true);
    try {
      const d = await api<{ nickname: string; avatar: string }>("/api/account/profile", {
        method: "PUT",
        body: JSON.stringify({ nickname, avatar }),
      });
      onProfile({ username, nickname: d.nickname, avatar: d.avatar });
      setPOk(t("account.profileSaved"));
    } catch (err) {
      setPError(err instanceof Error ? err.message : t("account.profileFailed"));
    } finally {
      setPBusy(false);
    }
  }

  async function changeUsername(e: FormEvent) {
    e.preventDefault();
    setUnError("");
    setUnOk("");
    setUnBusy(true);
    try {
      const d = await api<{ username: string }>("/api/account/username", {
        method: "POST",
        body: JSON.stringify({ current: unCurrent, username: newUsername }),
      });
      onProfile({ nickname: profile?.nickname ?? "", avatar: profile?.avatar ?? "", username: d.username });
      setNewUsername("");
      setUnCurrent("");
      setUnOk(t("account.usernameUpdated"));
    } catch (err) {
      setUnError(err instanceof Error ? err.message : t("account.usernameFailed"));
    } finally {
      setUnBusy(false);
    }
  }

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
        <div className="flex items-center gap-3">
          <Avatar src={profile?.avatar || undefined} name={profile?.nickname || username} className="h-12 w-12 text-lg" />
          <div>
            <p className="text-sm">
              {t("account.signedIn")} <strong>{username || "…"}</strong>
            </p>
            {profile?.nickname && <p className="text-xs text-zinc-500">{profile.nickname}</p>}
          </div>
        </div>
        <div className="mt-3">
          <Button variant="secondary" onClick={logout}>{t("account.signOut")}</Button>
        </div>
      </Card>

      <Card title={t("account.profileTitle")}>
        <form onSubmit={saveProfile} className="max-w-sm space-y-3">
          <Field label={t("account.nickname")} hint={t("account.nicknameHint")}>
            <Input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={64} />
          </Field>
          <Field label={t("account.avatar")} hint={t("account.avatarHint")}>
            <div className="flex items-center gap-3">
              <Avatar src={avatar || undefined} name={nickname || username} className="h-16 w-16 text-xl" />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
                  {t("account.avatarPick")}
                </Button>
                {avatar && (
                  <Button type="button" variant="ghost" onClick={() => setAvatar("")}>
                    {t("account.avatarRemove")}
                  </Button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  pickAvatar(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </Field>
          <ErrorText>{pError}</ErrorText>
          {pOk && <p className="text-sm text-emerald-600 dark:text-emerald-400">{pOk}</p>}
          <Button type="submit" disabled={pBusy}>{pBusy ? "…" : t("account.profileSave")}</Button>
        </form>
      </Card>

      <Card title={t("account.usernameTitle")}>
        <form onSubmit={changeUsername} className="max-w-sm space-y-3">
          <Field label={t("account.newUsername")} hint={t("account.usernameHint")}>
            <Input value={newUsername} onChange={(e) => setNewUsername(e.target.value)} maxLength={64} autoComplete="username" required />
          </Field>
          <Field label={t("account.current")}>
            <Input type="password" value={unCurrent} onChange={(e) => setUnCurrent(e.target.value)} autoComplete="current-password" required />
          </Field>
          <ErrorText>{unError}</ErrorText>
          {unOk && <p className="text-sm text-emerald-600 dark:text-emerald-400">{unOk}</p>}
          <Button type="submit" disabled={unBusy}>{unBusy ? "…" : t("account.usernameUpdate")}</Button>
        </form>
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