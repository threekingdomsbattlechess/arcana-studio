"use client";
/** Plusieurs cartes par projet : ajout, duplication, variantes, ordre, modification en série. Tout passe par des opérations. */
import { batchMetadataOperations, duplicateCard, renumberOperations } from "@/lib/collection/collection";
import { createCard, createFace } from "@/lib/document/factory";
import type { Card, Collection, Id, Paint } from "@/lib/document/types";
import type { Operation } from "@/lib/operations/types";
import { buildTemplate } from "@/lib/templates/build";
import { getState, selectCard, selectProject } from "./editor";

const project = () => selectProject(getState());

function insertCard(card: Card, label: string): boolean {
  const st = getState();
  const p = project();
  if (!p) return false;
  const at = p.cards.findIndex((c) => c.id === st.activeCardId) + 1;
  if (!st.dispatch([{ type: "add_card", card, index: at }], label)) return false;
  st.setActiveCard(card.id);
  return true;
}

export type NewCardMode = { kind: "blank" } | { kind: "duplicate" } | { kind: "variant" } | { kind: "template"; typeId: string; styleId: string };

export function addCard(mode: NewCardMode): boolean {
  const current = selectCard(getState());
  if (!current) return false;
  const p = project()!;
  const n = p.cards.length + 1;
  if (mode.kind === "duplicate" || mode.kind === "variant") {
    return insertCard(duplicateCard(current, { variant: mode.kind === "variant" }), mode.kind === "variant" ? `Variante de « ${current.name} »` : `Dupliquer « ${current.name} »`);
  }
  const card = createCard({ name: `Carte ${n}`, widthMm: current.widthMm, heightMm: current.heightMm, cornerRadiusMm: current.cornerRadiusMm, background: { kind: "solid", color: "#FFFFFF" } });
  card.bleedMm = current.bleedMm;
  card.safeMarginMm = current.safeMarginMm;
  if (mode.kind === "template") {
    const built = buildTemplate(mode.typeId, mode.styleId, current.widthMm, current.heightMm);
    card.faces[0]!.background = built.background;
    card.faces[0]!.layers = built.front;
    if (built.back) card.faces.push({ ...createFace("Verso", built.background), layers: built.back });
    card.metadata = { cardType: mode.typeId };
  }
  return insertCard(card, "Nouvelle carte");
}

export function removeCards(ids: Id[]): boolean {
  const p = project();
  if (!p) return false;
  if (ids.length >= p.cards.length) {
    getState().toast("Un projet doit garder au moins une carte.", "error");
    return false;
  }
  return getState().dispatch(ids.map((cardId) => ({ type: "remove_card", cardId })), ids.length > 1 ? `Supprimer ${ids.length} cartes` : "Supprimer la carte");
}

export function moveCard(id: Id, delta: number): boolean {
  const p = project();
  const k = p?.cards.findIndex((c) => c.id === id) ?? -1;
  if (!p || k < 0) return false;
  const to = Math.max(0, Math.min(p.cards.length - 1, k + delta));
  if (to === k) return false;
  return getState().dispatch([{ type: "move_card", cardId: id, index: to }], "Réordonner les cartes");
}

export function renameCard(id: Id, name: string): boolean {
  const t = name.trim();
  if (!t) return false;
  return getState().dispatch([{ type: "update_card", cardId: id, patch: { name: t.slice(0, 200) } }], "Renommer la carte");
}

function cardsById(ids: Id[]): Card[] {
  const p = project();
  return ids.map((id) => p?.cards.find((c) => c.id === id)).filter((c): c is Card => !!c);
}

export function setCardsMetadata(ids: Id[], patch: Record<string, string | null>, label = "Modifier plusieurs cartes"): boolean {
  const cards = cardsById(ids);
  return cards.length > 0 && getState().dispatch(batchMetadataOperations(cards, patch), label);
}

/** Numérote dans l'ordre donné (ordre affiché dans la collection). */
export function renumber(idsInOrder: Id[], start = 1): boolean {
  const cards = cardsById(idsInOrder);
  return cards.length > 0 && getState().dispatch(renumberOperations(cards, start), `Numéroter ${cards.length} carte(s)`);
}

export function setCardsBackground(ids: Id[], paint: Paint): boolean {
  const ops: Operation[] = cardsById(ids).map((c) => ({ type: "set_background", cardId: c.id, paint }));
  return ops.length > 0 && getState().dispatch(ops, "Changer le fond de plusieurs cartes");
}

export function duplicateCards(ids: Id[], variant = false): boolean {
  const p = project();
  if (!p) return false;
  const ops: Operation[] = [];
  let offset = 0;
  for (const c of cardsById(ids)) {
    const at = p.cards.findIndex((x) => x.id === c.id) + 1 + offset++;
    ops.push({ type: "add_card", card: duplicateCard(c, { variant }), index: at });
  }
  return ops.length > 0 && getState().dispatch(ops, variant ? "Créer des variantes" : "Dupliquer des cartes");
}

export function setCollection(patch: Partial<Collection>): boolean {
  return getState().dispatch([{ type: "set_collection", patch }], "Informations de collection", { coalesceKey: "collection" });
}
