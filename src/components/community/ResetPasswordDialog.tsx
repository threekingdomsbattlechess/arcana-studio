"use client";
import { useState } from "react";
import { api } from "@/lib/community/client";
import { useCommunity } from "@/store/community";
import { Dialog } from "../ui/Dialog";
import { Button } from "../ui/primitives";
import { ErrorText, fieldCls } from "./parts";

/** Nouveau mot de passe depuis le lien reçu par e-mail (?reset=…). */
export function ResetPasswordDialog({ token, onClose }: { token: string; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setError(null);
    if (password !== confirm) return setError("Les deux mots de passe ne correspondent pas.");
    setBusy(true);
    try {
      await api("/api/auth/password-reset/confirm", { body: { token, password } });
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title="Nouveau mot de passe" onClose={onClose} width={420}
      footer={done ? <Button variant="primary" onClick={() => { onClose(); useCommunity.getState().set({ open: "auth" }); }} data-testid="reset-login">Se connecter</Button> : <Button variant="primary" disabled={busy || !password} onClick={() => void submit()} data-testid="reset-confirm">Enregistrer</Button>}>
      {done ? (
        <p className="text-xs" role="status" data-testid="reset-done">Mot de passe modifié. Toutes les sessions du compte ont été fermées : connectez-vous avec le nouveau mot de passe.</p>
      ) : (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label className="block text-xs">Nouveau mot de passe (10 caractères minimum)
            <input className={fieldCls} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="reset-password" />
          </label>
          <label className="block text-xs">Confirmer
            <input className={fieldCls} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} data-testid="reset-password-confirm" />
          </label>
          <button type="submit" hidden />
          <ErrorText error={error} testId="reset-error" />
        </form>
      )}
    </Dialog>
  );
}
