"use client";
import { useEffect, useMemo, useState } from "react";
import { useEditor } from "@/store/editor";
import { CARD_TYPES } from "@/lib/templates/cardTypes";
import { STYLES } from "@/lib/templates/styles";
import { buildTemplate } from "@/lib/templates/build";
import { createCard, createFace } from "@/lib/document/factory";
import { applyBuiltInTemplate, applyPersonalTemplate } from "@/store/library-actions";
import { listItems } from "@/lib/library/store";
import type { LibraryItem } from "@/lib/library/types";
import { faceThumbnail } from "../canvas/offscreen";
import { paintPreview } from "../color/PaintEditor";
import { Dialog } from "../ui/Dialog";
import { Button, cx } from "../ui/primitives";

const FILTERS = ["tous", "fantasy", "manga", "pastel", "aquarelle", "sketch", "minimaliste", "asie", "futuriste"];

/** Bibliothèque de modèles : familles de cartes × styles graphiques, plus les modèles personnels. */
export function TemplatesDialog({ onClose }: { onClose: () => void }) {
  const hasProject = useEditor((s) => !!s.history);
  const [typeId, setTypeId] = useState("creature");
  const [styleId, setStyleId] = useState("fantasy");
  const [filter, setFilter] = useState("tous");
  const [preview, setPreview] = useState<{ front?: string; back?: string }>({});
  const [mine, setMine] = useState<LibraryItem[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listItems().then((all) => setMine(all.filter((i) => i.payload.kind === "template"))).catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    const built = buildTemplate(typeId, styleId, 63, 88);
    const card = createCard();
    const f = { ...createFace("Recto", built.background), layers: built.front };
    const b = built.back ? { ...createFace("Verso", built.background), layers: built.back } : null;
    Promise.all([faceThumbnail(card, f, {}, 260), b ? faceThumbnail(card, b, {}, 260) : Promise.resolve(undefined)])
      .then(([front, back]) => alive && setPreview({ front, back }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [typeId, styleId]);

  const styles = useMemo(() => STYLES.filter((s) => filter === "tous" || s.tags.includes(filter)), [filter]);
  const type = CARD_TYPES.find((t) => t.id === typeId)!;
  const style = STYLES.find((s) => s.id === styleId)!;

  const go = async (mode: "new" | "replace") => {
    setBusy(true);
    await applyBuiltInTemplate(typeId, styleId, mode, `${type.name} — ${style.name}`);
    setBusy(false);
    onClose();
  };

  return (
    <Dialog title="Modèles" onClose={onClose} width={980} footer={<>
      <Button onClick={onClose}>Fermer</Button>
      {hasProject && <Button disabled={busy} onClick={() => void go("replace")} data-testid="template-replace">Appliquer au recto actuel</Button>}
      <Button variant="primary" disabled={busy} onClick={() => void go("new")} data-testid="template-new">Nouveau projet avec ce modèle</Button>
    </>}>
      <div className="flex gap-4">
        <div className="w-44 shrink-0">
          <h3 className="mb-1 text-[11px] font-semibold text-[var(--muted)] uppercase">Type de carte</h3>
          <ul className="space-y-0.5" role="listbox" aria-label="Type de carte">
            {CARD_TYPES.map((t) => (
              <li key={t.id}>
                <button type="button" role="option" aria-selected={t.id === typeId} data-testid={`type-${t.id}`} onClick={() => setTypeId(t.id)} className={cx("w-full rounded px-2 py-1 text-left text-xs", t.id === typeId ? "bg-[var(--accent)] text-[var(--accent-contrast)]" : "hover:bg-[var(--panel-3)]")}>
                  {t.name}
                </button>
              </li>
            ))}
          </ul>
          {mine.length > 0 && (
            <>
              <h3 className="mt-4 mb-1 text-[11px] font-semibold text-[var(--muted)] uppercase">Mes modèles</h3>
              <ul className="space-y-0.5">
                {mine.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="w-full truncate rounded px-2 py-1 text-left text-xs hover:bg-[var(--panel-3)]" onClick={async () => { await applyPersonalTemplate(m); onClose(); }} title="Créer un projet à partir de ce modèle">
                      {m.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label="Filtrer les styles">
            {FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cx("rounded-full border px-2.5 py-0.5 text-[11px] capitalize", filter === f ? "border-[var(--accent)] bg-[var(--accent)]/20" : "border-[var(--border)] hover:bg-[var(--panel-3)]")}>
                {f}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-2" role="listbox" aria-label="Style">
            {styles.map((s) => (
              <button key={s.id} type="button" role="option" aria-selected={s.id === styleId} data-testid={`style-${s.id}`} onClick={() => setStyleId(s.id)} className={cx("overflow-hidden rounded-lg border text-left", s.id === styleId ? "border-[var(--accent)] ring-2 ring-[var(--accent)]" : "border-[var(--border)] hover:border-[var(--accent)]")}>
                <div className="flex h-12">
                  <span className="w-1/3" style={{ background: paintPreview(s.outer.kind === "none" ? s.art : s.outer) }} />
                  <span className="w-1/3" style={{ background: paintPreview(s.frame.kind === "none" ? s.art : s.frame) }} />
                  <span className="w-1/3" style={{ background: paintPreview(s.art) }} />
                </div>
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="text-xs">{s.name}</span>
                  <span className="h-3 w-3 rounded-full" style={{ background: s.accent }} />
                </div>
              </button>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-[var(--muted)]">Styles et cadres originaux, construits en calques éditables (aucune image) : chaque élément reste modifiable, déplaçable ou supprimable après application.</p>
        </div>
        <div className="w-56 shrink-0 space-y-2">
          <div className="text-xs font-semibold">{type.name} · {style.name}</div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview.front && <img src={preview.front} alt="Aperçu du recto" data-testid="template-preview" className="w-full rounded-lg shadow" />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview.back && <img src={preview.back} alt="Aperçu du verso" className="w-full rounded-lg shadow" />}
        </div>
      </div>
    </Dialog>
  );
}
