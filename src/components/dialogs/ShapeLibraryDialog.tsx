"use client";
import { useMemo, useState } from "react";
import { SHAPE_CATEGORIES, type ShapeCategory } from "@/lib/shapes/types";
import { SHAPES, searchShapes } from "@/lib/shapes/catalog";
import { DEFAULT_SHAPE_COLORS, shapeSvg } from "@/lib/shapes/instantiate";
import { insertShape } from "@/store/shape-actions";
import { useEditor } from "@/store/editor";
import { Dialog } from "../ui/Dialog";
import { Button, SelectField } from "../ui/primitives";

/** Bibliothèque de formes vectorielles originales : recherche, couleurs, insertion en calques éditables. */
export function ShapeLibraryDialog({ onClose }: { onClose: () => void }) {
  const hasFace = useEditor((s) => !!s.history);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<ShapeCategory | "">("");
  const [main, setMain] = useState(DEFAULT_SHAPE_COLORS.main);
  const [accent, setAccent] = useState(DEFAULT_SHAPE_COLORS.accent);
  const [dark, setDark] = useState(DEFAULT_SHAPE_COLORS.dark);
  const list = useMemo(() => (q.trim() || cat ? searchShapes(q, cat) : SHAPES), [q, cat]);
  const colors = { main, accent, dark };
  const shown = list.slice(0, 240);
  return (
    <Dialog title={`Bibliothèque de formes (${SHAPES.length})`} onClose={onClose} width={900} footer={<Button onClick={onClose}>Fermer</Button>}>
      <div className="space-y-3 text-xs" data-testid="shapes-dialog">
        <div className="flex flex-wrap items-center gap-3">
          <input aria-label="Rechercher une forme" placeholder="Rechercher : flamme, coin, écu, étoile…" className="w-64 rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 py-1" value={q} onChange={(e) => setQ(e.target.value)} data-testid="shapes-search" />
          <SelectField label="Catégorie" testId="shapes-category" value={cat} options={[{ value: "", label: "Toutes les catégories" }, ...Object.entries(SHAPE_CATEGORIES).map(([value, label]) => ({ value: value as ShapeCategory, label }))]} onChange={setCat} />
          {([["Principale", main, setMain], ["Accent", accent, setAccent], ["Sombre", dark, setDark]] as const).map(([lbl, v, set]) => (
            <label key={lbl} className="flex items-center gap-1">{lbl} <input type="color" aria-label={`Couleur ${lbl.toLowerCase()}`} value={v} onChange={(e) => set(e.target.value.toUpperCase())} className="h-6 w-8 cursor-pointer rounded border border-[var(--border)] bg-transparent" /></label>
          ))}
        </div>
        <p className="text-[11px] text-[var(--muted)]">{list.length} forme(s). Cliquez pour l'ajouter au centre de la face : elle devient un groupe de calques vectoriels, entièrement modifiables (couleurs, taille, forme). L'assistant IA utilise les mêmes identifiants.</p>
        <ul className="grid max-h-[55vh] grid-cols-8 gap-2 overflow-y-auto pr-1" data-testid="shapes-grid">
          {shown.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                disabled={!hasFace}
                title={`${d.name} — ${d.id}`}
                aria-label={`Ajouter ${d.name}`}
                className="flex w-full flex-col items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--panel-2)] p-1.5 hover:border-[var(--accent)] disabled:opacity-50"
                onClick={() => {
                  if (insertShape(d.id, colors)) onClose();
                }}
                data-testid="shape-item"
                data-shape-id={d.id}
              >
                <span className="flex h-14 w-full items-center justify-center [&>svg]:max-h-14 [&>svg]:max-w-full" dangerouslySetInnerHTML={{ __html: shapeSvg(d, 56, colors) }} />
                <span className="line-clamp-2 text-center text-[10px] leading-tight">{d.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {list.length > shown.length && <p className="text-[11px] text-[var(--muted)]">Affinez la recherche pour voir les {list.length - shown.length} autres formes.</p>}
      </div>
    </Dialog>
  );
}
