"use client";
import { useCallback, useEffect, useState } from "react";
import { CloudUpload, History, Trash2 } from "lucide-react";
import type { CloudListResponse, CloudProjectSummary, CloudRevision } from "@/lib/cloud/types";
import { useEditor, useProject } from "@/store/editor";
import { useCommunity } from "@/store/community";
import { cloudLink, deleteOnline, listCloud, listCloudRevisions, openOnline, saveOnline } from "@/store/cloud-actions";
import { Dialog } from "../ui/Dialog";
import { Button } from "../ui/primitives";
import { ErrorText, Spinner } from "./parts";

const mb = (b: number) => `${(b / 1048576).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

/** Projets enregistrés sur le serveur : enregistrer le projet ouvert, rouvrir, révisions, suppression. */
export function CloudDialog({ onClose }: { onClose: () => void }) {
  const me = useCommunity((s) => s.me);
  const project = useProject();
  const [data, setData] = useState<CloudListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<CloudProjectSummary | null>(null);
  const [revisionsOf, setRevisionsOf] = useState<{ project: CloudProjectSummary; items: CloudRevision[] } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    listCloud().then(setData).catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(load, [load]);
  if (!me) return null;
  const link = project ? cloudLink(project.id) : null;

  const save = async (force: boolean) => {
    setBusy(true);
    setError(null);
    const r = await saveOnline(force);
    setBusy(false);
    if (r.ok) {
      setConflict(null);
      load();
    } else if ("conflict" in r) setConflict(r.conflict);
    else setError(r.error);
  };
  const open = async (p: CloudProjectSummary, revision?: number) => {
    setBusy(true);
    const ok = await openOnline(p, revision);
    setBusy(false);
    if (ok) {
      useEditor.getState().openDialog(null);
      onClose();
    }
  };

  return (
    <Dialog title="Projets en ligne" onClose={onClose} width={720} footer={<Button onClick={onClose}>Fermer</Button>}>
      <div className="space-y-3" data-testid="cloud-dialog">
        <p className="text-[11px] text-[var(--muted)]">Les projets en ligne sont liés à votre compte <b>{me.username}</b> et accessibles depuis n&apos;importe quel navigateur. Les dernières révisions de chaque projet sont conservées (20 par défaut). Le travail reste aussi enregistré dans ce navigateur.</p>
        {project && (
          <div className="rounded-lg border border-[var(--border)] p-2 text-xs">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{project.title}</div>
                <div className="text-[var(--muted)]" data-testid="cloud-current-status">{link ? `En ligne, révision ${link.revision}` : "Pas encore enregistré en ligne depuis ce navigateur"} · {project.cards.length} carte(s)</div>
              </div>
              <Button variant="primary" size="sm" disabled={busy} onClick={() => void save(false)} data-testid="cloud-save"><CloudUpload size={13} /> Enregistrer en ligne</Button>
            </div>
            {conflict && (
              <div className="mt-2 space-y-2 rounded border border-amber-500/60 bg-amber-500/10 p-2" role="alert" data-testid="cloud-conflict">
                <p>La copie en ligne a changé depuis votre dernière synchronisation (révision {conflict.revision}, {when(conflict.updatedAt)}, « {conflict.title} »).</p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => void save(true)} data-testid="cloud-overwrite">Écraser la version en ligne</Button>
                  <Button size="sm" disabled={busy} onClick={() => void open(conflict)} data-testid="cloud-open-remote">Ouvrir la version en ligne (la copie locale reste dans les versions)</Button>
                  <Button size="sm" onClick={() => setConflict(null)}>Annuler</Button>
                </div>
              </div>
            )}
          </div>
        )}
        <ErrorText error={error} />
        {!data ? !error && <Spinner label="Chargement des projets en ligne…" /> : (
          <>
            <p className="text-[11px] text-[var(--muted)]" data-testid="cloud-usage">{data.usage.projects} / {data.usage.maxProjects} projets · {mb(data.usage.bytes)} utilisés sur {mb(data.usage.maxBytes)} · {mb(data.usage.maxProjectBytes)} maximum par projet</p>
            {data.projects.length === 0 && <p className="py-4 text-center text-xs text-[var(--muted)]">Aucun projet en ligne pour l&apos;instant.</p>}
            <ul className="divide-y divide-[var(--border)]" aria-label="Projets en ligne">
              {data.projects.map((p) => (
                <li key={p.id} className="py-2 text-xs" data-testid="cloud-project" data-cloud-id={p.id}>
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold" data-testid="cloud-project-title">{p.title}</div>
                      <div className="text-[var(--muted)]">Révision {p.revision} · {p.cardCount} carte(s) · {mb(p.sizeBytes)} · {when(p.updatedAt)}{project?.id === p.localId ? " · projet ouvert" : ""}</div>
                    </div>
                    <Button size="sm" disabled={busy} onClick={() => void open(p)} data-testid="cloud-open">Ouvrir</Button>
                    <Button size="sm" aria-label={`Révisions de ${p.title}`} onClick={async () => setRevisionsOf({ project: p, items: await listCloudRevisions(p.id).catch(() => []) })} data-testid="cloud-revisions"><History size={13} /></Button>
                    {confirmDelete === p.id ? (
                      <>
                        <Button size="sm" variant="danger" onClick={async () => { await deleteOnline(p).catch((e) => setError(String(e?.message ?? e))); setConfirmDelete(null); load(); }} data-testid="cloud-delete-confirm">Supprimer définitivement</Button>
                        <Button size="sm" onClick={() => setConfirmDelete(null)}>Non</Button>
                      </>
                    ) : (
                      <Button size="sm" aria-label={`Supprimer ${p.title} du serveur`} onClick={() => setConfirmDelete(p.id)} data-testid="cloud-delete"><Trash2 size={13} /></Button>
                    )}
                  </div>
                  {revisionsOf?.project.id === p.id && (
                    <ul className="mt-2 space-y-1 rounded border border-[var(--border)] p-2" data-testid="cloud-revision-list">
                      {revisionsOf.items.map((r) => (
                        <li key={r.revision} className="flex items-center gap-2">
                          <span className="flex-1">Révision {r.revision} — {when(r.createdAt)} — « {r.title} », {r.cardCount} carte(s)</span>
                          <Button size="sm" disabled={busy} onClick={() => void open(p, r.revision)} data-testid="cloud-open-revision">Ouvrir</Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Dialog>
  );
}
