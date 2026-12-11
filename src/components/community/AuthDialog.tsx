"use client";
import { useState } from "react";
import { Dialog } from "../ui/Dialog";
import { Button, cx } from "../ui/primitives";
import { api } from "@/lib/community/client";
import type { Me } from "@/lib/community/types";
import { refreshNotifications, useCommunity } from "@/store/community";
import { ErrorText, fieldCls } from "./parts";

/** Connexion et inscription (comptes stockés sur le serveur de l'application). */
export function AuthDialog({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [login, setLogin] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState<null | "form" | "sent">(null);
  const resetAvailable = useCommunity((s) => s.status?.passwordReset ?? false);

  const requestReset = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/password-reset/request", { body: { email } });
      setForgot("sent");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { me } =
        mode === "login"
          ? await api<{ me: Me }>("/api/auth/login", { body: { login, password } })
          : await api<{ me: Me }>("/api/auth/register", { body: { email, username, password } });
      const after = useCommunity.getState().afterLogin;
      useCommunity.getState().set({ me, open: null, afterLogin: null });
      void refreshNotifications();
      after?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (forgot) {
    return (
      <Dialog title="Mot de passe oublié" onClose={onClose} width={420}
        footer={<>{forgot === "form" && <Button variant="primary" disabled={busy || !email} onClick={() => void requestReset()} data-testid="reset-request">Envoyer le lien</Button>}<Button onClick={() => { setForgot(null); setError(null); }}>Retour</Button></>}>
        {forgot === "sent" ? (
          <p className="text-xs" role="status" data-testid="reset-sent">Si un compte correspond à cette adresse, un e-mail contenant un lien de réinitialisation (valable 1 heure) vient d&apos;être envoyé.</p>
        ) : (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void requestReset(); }}>
            <label className="block text-xs">Adresse e-mail du compte
              <input className={fieldCls} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="reset-email" />
            </label>
            <button type="submit" hidden />
            <ErrorText error={error} testId="auth-error" />
          </form>
        )}
      </Dialog>
    );
  }

  return (
    <Dialog title={mode === "login" ? "Connexion" : "Créer un compte"} onClose={onClose} width={420}
      footer={<Button variant="primary" disabled={busy} onClick={() => void submit()} data-testid="auth-submit">{mode === "login" ? "Se connecter" : "Créer mon compte"}</Button>}>
      <div className="mb-3 flex rounded-md border border-[var(--border)] p-0.5" role="tablist">
        {(["login", "register"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} data-testid={`auth-tab-${m}`} onClick={() => { setMode(m); setError(null); }}
            className={cx("flex-1 rounded py-1 text-xs", mode === m ? "bg-[var(--accent)] text-[var(--accent-contrast)]" : "text-[var(--muted)]")}>
            {m === "login" ? "Connexion" : "Inscription"}
          </button>
        ))}
      </div>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {mode === "login" ? (
          <label className="block text-xs">E-mail ou pseudonyme
            <input className={fieldCls} autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} data-testid="auth-login" />
          </label>
        ) : (
          <>
            <label className="block text-xs">Adresse e-mail
              <input className={fieldCls} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="auth-email" />
            </label>
            <label className="block text-xs">Pseudonyme public (unique)
              <input className={fieldCls} autoComplete="nickname" value={username} onChange={(e) => setUsername(e.target.value)} data-testid="auth-username" />
              <span className="text-[10px] text-[var(--muted)]">3 à 24 caractères : lettres, chiffres, « _ » ou « - ». Vos cadres validés porteront ce nom.</span>
            </label>
          </>
        )}
        <label className="block text-xs">Mot de passe
          <input className={fieldCls} type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} data-testid="auth-password" />
          {mode === "register" && <span className="text-[10px] text-[var(--muted)]">10 caractères minimum.</span>}
        </label>
        <button type="submit" hidden />
        <ErrorText error={error} testId="auth-error" />
        {mode === "login" && (resetAvailable ? (
          <button type="button" className="text-[11px] text-[var(--accent)] underline" onClick={() => { setForgot("form"); setError(null); }} data-testid="auth-forgot">Mot de passe oublié ?</button>
        ) : (
          <p className="text-[10px] text-[var(--muted)]">Mot de passe oublié : la réinitialisation par e-mail n&apos;est pas configurée sur ce serveur ; contactez l&apos;administrateur.</p>
        ))}
      </form>
    </Dialog>
  );
}
