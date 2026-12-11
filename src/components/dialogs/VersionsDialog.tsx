"use client";
import { useEffect, useState } from "react";
import { listVersions, type ProjectVersion } from "@/lib/storage/db";
import { useProject } from "@/store/editor";
import { restoreVersion } from "@/store/persistence";
import { Dialog } from "../ui/Dialog";
import { Button } from "../ui/primitives";

export function VersionsDialog({ onClose }: { onClose: () => void }) {
  const project = useProject();
  const [items, setItems] = useState<ProjectVersion[] | null>(null);
  useEffect(() => {
    if (project) listVersions(project.id).then(setItems).catch(() => setItems([]));
  }, [project]);
  return (
    <Dialog title="Versions enregistrées" onClose={onClose} footer={<Button onClick={onClose}>Fermer</Button>}>
      <p className="mb-2 text-[11px] text-[var(--muted)]">Chaque enregistrement manuel (Ctrl+S) crée une version (30 conservées). Restaurer une version la recharge comme état courant ; l&apos;état actuel reste disponible dans les versions s&apos;il a été enregistré.</p>
      {items?.length === 0 && <p className="text-xs text-[var(--muted)]">Aucune version : utilisez « Enregistrer » pour en créer une.</p>}
      <ul className="divide-y divide-[var(--border)]">
        {items?.map((v) => (
          <li key={v.id} className="flex items-center justify-between py-2 text-xs">
            <span>{new Date(v.savedAt).toLocaleString("fr-FR")} — {v.label}</span>
            <Button size="sm" onClick={async () => { await restoreVersion(v); onClose(); }}>Restaurer</Button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
