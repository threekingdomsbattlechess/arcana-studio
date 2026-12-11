"use client";
import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteProject, listProjects, type ProjectSummary } from "@/lib/storage/db";
import { getState } from "@/store/editor";
import { importProjectFile, openStoredProject } from "@/store/persistence";
import { Dialog } from "../ui/Dialog";
import { Button, IconButton } from "../ui/primitives";

export function OpenDialog({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<ProjectSummary[] | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = () => listProjects().then(setItems).catch(() => setItems([]));
  useEffect(() => void refresh(), []);
  const currentId = getState().history?.entries[0]?.project.id;
  return (
    <Dialog title="Ouvrir un projet" onClose={onClose} width={620} footer={<>
      <Button onClick={() => fileRef.current?.click()}>Importer un fichier .arcana.json…</Button>
      <input ref={fileRef} type="file" hidden accept=".json,application/json" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) { await importProjectFile(f); onClose(); }
      }} />
      <Button onClick={onClose}>Fermer</Button>
    </>}>
      {items === null && <p className="text-xs text-[var(--muted)]">Chargement…</p>}
      {items?.length === 0 && <p className="text-xs text-[var(--muted)]">Aucun projet enregistré dans ce navigateur.</p>}
      <ul className="divide-y divide-[var(--border)]" data-testid="project-list">
        {items?.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={async () => { if (await openStoredProject(p.id)) onClose(); }}>
              <div className="truncate text-sm font-medium">{p.title}</div>
              <div className="text-[11px] text-[var(--muted)]">Modifié le {new Date(p.updatedAt).toLocaleString("fr-FR")} · {p.cardCount} carte · {p.layerCount} calque(s)</div>
            </button>
            {confirm === p.id ? (
              <span className="flex items-center gap-1 text-xs">
                Supprimer définitivement ?
                <Button size="sm" variant="danger" onClick={async () => { await deleteProject(p.id); setConfirm(null); void refresh(); }}>Oui</Button>
                <Button size="sm" onClick={() => setConfirm(null)}>Non</Button>
              </span>
            ) : (
              <IconButton label={`Supprimer ${p.title}`} disabled={p.id === currentId} onClick={() => setConfirm(p.id)}><Trash2 size={14} /></IconButton>
            )}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
