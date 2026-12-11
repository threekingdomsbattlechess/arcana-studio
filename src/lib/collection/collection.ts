/**
 * Gestion de collection (logique pure) : rareté, couleurs, tri, numérotation, duplication et variantes.
 * Les informations sont stockées dans Card.metadata (voir CARD_META_KEYS) : aucun calque n'est modifié.
 */
import { newId } from "../document/ids";
import type { Card, Layer } from "../document/types";
import type { Operation } from "../operations/types";
import { CARD_TYPES } from "../templates/cardTypes";

export const RARITIES = [
  { id: "common", label: "Commune" },
  { id: "uncommon", label: "Peu commune" },
  { id: "rare", label: "Rare" },
  { id: "mythic", label: "Mythique" },
  { id: "special", label: "Spéciale" },
] as const;
export type Rarity = (typeof RARITIES)[number]["id"];

export const COLORS = [
  { id: "W", label: "Blanc" },
  { id: "U", label: "Bleu" },
  { id: "B", label: "Noir" },
  { id: "R", label: "Rouge" },
  { id: "G", label: "Vert" },
] as const;

export const COLOR_GROUPS = ["W", "U", "B", "R", "G", "M", "C"] as const;
export const COLOR_GROUP_LABELS: Record<(typeof COLOR_GROUPS)[number], string> = { W: "Blanc", U: "Bleu", B: "Noir", R: "Rouge", G: "Vert", M: "Multicolore", C: "Incolore" };

export const rarityLabel = (id: string | undefined) => RARITIES.find((r) => r.id === id)?.label ?? "—";
export const typeLabel = (id: string | undefined) => CARD_TYPES.find((t) => t.id === id)?.name ?? (id ? id : "—");

function texts(layers: Layer[], out: string[] = [], inMana = false): string[] {
  for (const l of layers) {
    const mana = inMana || l.role === "mana";
    if (l.type === "group") texts(l.children, out, mana);
    else if (l.type === "text" && mana) out.push(l.text);
  }
  return out;
}

/** Normalise une liste de couleurs (« ur », « R,G » → « UR » dans l'ordre WUBRG). */
export function normalizeColors(s: string): string {
  const up = s.toUpperCase();
  return COLORS.map((c) => c.id).filter((c) => up.includes(c)).join("");
}

/**
 * Couleurs d'une carte : metadata.colors si renseigné (chaîne vide = incolore),
 * sinon détection dans le coût de mana (textes du calque de rôle « mana » : {R}, {G}, W…).
 */
export function cardColors(card: Card): string {
  if (card.metadata.colors !== undefined) return normalizeColors(card.metadata.colors);
  const found = texts(card.faces[0]?.layers ?? []).join(" ");
  const tokens = found.match(/\{([WUBRG])\}|\b([WUBRG])\b/g) ?? [];
  return normalizeColors(tokens.join(""));
}

export function colorGroup(colors: string): (typeof COLOR_GROUPS)[number] {
  if (!colors) return "C";
  if (colors.length > 1) return "M";
  return colors as (typeof COLOR_GROUPS)[number];
}

export type SortKey = "order" | "number" | "name" | "type" | "color" | "rarity";

const rarityRank = (r: string | undefined) => {
  const k = RARITIES.findIndex((x) => x.id === r);
  return k < 0 ? RARITIES.length : k;
};
const typeRank = (t: string | undefined) => {
  const k = CARD_TYPES.findIndex((x) => x.id === t);
  return k < 0 ? CARD_TYPES.length : k;
};
const numberValue = (n: string | undefined) => {
  const m = /\d+/.exec(n ?? "");
  return m ? parseInt(m[0], 10) : Number.POSITIVE_INFINITY;
};

/** Tri stable ; « order » garde l'ordre du projet. */
export function sortCards(cards: Card[], key: SortKey, dir: "asc" | "desc" = "asc"): Card[] {
  const idx = new Map(cards.map((c, i) => [c.id, i]));
  const cmp = (a: Card, b: Card): number => {
    switch (key) {
      case "number": return numberValue(a.metadata.number) - numberValue(b.metadata.number);
      case "name": return a.name.localeCompare(b.name, "fr", { sensitivity: "base" });
      case "type": return typeRank(a.metadata.cardType) - typeRank(b.metadata.cardType);
      case "color": return COLOR_GROUPS.indexOf(colorGroup(cardColors(a))) - COLOR_GROUPS.indexOf(colorGroup(cardColors(b)));
      case "rarity": return rarityRank(a.metadata.rarity) - rarityRank(b.metadata.rarity);
      default: return 0;
    }
  };
  const sign = dir === "asc" ? 1 : -1;
  return [...cards].sort((a, b) => sign * cmp(a, b) || idx.get(a.id)! - idx.get(b.id)!);
}

export interface CardFilter {
  q?: string;
  type?: string;
  color?: string;
  rarity?: string;
}

export function filterCards(cards: Card[], f: CardFilter): Card[] {
  const q = f.q?.trim().toLowerCase();
  return cards.filter(
    (c) =>
      (!q || c.name.toLowerCase().includes(q) || (c.metadata.number ?? "").includes(q)) &&
      (!f.type || c.metadata.cardType === f.type) &&
      (!f.rarity || c.metadata.rarity === f.rarity) &&
      (!f.color || colorGroup(cardColors(c)) === f.color),
  );
}

/** Numérote les cartes dans l'ordre donné : « 001 », « 002 »… (largeur selon le total, 3 chiffres minimum). */
export function renumberOperations(ordered: Card[], start = 1): Operation[] {
  const width = Math.max(3, String(start + ordered.length - 1).length);
  return ordered.map((c, i) => ({ type: "update_card", cardId: c.id, patch: { metadata: { ...c.metadata, number: String(start + i).padStart(width, "0") } } }));
}

/** Modification en série des métadonnées (rareté, type, couleurs…) de plusieurs cartes. */
export function batchMetadataOperations(cards: Card[], patch: Record<string, string | null>): Operation[] {
  return cards.map((c) => {
    const metadata = { ...c.metadata };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete metadata[k];
      else metadata[k] = v;
    }
    return { type: "update_card", cardId: c.id, patch: { metadata } } satisfies Operation;
  });
}

function reid(l: Layer): void {
  l.id = newId();
  if (l.type === "group") l.children.forEach(reid);
}

/** Copie indépendante d'une carte (nouveaux identifiants). Une variante garde la référence à la carte d'origine. */
export function duplicateCard(card: Card, opts: { variant?: boolean; name?: string } = {}): Card {
  const copy = structuredClone(card);
  copy.id = newId("c");
  copy.faces.forEach((f) => {
    f.id = newId("f");
    f.layers.forEach(reid);
    f.guides.forEach((g) => (g.id = newId("g")));
  });
  copy.name = opts.name ?? (opts.variant ? `${card.name} (variante)` : `${card.name} (copie)`);
  const { number: _n, ...rest } = copy.metadata;
  void _n;
  copy.metadata = opts.variant ? { ...rest, variantOf: card.id } : rest;
  return copy;
}

export interface CollectionStats {
  total: number;
  byRarity: Record<string, number>;
  byColor: Record<string, number>;
  byType: Record<string, number>;
}

export function collectionStats(cards: Card[]): CollectionStats {
  const inc = (o: Record<string, number>, k: string) => (o[k] = (o[k] ?? 0) + 1);
  const s: CollectionStats = { total: cards.length, byRarity: {}, byColor: {}, byType: {} };
  for (const c of cards) {
    inc(s.byRarity, c.metadata.rarity ?? "");
    inc(s.byColor, colorGroup(cardColors(c)));
    inc(s.byType, c.metadata.cardType ?? "");
  }
  return s;
}

/** Cellule CSV : guillemets si besoin, et neutralisation des formules (=, +, -, @) à l'ouverture dans un tableur. */
const csvCell = (raw: string) => {
  const v = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};

/** Liste des cartes au format CSV (séparateur « ; », compatible tableurs français). */
export function collectionCsv(cards: Card[]): string {
  const head = ["numero", "nom", "type", "rarete", "couleurs", "variante", "faces", "largeur_mm", "hauteur_mm"];
  const rows = cards.map((c) => [c.metadata.number ?? "", c.name, typeLabel(c.metadata.cardType), c.metadata.rarity ? rarityLabel(c.metadata.rarity) : "", cardColors(c), c.metadata.variantOf ? "oui" : "", String(c.faces.length), String(c.widthMm), String(c.heightMm)]);
  return "\uFEFF" + [head, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
