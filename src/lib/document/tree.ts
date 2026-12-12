/**
 * Fonctions pures de manipulation de l'arbre de calques.
 * Elles fonctionnent sur des objets ordinaires ou sur des brouillons immer.
 */
import type { GroupLayer, Id, Layer } from "./types";

export interface LayerLocation {
  layer: Layer;
  /** Tableau qui contient le calque (racine ou enfants d'un groupe) */
  siblings: Layer[];
  index: number;
  parent: GroupLayer | null;
  /** Ancêtres du plus proche de la racine au parent direct */
  ancestors: GroupLayer[];
}

export function findLayer(layers: Layer[], id: Id, ancestors: GroupLayer[] = []): LayerLocation | null {
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i]!;
    if (layer.id === id) {
      return { layer, siblings: layers, index: i, parent: ancestors[ancestors.length - 1] ?? null, ancestors };
    }
    if (layer.type === "group") {
      const found = findLayer(layer.children, id, [...ancestors, layer]);
      if (found) return found;
    }
  }
  return null;
}

export function getLayer(layers: Layer[], id: Id): Layer | null {
  return findLayer(layers, id)?.layer ?? null;
}

/** Parcours en profondeur, ordre d'affichage (bas → haut). */
export function walkLayers(layers: Layer[], visit: (layer: Layer, depth: number, parent: GroupLayer | null) => void, depth = 0, parent: GroupLayer | null = null): void {
  for (const layer of layers) {
    visit(layer, depth, parent);
    if (layer.type === "group") walkLayers(layer.children, visit, depth + 1, layer);
  }
}

export function flattenLayers(layers: Layer[]): Layer[] {
  const out: Layer[] = [];
  walkLayers(layers, (l) => out.push(l));
  return out;
}

export function collectIds(layer: Layer): Id[] {
  const ids: Id[] = [layer.id];
  if (layer.type === "group") for (const c of layer.children) ids.push(...collectIds(c));
  return ids;
}

/** Vrai si `ancestorId` contient `id` (ou est égal). */
export function isDescendantOf(layers: Layer[], id: Id, ancestorId: Id): boolean {
  if (id === ancestorId) return true;
  const loc = findLayer(layers, id);
  return !!loc && loc.ancestors.some((a) => a.id === ancestorId);
}

/** Identifiant du calque de plus haut niveau contenant `id`. */
export function topLevelAncestorId(layers: Layer[], id: Id): Id | null {
  const loc = findLayer(layers, id);
  if (!loc) return null;
  return loc.ancestors[0]?.id ?? loc.layer.id;
}

/** Vrai si le calque ou un de ses ancêtres est verrouillé. */
export function isEffectivelyLocked(layers: Layer[], id: Id): boolean {
  const loc = findLayer(layers, id);
  if (!loc) return false;
  return loc.layer.locked || loc.ancestors.some((a) => a.locked);
}

export function isEffectivelyVisible(layers: Layer[], id: Id): boolean {
  const loc = findLayer(layers, id);
  if (!loc) return false;
  return loc.layer.visible && loc.ancestors.every((a) => a.visible);
}

/** Retire les identifiants dont un ancêtre est aussi dans la liste. */
export function normalizeSelection(layers: Layer[], ids: Id[]): Id[] {
  const set = new Set(ids);
  return ids.filter((id) => {
    const loc = findLayer(layers, id);
    return !!loc && !loc.ancestors.some((a) => set.has(a.id));
  });
}

/** Trie des identifiants selon l'ordre d'affichage global (bas → haut). */
export function sortByStackOrder(layers: Layer[], ids: Id[]): Id[] {
  const order = new Map<Id, number>();
  let i = 0;
  walkLayers(layers, (l) => order.set(l.id, i++));
  return [...ids].filter((id) => order.has(id)).sort((a, b) => order.get(a)! - order.get(b)!);
}

/** Identifiants des images utilisées par des calques (récursif). */
export function collectAssetIds(layers: Layer[], out = new Set<Id>()): Set<Id> {
  for (const l of layers) {
    if (l.type === "image") {
      out.add(l.assetId);
      for (const v of l.versions) out.add(v.assetId);
    }
    if (l.type === "text" && l.symbols) for (const id of Object.values(l.symbols)) out.add(id);
    if (l.type === "group") collectAssetIds(l.children, out);
  }
  return out;
}
