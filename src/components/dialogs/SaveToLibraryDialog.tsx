"use client";
import { useEffect, useState } from "react";
import { getItem } from "@/lib/library/store";
import { useCard, useProject } from "@/store/editor";
import { useSettings } from "@/store/settings";
import { saveCardAsTemplate, saveFrameToLibrary, savePalette, saveSelectionAsElement } from "@/store/library-actions";
import { Dialog } from "../ui/Dialog";
import { Button, Row, TextField } from "../ui/primitives";
import { ColorSwatch } from "../color/ColorPicker";

export type SaveKind = "saveFrame" | "saveTemplate" | "saveElement" | "savePalette";

const TITLES: Record<SaveKind, string> = {
  saveFrame: "Enregistrer le cadre dans ma bibliothèque",
  saveTemplate: "Enregistrer la carte comme modèle",
  saveElement: "Enregistrer la sélection comme élément",
  savePalette: "Enregistrer une palette",
};

export function SaveToLibraryDialog({ kind, onClose }: { kind: SaveKind; onClose: () => void }) {
  const project = useProject();
  const card = useCard();
  const favorites = useSettings((s) => s.favoriteColors);
  const [name, setName] = useState(kind === "saveFrame" || kind === "saveTemplate" ? (project?.title ?? "") : kind === "savePalette" ? "Ma palette" : "Élément");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const linkedId = kind === "saveFrame" && project?.kind === "frame" ? card?.metadata.libraryItemId : undefined;
  const isUpdate = !!linkedId;

  // Mise à jour d'un cadre lié : on part du nom et des étiquettes de la ressource existante.
  useEffect(() => {
    if (!linkedId) return;
    let alive = true;
    void getItem(linkedId).then((item) => {
      if (!alive || !item) return;
      setName(item.name);
      setTags(item.tags.join(", "));
    });
    return () => { alive = false; };
  }, [linkedId]);

  const save = async () => {
    setBusy(true);
    const t = tags.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 30);
    if (kind === "saveFrame") await saveFrameToLibrary(name, t);
    if (kind === "saveTemplate") await saveCardAsTemplate(name);
    if (kind === "saveElement") await saveSelectionAsElement(name);
    if (kind === "savePalette") await savePalette(name, favorites);
    setBusy(false);
    onClose();
  };

  return (
    <Dialog title={TITLES[kind]} onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={busy} onClick={() => void save()} data-testid="confirm-save-library">{isUpdate ? "Mettre à jour" : "Enregistrer"}</Button></>}>
      <div className="space-y-3">
        <Row label="Nom"><TextField label="Nom de la ressource" testId="library-name" value={name} onCommit={setName} /></Row>
        {kind !== "savePalette" && kind !== "saveTemplate" && (
          <Row label="Étiquettes"><TextField label="Étiquettes séparées par des virgules" placeholder="pastel, manga, fleurs" value={tags} onCommit={setTags} /></Row>
        )}
        {kind === "saveFrame" && (
          <p className="text-[11px] text-[var(--muted)]">
            {project?.kind === "frame"
              ? isUpdate
                ? "Ce cadre existe déjà dans votre bibliothèque : il sera mis à jour et la version précédente restera restaurable."
                : "Tous les calques de l'éditeur de cadres sont enregistrés, avec leurs zones transparentes."
              : "Les calques sélectionnés (ou tous les calques si rien n'est sélectionné) forment le cadre, indépendamment de cette carte."}
            {card?.metadata.originName ? ` Variante de « ${card.metadata.originName} » : l'origine est conservée.` : ""}
          </p>
        )}
        {kind === "savePalette" && (
          <div>
            <p className="mb-1 text-[11px] text-[var(--muted)]">La palette reprend vos couleurs favorites ({favorites.length}). Ajoutez-en avec l&apos;étoile du sélecteur de couleur.</p>
            <div className="flex flex-wrap gap-1">{favorites.map((c) => <ColorSwatch key={c} color={c} />)}</div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
