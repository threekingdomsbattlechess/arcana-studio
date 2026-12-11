/**
 * Bibliothèque de formes vectorielles originales.
 * Chaque forme est décrite par des primitives en coordonnées normalisées (0..1)
 * dans sa boîte, puis convertie en vrais calques éditables (tracés, ellipses,
 * étoiles, polygones, rectangles) à l'insertion.
 */

/** Emplacement de couleur, résolu à l'insertion (palette de la carte ou choix de l'utilisateur). */
export type Slot = "main" | "accent" | "dark" | "light" | "none";

interface PrimBase {
  fill?: Slot;
  stroke?: Slot;
  /** Épaisseur du trait relative au plus petit côté de la forme */
  sw?: number;
  /** Découpe (destination-out) : la forme perce les précédentes */
  cut?: boolean;
  opacity?: number;
}

export type Prim =
  | (PrimBase & { k: "path"; pts: number[]; closed: boolean; tension?: number })
  | (PrimBase & { k: "ellipse" | "rect"; x: number; y: number; w: number; h: number; r?: number; rot?: number })
  | (PrimBase & { k: "star"; x: number; y: number; w: number; h: number; n: number; inner: number; rot?: number })
  | (PrimBase & { k: "polygon"; x: number; y: number; w: number; h: number; sides: number; rot?: number });

export const SHAPE_CATEGORIES = {
  symbol: "Symboles",
  star: "Étoiles et éclats",
  polygon: "Polygones et gemmes",
  rosette: "Rosaces et fleurs",
  corner: "Coins",
  divider: "Bordures et séparateurs",
  badge: "Pastilles et blasons",
  cartouche: "Cartouches (titre, texte)",
  pattern: "Motifs",
} as const;
export type ShapeCategory = keyof typeof SHAPE_CATEGORIES;

export interface ShapeDef {
  /** Identifiant stable, cité par l'IA (ex. "symbol-flame-circle") */
  id: string;
  name: string;
  category: ShapeCategory;
  tags: string[];
  /** Largeur / hauteur conseillée */
  aspect: number;
  prims: Prim[];
}

export interface ShapeColors {
  main: string;
  accent: string;
  dark: string;
  light: string;
}
