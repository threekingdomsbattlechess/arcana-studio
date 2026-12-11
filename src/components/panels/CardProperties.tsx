"use client";
import { getState, useCard, useFace } from "@/store/editor";
import type { CardPatch } from "@/lib/operations/types";
import { NumberField, Row, Section, TextField } from "../ui/primitives";
import { PaintEditor } from "../color/PaintEditor";
import { CardMetaFields } from "../collection/CardMetaFields";

/** Propriétés de la carte quand aucun calque n'est sélectionné. */
export function CardProperties() {
  const card = useCard();
  const face = useFace();
  if (!card || !face) return null;
  const set = (patch: CardPatch, label: string) => getState().dispatch([{ type: "update_card", patch }], label);
  return (
    <>
      <Section title="Carte">
        <Row label="Nom">
          <TextField label="Nom de la carte" value={card.name} onCommit={(name) => set({ name: name.trim() || card.name }, "Renommer la carte")} />
        </Row>
        <Row label="Format">
          <NumberField label="Largeur de la carte" testId="card-width" value={card.widthMm} min={5} max={1000} suffix="mm" onChange={(widthMm) => set({ widthMm }, "Largeur de la carte")} />
          <NumberField label="Hauteur de la carte" testId="card-height" value={card.heightMm} min={5} max={1000} suffix="mm" onChange={(heightMm) => set({ heightMm }, "Hauteur de la carte")} />
        </Row>
        <Row label="Coins">
          <NumberField label="Arrondi des coins de la carte" value={card.cornerRadiusMm} min={0} max={100} suffix="mm" onChange={(cornerRadiusMm) => set({ cornerRadiusMm }, "Arrondi de la carte")} />
        </Row>
        <Row label="Fond perdu">
          <NumberField label="Fond perdu" value={card.bleedMm} min={0} max={50} suffix="mm" onChange={(bleedMm) => set({ bleedMm }, "Fond perdu")} />
        </Row>
        <Row label="Marge sécu.">
          <NumberField label="Marge de sécurité" value={card.safeMarginMm} min={0} max={100} suffix="mm" onChange={(safeMarginMm) => set({ safeMarginMm }, "Marge de sécurité")} />
        </Row>
      </Section>
      <Section title="Collection">
        <CardMetaFields card={card} />
      </Section>
      <Section title={`Fond — ${face.label}`}>
        <PaintEditor
          label="Fond"
          testId="card-bg"
          value={face.background}
          onChange={(paint, final) => {
            getState().dispatch([{ type: "set_background", paint }], "Fond de la carte", { coalesceKey: "card-bg" });
            if (final) getState().sealHistory();
          }}
        />
        <p className="text-[11px] leading-snug text-[var(--muted)]">« Aucun » rend le fond réellement transparent à l&apos;export PNG/WebP (damier visible ici).</p>
      </Section>
      <p className="px-3 py-3 text-[11px] text-[var(--muted)]">Sélectionnez un calque sur la carte ou dans la liste des calques pour modifier ses propriétés.</p>
    </>
  );
}
