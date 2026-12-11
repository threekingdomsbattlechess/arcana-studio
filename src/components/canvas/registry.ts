/** Accès impératif au stage Konva (export, alignement, mesures). */
import type Konva from "konva";

let stage: Konva.Stage | null = null;
let cardRoot: Konva.Group | null = null;

export const canvasRegistry = {
  set(s: Konva.Stage | null, root: Konva.Group | null) {
    stage = s;
    cardRoot = root;
  },
  stage: () => stage,
  cardRoot: () => cardRoot,
  /** Nœud Konva d'un calque (identifiant Konva = identifiant du calque). */
  node: (id: string): Konva.Node | null => (cardRoot ? (cardRoot.findOne(`#${cssEscape(id)}`) ?? null) : null),
};

function cssEscape(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
}
