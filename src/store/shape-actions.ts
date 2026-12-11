"use client";
/** Insertion des formes de la bibliothèque intégrée dans la face courante. */
import { getShape } from "@/lib/shapes/catalog";
import { instantiateShape } from "@/lib/shapes/instantiate";
import type { ShapeColors } from "@/lib/shapes/types";
import { cardSizeDoc } from "./actions";
import { getState, selectFace } from "./editor";

export function insertShape(id: string, colors: Partial<ShapeColors> = {}): string | null {
  const def = getShape(id);
  const st = getState();
  if (!def || !selectFace(st)) return null;
  const { width: W, height: H } = cardSizeDoc();
  // Largeur selon la famille : séparateurs et cartouches larges, le reste ≈ 22 % de la carte.
  const wide = def.category === "divider" || def.category === "cartouche" || def.category === "pattern";
  let w = W * (wide ? (def.category === "pattern" ? 0.5 : 0.7) : 0.22);
  let h = w / def.aspect;
  if (h > H * 0.6) {
    h = H * 0.6;
    w = h * def.aspect;
  }
  const g = instantiateShape(def, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h }, colors);
  g.role = "";
  const ok = st.dispatch([{ type: "add_layer", layer: g, parentId: null }], `Forme « ${def.name} »`, { select: [g.id] });
  return ok ? g.id : null;
}
