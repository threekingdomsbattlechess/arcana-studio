"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/community/client";
import { useCommunity } from "@/store/community";
import { Dialog } from "../ui/Dialog";
import { Button } from "../ui/primitives";
import { ErrorText, fieldCls } from "./parts";

/** Sécurité du compte : mot de passe, sessions ouvertes. */
export function AccountDialog({ onClose }: { onClose: () => void }) {
  const me = useCommunity((s) => s.me);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [sessions, setSessions] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ count: number }>("/api/auth/sessions").then((r) => setSessions(r.count)).catch(() => undefined);
  }, [info]);
  if (!me) return null;

  const change = async () => {
    setError(null);
    setInfo(null);
    if (next !== confirm) return setError("Les deux nouveaux mots de passe ne correspondent pas.");
    setBusy(true);
    try {
      const r = await api<{ closedSessions: number }>("/api/auth/password", { body: { current, next } });
      setCurrent("");
      setNext("");
      setConfirm("");
      setInfo(`Mot de passe modifié.${r.closedSessions ? ` ${r.closedSessions} autre(s) session(s) fermée(s).` : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const logoutAll = async () => {
    setBusy(true);
    try {
      await api("/api/auth/logout-all", { body: {} });
      useCommunity.getState().set({ me: null, notifications: [], unread: 0, open: null });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Sécurité du compte" onClose={onClose} width={440} footer={<Button onClick={onClose}>Fermer</Button>}>
      <div className="space-y-4" data-testid="account-dialog">
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void change(); }}>
          <h3 className="text-xs font-semibold">Changer le mot de passe</h3>
          <input type="text" autoComplete="username" value={me.username} readOnly hidden />
          <label className="block text-xs">Mot de passe actuel
            <input className={fieldCls} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} data-testid="account-current" />
          </label>
          <label className="block text-xs">Nouveau mot de passe (10 caractères minimum)
            <input className={fieldCls} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} data-testid="account-next" />
          </label>
          <label className="block text-xs">Confirmer le nouveau mot de passe
            <input className={fieldCls} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} data-testid="account-confirm" />
          </label>
          <Button type="submit" variant="primary" size="sm" disabled={busy || !current || !next} data-testid="account-change">Modifier le mot de passe</Button>
          <p className="text-[10px] text-[var(--muted)]">Les autres appareils connectés à ce compte seront déconnectés.</p>
        </form>
        {info && <p className="text-xs text-emerald-500" role="status" data-testid="account-info">{info}</p>}
        <ErrorText error={error} testId="account-error" />
        <div className="space-y-1 border-t border-[var(--border)] pt-3">
          <h3 className="text-xs font-semibold">Sessions</h3>
          <p className="text-xs text-[var(--muted)]" data-testid="account-sessions">{sessions === null ? "…" : `${sessions} session(s) ouverte(s) sur ce compte.`}</p>
          <Button size="sm" variant="danger" disabled={busy} onClick={() => void logoutAll()} data-testid="account-logout-all">Se déconnecter de tous les appareils</Button>
        </div>
      </div>
    </Dialog>
  );
}
