"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Award, LogOut, ShieldCheck } from "lucide-react";
import { Dialog } from "../ui/Dialog";
import { Button, cx } from "../ui/primitives";
import { api, previewUrl } from "@/lib/community/client";
import type { Me, ProfileResponse } from "@/lib/community/types";
import { logout, useCommunity } from "@/store/community";
import { Avatar, ErrorText, Spinner, fieldCls, fmtDate } from "./parts";

/** Profil public (statistiques, distinctions, galerie) et modification de son propre profil. */
export function ProfileDialog({ onClose }: { onClose: () => void }) {
  const me = useCommunity((s) => s.me);
  const name = useCommunity((s) => s.profileName) ?? me?.username ?? null;
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!name) return;
    api<ProfileResponse>(`/api/users/${encodeURIComponent(name)}`).then(setProfile).catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [name]);
  useEffect(load, [load]);
  const own = !!me && profile?.id === me.id;

  return (
    <Dialog title={own ? "Mon profil" : `Profil de ${name ?? ""}`} onClose={onClose} width={760}>
      <ErrorText error={error} />
      {!profile ? !error && <Spinner label="Chargement du profil…" /> : (
        <div className="space-y-4" data-testid="profile">
          <div className="flex items-center gap-3">
            <Avatar userId={profile.id} has={profile.hasAvatar} size={56} />
            <div>
              <h3 className="text-base font-semibold" data-testid="profile-username">{profile.username}</h3>
              <p className="text-xs text-[var(--muted)]">Inscrit le {fmtDate(profile.createdAt)}</p>
              {profile.bio && <p className="mt-1 text-xs">{profile.bio}</p>}
            </div>
            {own && <Button size="sm" className="ml-auto" onClick={() => useCommunity.getState().set({ open: "account" })} data-testid="open-account"><ShieldCheck size={13} /> Sécurité du compte</Button>}
            {own && <Button size="sm" onClick={async () => { await logout(); onClose(); }} data-testid="logout"><LogOut size={13} /> Se déconnecter</Button>}
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6" data-testid="profile-stats">
            {([
              ["Cadres proposés", profile.stats.proposed],
              ["En attente", profile.stats.pending],
              ["Validés", profile.stats.validated],
              ["Refusés", profile.stats.rejected],
              ["Votes positifs reçus", profile.stats.positiveReceived],
              ["Utilisations", profile.stats.uses],
            ] as const).map(([k, v]) => (
              <div key={k} className="rounded-md border border-[var(--border)] p-2"><dd className="text-lg font-semibold">{v}</dd><dt className="text-[10px] text-[var(--muted)]">{k}</dt></div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-1" data-testid="profile-badges">
            {profile.badges.length === 0 ? <span className="text-xs text-[var(--muted)]">Aucune distinction pour l&apos;instant (première à 1 cadre validé).</span> :
              profile.badges.map((b) => <span key={b.threshold} className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300"><Award size={12} /> {b.label}</span>)}
          </div>
          {own && me && <EditProfile me={me} onSaved={load} />}
          <section>
            <h4 className="mb-2 text-xs font-semibold">Cadres publiés</h4>
            {profile.gallery.length === 0 ? <p className="text-xs text-[var(--muted)]">Aucun cadre publié.</p> : (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {profile.gallery.map((f) => (
                  <li key={f.id} className="rounded-md border border-[var(--border)] p-1 text-[11px]">
                    <div className="checker flex h-24 items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={previewUrl(f.id)} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
                    </div>
                    <div className="truncate font-medium">{f.publicName}</div>
                    <div className="text-[10px] text-[var(--muted)]">👍 {f.positiveAtValidation} · {f.useCount} util.</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Dialog>
  );
}

function EditProfile({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const [username, setUsername] = useState(me.username);
  const [bio, setBio] = useState(me.bio);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const save = async (patch: { username?: string; bio?: string; avatar?: string | null }) => {
    setError(null);
    setMsg(null);
    try {
      const r = await api<{ me: Me }>("/api/profile", { method: "PATCH", body: patch });
      useCommunity.getState().set({ me: r.me, profileName: r.me.username, avatarVersion: String(Date.now()) });
      setMsg("Profil enregistré.");
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="space-y-2 rounded-md border border-[var(--border)] p-3 text-xs">
      <h4 className="font-semibold">Modifier mon profil</h4>
      <label className="block">Pseudonyme
        <input className={fieldCls} value={username} onChange={(e) => setUsername(e.target.value)} data-testid="profile-edit-username" />
        <span className="text-[10px] text-[var(--muted)]">Les noms de vos cadres déjà publiés ne changent pas ; les suivants utiliseront le nouveau pseudonyme, avec une numérotation continue. Un ancien pseudonyme reste réservé à votre compte.</span>
      </label>
      <label className="block">Présentation
        <textarea className={cx(fieldCls, "h-14 py-1")} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="primary" onClick={() => void save({ username, bio })} data-testid="profile-save">Enregistrer</Button>
        <Button size="sm" onClick={() => fileRef.current?.click()}>Changer l&apos;avatar…</Button>
        {me.hasAvatar && <Button size="sm" variant="ghost" onClick={() => void save({ avatar: null })}>Supprimer l&apos;avatar</Button>}
      </div>
      <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp" data-testid="profile-avatar-input" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        if (f.size > 512 * 1024) return setError("Avatar trop volumineux (512 Ko maximum).");
        const url = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
        void save({ avatar: url });
      }} />
      {msg && <p className="text-emerald-300" data-testid="profile-msg">{msg}</p>}
      <ErrorText error={error} testId="profile-error" />
    </section>
  );
}
