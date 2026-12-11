"use client";
import { useState } from "react";

const field = "mt-0.5 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 text-sm outline-none focus:border-[var(--accent)]";

export function PrivateLogin() {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-arcana-request": "1" }, body: JSON.stringify({ login, password }) });
      const data = (await res.json().catch(() => null)) as { error?: string; me?: { role: string } } | null;
      if (!res.ok) throw new Error(data?.error ?? `Erreur ${res.status}`);
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <form className="space-y-3" onSubmit={submit} data-testid="private-login">
      <label className="block text-xs">E-mail ou pseudonyme
        <input className={field} autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} data-testid="private-login-name" />
      </label>
      <label className="block text-xs">Mot de passe
        <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="private-login-password" />
      </label>
      {error && <p className="text-xs text-[var(--danger)]" role="alert">{error}</p>}
      <button type="submit" disabled={busy || !login || !password} className="h-9 w-full rounded-md bg-[var(--accent)] text-sm font-medium text-[var(--accent-contrast)] disabled:opacity-40" data-testid="private-login-submit">{busy ? "Connexion…" : "Se connecter"}</button>
      <p className="text-[11px] text-[var(--muted)]">Un compte connecté qui n&apos;est pas celui du propriétaire reste redirigé ici.</p>
    </form>
  );
}
