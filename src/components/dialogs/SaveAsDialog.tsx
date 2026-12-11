"use client";
import { useState } from "react";
import { useProject } from "@/store/editor";
import { saveAs } from "@/store/persistence";
import { Dialog } from "../ui/Dialog";
import { Button, Row, TextField } from "../ui/primitives";

export function SaveAsDialog({ onClose }: { onClose: () => void }) {
  const project = useProject();
  const [title, setTitle] = useState(project ? `${project.title} (copie)` : "");
  return (
    <Dialog title="Enregistrer sous" onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={async () => { await saveAs(title); onClose(); }}>Enregistrer la copie</Button></>}>
      <Row label="Nom"><TextField label="Nom de la copie" value={title} onCommit={setTitle} /></Row>
      <p className="mt-2 text-[11px] text-[var(--muted)]">Une copie indépendante est créée et ouverte ; l&apos;original reste inchangé.</p>
    </Dialog>
  );
}
