"use client";
import { useEditor, useLayers } from "@/store/editor";
import { findLayer, normalizeSelection } from "@/lib/document/tree";
import type { Layer } from "@/lib/document/types";
import { CardProperties } from "./CardProperties";
import { AlignBar, LayerProperties, OrderBar } from "./LayerProperties";
import { NumberField, Row, Section } from "../ui/primitives";
import { ColorPicker } from "../color/ColorPicker";
import { makeSetter } from "./useLayerSetter";
import { groupSelection, ungroupSelection } from "@/store/actions";
import { createMaskFromSelection } from "@/store/library-actions";

export function PropertiesPanel() {
  const layers = useLayers();
  const selected = useEditor((s) => s.selectedIds);
  const ids = normalizeSelection(layers, selected);
  const items = ids.map((id) => findLayer(layers, id)?.layer).filter((l): l is Layer => !!l);

  return (
    <aside aria-label="Propriétés" className="scroll-thin flex h-full w-64 shrink-0 xl:w-72 flex-col overflow-y-auto border-l border-[var(--border)] bg-[var(--panel)]" data-testid="properties-panel">
      <h2 className="border-b border-[var(--border)] px-3 py-2 text-xs font-semibold">Propriétés</h2>
      {items.length === 0 && <CardProperties />}
      {items.length === 1 && <LayerProperties key={items[0]!.id} layer={items[0]!} />}
      {items.length > 1 && <MultiProperties items={items} />}
      {items.length >= 1 && (
        <Section title="Alignement">
          <AlignBar />
          <p className="text-[11px] text-[var(--muted)]">{items.length === 1 ? "Un calque seul s'aligne sur la carte." : "Plusieurs calques s'alignent entre eux."}</p>
        </Section>
      )}
    </aside>
  );
}

function MultiProperties({ items }: { items: Layer[] }) {
  const set = makeSetter(items.map((l) => l.id));
  const opacity = items[0]!.opacity;
  const fillColor = items.find((l) => "fill" in l && l.fill.kind === "solid") as Extract<Layer, { fill: unknown }> | undefined;
  const fc = fillColor && fillColor.fill.kind === "solid" ? fillColor.fill.color : "#7C5CFF";
  return (
    <>
      <Section title={`${items.length} calques sélectionnés`}>
        <Row label="Opacité">
          <NumberField label="Opacité commune" value={opacity * 100} min={0} max={100} decimals={0} suffix="%" onChange={(v) => set({ opacity: v / 100 }, "Opacité")} />
        </Row>
        <Row label="Couleur">
          <ColorPicker label="Couleur de remplissage commune" value={fc} onChange={(c, f) => set({ fill: { kind: "solid", color: c } }, "Remplissage", f ? "end" : "live")} />
        </Row>
        <p className="text-[11px] text-[var(--muted)]">La couleur s&apos;applique uniquement aux calques qui ont un remplissage.</p>
        <OrderBar />
        <div className="flex gap-2">
          <button type="button" className="text-xs text-[var(--accent)]" onClick={groupSelection}>Grouper (Ctrl+G)</button>
          <button type="button" className="text-xs text-[var(--accent)]" onClick={ungroupSelection}>Dissocier (Ctrl+Maj+G)</button>
        </div>
        <button type="button" data-testid="make-mask" className="text-xs text-[var(--accent)]" onClick={createMaskFromSelection}>Créer un masque (le calque du dessus sert de forme)</button>
      </Section>
    </>
  );
}
