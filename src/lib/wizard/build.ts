/**
 * Créateur de carte pas à pas : à partir des choix des cinq étapes (cadre, textes,
 * illustration, symbole d'extension, infos de collection), construit une carte
 * normale, entièrement en calques éditables. Fonctions pures, testées unitairement.
 */
import { createCard, createEllipse, createGroup, createImage, createPolygon, createRect, createStar, createText, defaultStroke, solid } from "../document/factory";
import { newId } from "../document/ids";
import { walkLayers } from "../document/tree";
import type { AssetMeta, Card, Layer, LayerRole, Paint, TextLayer } from "../document/types";
import { mmToDoc } from "../geometry/units";
import type { FramePayload } from "../library/types";
import { buildTemplate } from "../templates/build";
import { getCardType } from "../templates/cardTypes";
import { buildCardFromFrame } from "../templates/fromFrame";

/* ------------------------------------------------------------------ */
/* État de l'assistant                                                  */
/* ------------------------------------------------------------------ */

export type WizardFrame =
  | { kind: "template"; typeId: string; styleId: string }
  /** Cadre de la bibliothèque personnelle ou de la communauté (copie des données éditables) */
  | { kind: "frame"; origin: "library" | "community" | "import"; name: string; payload: FramePayload; communityId?: string };

export interface WizardTexts {
  mana: string;
  title: string;
  type: string;
  rules: string;
  flavor: string;
  stats: string;
  signature: string;
}

export interface WizardImage {
  assetId: string;
  dataUrl: string;
  meta: AssetMeta;
}

export interface WizardArt {
  image: WizardImage | null;
  /** 1 = l'image couvre exactement la fenêtre ; au-delà, zoom */
  zoom: number;
  /** Décalage -1..1 dans la marge disponible après zoom (gauche/haut → droite/bas) */
  offsetX: number;
  offsetY: number;
}

export const RARITIES = ["common", "uncommon", "rare", "mythic", "special"] as const;
export type Rarity = (typeof RARITIES)[number];
export const RARITY_LABELS: Record<Rarity, string> = { common: "Commune", uncommon: "Peu commune", rare: "Rare", mythic: "Mythique", special: "Spéciale" };
export const RARITY_LETTERS: Record<Rarity, string> = { common: "C", uncommon: "U", rare: "R", mythic: "M", special: "S" };

export const SYMBOL_SHAPES = ["hexagon", "diamond", "star", "circle", "shield", "crescent"] as const;
export type SymbolShape = (typeof SYMBOL_SHAPES)[number];
export const SYMBOL_SHAPE_LABELS: Record<SymbolShape, string> = { hexagon: "Hexagone", diamond: "Losange", star: "Étoile", circle: "Cercle", shield: "Écu", crescent: "Croissant" };

export interface WizardSetSymbol {
  mode: "none" | "generated" | "image";
  shape: SymbolShape;
  /** Lettres affichées dans le symbole généré (1 à 3) */
  letters: string;
  image: WizardImage | null;
  /** Échelle 0.5..2 */
  scale: number;
}

export interface WizardCollector {
  enabled: boolean;
  number: string;
  total: string;
  rarity: Rarity;
  setCode: string;
  setName: string;
  language: string;
  year: string;
  /** Texte libre à droite (mention, copyright de l'auteur…) */
  note: string;
  /** auto : couleur prévue par le modèle, sinon clair cerné de noir */
  textColor: "auto" | "light" | "dark";
}

export interface WizardState {
  cardName: string;
  frame: WizardFrame;
  texts: WizardTexts;
  art: WizardArt;
  symbol: WizardSetSymbol;
  collector: WizardCollector;
}

export function defaultWizardState(): WizardState {
  const t = getCardType("creature");
  return {
    cardName: "",
    frame: { kind: "template", typeId: "creature", styleId: "fantasy" },
    texts: { mana: "2W", title: "Nom de la carte", type: t.typeLine, rules: t.rules, flavor: "", stats: "2/2", signature: "Illustration : Votre nom" },
    art: { image: null, zoom: 1, offsetX: 0, offsetY: 0 },
    symbol: { mode: "generated", shape: "hexagon", letters: "", image: null, scale: 1 },
    collector: { enabled: true, number: "001", total: "250", rarity: "rare", setCode: "ARC", setName: "", language: "FR", year: String(new Date().getFullYear()), note: "", textColor: "auto" },
  };
}

/** Textes proposés par une famille de carte (étape 2 pré-remplie quand on change de famille). */
export function textsForType(typeId: string, previous: WizardTexts): WizardTexts {
  const t = getCardType(typeId);
  return {
    ...previous,
    mana: t.manaCost ? previous.mana || "2W" : "",
    type: t.typeLine,
    rules: t.rules,
    stats: t.stats === "pt" ? previous.stats || "2/2" : t.stats === "loyalty" ? "4" : "",
  };
}

/* ------------------------------------------------------------------ */
/* Coût de mana : symboles originaux (pastilles colorées)               */
/* ------------------------------------------------------------------ */

export interface ManaToken {
  label: string;
  colors: string[];
}

const MANA_COLORS: Record<string, string> = {
  W: "#F3EBC9",
  U: "#9FCDEB",
  B: "#B9AEAA",
  R: "#EE9F82",
  G: "#96C99F",
  C: "#CFC7BE",
  S: "#D8E3EA",
};
const GENERIC = "#D6D0C8";

function tokenColors(sym: string): ManaToken {
  const parts = sym.split("/").map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    return { label: parts.map((p) => (MANA_COLORS[p] ? p : p)).join("/"), colors: parts.map((p) => MANA_COLORS[p] ?? GENERIC) };
  }
  const s = parts[0] ?? "";
  return { label: s, colors: [MANA_COLORS[s] ?? GENERIC] };
}

/**
 * Lit un coût de mana : « {2}{W}{U} », « 2WU », « {W/U}{X} »…
 * Les chiffres consécutifs hors accolades forment un seul nombre (« 10 »).
 */
export function parseManaCost(input: string): ManaToken[] {
  const out: ManaToken[] = [];
  const src = input.toUpperCase().replace(/\s+/g, "");
  let i = 0;
  while (i < src.length && out.length < 16) {
    const ch = src[i]!;
    if (ch === "{") {
      const end = src.indexOf("}", i);
      const inner = src.slice(i + 1, end === -1 ? undefined : end);
      if (inner) out.push(tokenColors(inner.slice(0, 7)));
      i = end === -1 ? src.length : end + 1;
    } else if (/\d/.test(ch)) {
      let j = i;
      while (j < src.length && /\d/.test(src[j]!)) j++;
      out.push(tokenColors(src.slice(i, Math.min(j, i + 3))));
      i = j;
    } else if (/[A-Z]/.test(ch)) {
      out.push(tokenColors(ch));
      i++;
    } else i++;
  }
  return out;
}

function paintFor(colors: string[]): Paint {
  if (colors.length < 2) return solid(colors[0] ?? GENERIC);
  const stops = colors.flatMap((c, k) => [
    { offset: k / colors.length, color: c },
    { offset: (k + 1) / colors.length - 0.001, color: c },
  ]);
  return { kind: "linear", angle: 135, stops };
}

/** Groupe « Coût de mana » aligné à droite sur `right`, centré verticalement sur `cy`. */
export function buildManaGroup(input: string, right: number, cy: number, size: number): Layer | null {
  const tokens = parseManaCost(input);
  if (tokens.length === 0) return null;
  const gap = size * 0.12;
  const children: Layer[] = [];
  tokens.forEach((tk, idx) => {
    const k = tokens.length - 1 - idx;
    const x = right - size * (k + 1) - gap * k;
    children.push(createEllipse({ name: `Symbole ${idx + 1}`, x, y: cy - size / 2, width: size, height: size, fill: paintFor(tk.colors), stroke: defaultStroke(true, "#1A1A1A", Math.max(1, size * 0.06)) }));
    const fs = tk.label.length > 2 ? size * 0.42 : tk.label.length > 1 ? size * 0.55 : size * 0.68;
    children.push(createText({ name: `Valeur ${idx + 1}`, text: tk.label, x, y: cy - fs * 0.6, width: size, fontSize: fs, align: "center", bold: true, fontFamily: "Arial", fill: solid("#1A1A1A") }));
  });
  const g = createGroup(children, "Coût de mana");
  g.role = "mana";
  return g;
}

export function manaWidth(input: string, size: number): number {
  const n = parseManaCost(input).length;
  return n === 0 ? 0 : n * size + (n - 1) * size * 0.12;
}

/* ------------------------------------------------------------------ */
/* Symbole d'extension                                                  */
/* ------------------------------------------------------------------ */

export function rarityPaint(r: Rarity): Paint {
  switch (r) {
    case "common": return solid("#1C1C1C");
    case "uncommon": return { kind: "linear", angle: 90, stops: [{ offset: 0, color: "#6E7C86" }, { offset: 0.5, color: "#DCE6EC" }, { offset: 1, color: "#6E7C86" }] };
    case "rare": return { kind: "linear", angle: 90, stops: [{ offset: 0, color: "#8A6A1F" }, { offset: 0.5, color: "#F2D982" }, { offset: 1, color: "#8A6A1F" }] };
    case "mythic": return { kind: "linear", angle: 90, stops: [{ offset: 0, color: "#A2321A" }, { offset: 0.5, color: "#F9A04B" }, { offset: 1, color: "#A2321A" }] };
    case "special": return { kind: "linear", angle: 90, stops: [{ offset: 0, color: "#4B2A8C" }, { offset: 0.5, color: "#C6A4F5" }, { offset: 1, color: "#4B2A8C" }] };
  }
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function buildSetSymbol(sym: WizardSetSymbol, rarity: Rarity, setCode: string, box: Box): Layer | null {
  if (sym.mode === "none") return null;
  const size = Math.min(box.width, box.height) * sym.scale;
  const x = box.x + box.width - size;
  const y = box.y + (box.height - size) / 2;
  if (sym.mode === "image") {
    if (!sym.image) return null;
    const { width: iw, height: ih } = sym.image.meta;
    const k = Math.min(size / Math.max(1, iw), size / Math.max(1, ih));
    const w = iw * k, h = ih * k;
    const img = createImage({ assetId: sym.image.assetId, name: "Symbole d'extension", x: x + size - w, y: y + (size - h) / 2, width: w, height: h });
    img.role = "rarity";
    return img;
  }
  const fill = rarityPaint(rarity);
  const stroke = defaultStroke(true, rarity === "common" ? "#F2F2F2" : "#141414", Math.max(1, size * 0.07));
  const b = { x, y, width: size, height: size, fill, stroke };
  let shape: Layer;
  switch (sym.shape) {
    case "diamond": shape = createPolygon({ ...b, sides: 4 }); break;
    case "star": shape = createStar({ ...b, points: 5, innerRatio: 0.5 }); break;
    case "circle": shape = createEllipse(b); break;
    case "shield": shape = createRect({ ...b, cornerRadius: size * 0.32 }); break;
    case "crescent": shape = createStar({ ...b, points: 8, innerRatio: 0.8 }); break;
    default: shape = createPolygon({ ...b, sides: 6 });
  }
  shape.name = "Forme du symbole";
  const children: Layer[] = [shape];
  const letters = (sym.letters || setCode).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase();
  if (letters) {
    const fs = size * (letters.length === 1 ? 0.55 : letters.length === 2 ? 0.4 : 0.3);
    children.push(createText({ name: "Lettres du symbole", text: letters, x, y: y + size / 2 - fs * 0.6, width: size, fontSize: fs, align: "center", bold: true, fontFamily: "Arial", fill: solid(rarity === "common" ? "#F2F2F2" : "#141414") }));
  }
  const g = createGroup(children, "Symbole d'extension");
  g.role = "rarity";
  return g;
}

/* ------------------------------------------------------------------ */
/* Illustration                                                         */
/* ------------------------------------------------------------------ */

/** Recadrage « couvrir » de la fenêtre, puis zoom et décalage. */
export function artCrop(srcW: number, srcH: number, boxW: number, boxH: number, zoom: number, offsetX: number, offsetY: number) {
  const src = srcW / srcH;
  const box = boxW / boxH;
  let w = 1, h = 1;
  if (src > box) w = box / src;
  else h = src / box;
  const z = Math.min(8, Math.max(1, zoom));
  w /= z;
  h /= z;
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return { x: (1 - w) / 2 + (clamp(offsetX) * (1 - w)) / 2, y: (1 - h) / 2 + (clamp(offsetY) * (1 - h)) / 2, width: w, height: h };
}

/* ------------------------------------------------------------------ */
/* Construction de la carte                                             */
/* ------------------------------------------------------------------ */

const TEXT_ROLES: Record<Exclude<keyof WizardTexts, "mana">, LayerRole> = {
  title: "title",
  type: "type",
  rules: "text",
  flavor: "flavor",
  stats: "stats",
  signature: "signature",
};

const isText = (l: Layer): l is TextLayer => l.type === "text";
const isShape = (l: Layer) => l.type !== "group" && l.type !== "text" && l.type !== "image";
const boxOf = (l: Layer): Box | null => (l.type === "group" ? null : { x: l.x, y: l.y, width: l.width, height: l.height });

function groupBounds(l: Layer): Box | null {
  if (l.type !== "group") return boxOf(l);
  // Les boîtes de texte (hauteur libre) ne comptent pas si le groupe contient des formes
  const shapes = l.children.filter((c) => c.type !== "text");
  const bs = (shapes.length ? shapes : l.children).map(groupBounds).filter((b): b is Box => !!b);
  if (!bs.length) return null;
  const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
  return { x: x + l.x, y: y + l.y, width: Math.max(...bs.map((b) => b.x + b.width)) - x, height: Math.max(...bs.map((b) => b.y + b.height)) - y };
}

/** Base de la carte (cadre choisi à l'étape 1) : calques et ressources éventuelles du cadre. */
function baseCard(state: WizardState): { card: Card; assets: Record<string, AssetMeta>; assetData: Record<string, string> } {
  const name = state.cardName.trim() || state.texts.title.trim() || "Nouvelle carte";
  if (state.frame.kind === "frame") {
    const f = state.frame.payload;
    const card = buildCardFromFrame(f, state.frame.name);
    card.name = name;
    if (state.frame.communityId) card.metadata.communityFrameId = state.frame.communityId;
    return { card, assets: { ...f.assets }, assetData: { ...f.assetData } };
  }
  const built = buildTemplate(state.frame.typeId, state.frame.styleId, 63, 88);
  const card = createCard({ name, background: built.background });
  card.faces[0]!.layers = built.front;
  card.metadata = { cardType: state.frame.typeId };
  if (built.back) card.faces.push({ id: newId("f"), label: "Verso", background: built.background, layers: built.back, guides: [] });
  return { card, assets: {}, assetData: {} };
}

export interface WizardResult {
  card: Card;
  /** Métadonnées des images utilisées (cadre, illustration, symbole) */
  assets: Record<string, AssetMeta>;
  /** Données des images (data URL) */
  assetData: Record<string, string>;
}

export function buildWizardCard(state: WizardState): WizardResult {
  const { card, assets, assetData } = baseCard(state);
  const face = card.faces[0]!;
  const W = mmToDoc(card.widthMm);
  const H = mmToDoc(card.heightMm);
  const fromFrame = state.frame.kind === "frame";
  let layers = face.layers;
  const m = W * 0.06;

  const firstText = (role: LayerRole) => layers.find((l): l is TextLayer => isText(l) && l.role === role);
  const zoneOf = (role: LayerRole) => layers.find((l) => isShape(l) && l.role === role);
  const remove = (l: Layer | undefined) => {
    if (l) layers = layers.filter((x) => x !== l);
  };

  // Couleur et contour des textes ajoutés : d'après le titre existant
  const ref = firstText("title") ?? firstText("text");
  const refFill = ref?.fill ?? solid("#1A1A1A");
  const refStroke = ref?.stroke ?? defaultStroke();

  const addText = (role: LayerRole, name: string, value: string, b: Box, size: number, opts: Partial<TextLayer> = {}) => {
    const t = createText({ name, text: value, x: b.x, y: b.y, width: b.width, fontSize: size, fontFamily: ref?.fontFamily ?? "Georgia", fill: refFill, stroke: refStroke, ...opts });
    t.role = role;
    layers.push(t);
    return t;
  };

  // Pied de carte (signature ajoutée, infos de collection) : couleur du modèle ou choix de l'étape 5
  const c = state.collector;
  const oldInfo = layers.find((l): l is TextLayer => isText(l) && (l.name === "Numéro de collection" || l.name === "Infos de collection"));
  const footSize = oldInfo ? Math.min(oldInfo.fontSize, H * 0.02) : H * 0.017;
  const footFill: Paint = c.textColor === "auto" ? (oldInfo?.fill ?? solid("#FFFFFFEE")) : solid(c.textColor === "light" ? "#FFFFFFEE" : "#1A1A1AEE");
  const footStroke = !oldInfo && c.textColor !== "dark" ? defaultStroke(true, "#000000", Math.max(1, footSize * 0.12)) : defaultStroke();
  const footTop = oldInfo ? oldInfo.y - footSize * 0.45 : H - m * 0.45 - 2 * footSize * 1.15;
  const footLine = footSize * 1.15;

  /* --- Étape 2 : textes --- */
  const rulesLayer = firstText("text");
  const rulesBox: Box = rulesLayer ? { x: rulesLayer.x, y: rulesLayer.y, width: rulesLayer.width, height: (zoneOf("text") ? boxOf(zoneOf("text")!)!.height : H * 0.2) } : { x: m, y: H * 0.64, width: W - 2 * m, height: H * 0.22 };

  for (const key of Object.keys(TEXT_ROLES) as (keyof typeof TEXT_ROLES)[]) {
    let role = TEXT_ROLES[key];
    const value = state.texts[key].trim();
    // Planeswalker : la statistique est la loyauté
    if (key === "stats" && !firstText("stats") && firstText("loyalty")) role = "loyalty";
    const existing = firstText(role);
    if (!value) {
      remove(existing);
      if (key === "flavor" || key === "signature") continue;
      if (key === "stats") {
        remove(zoneOf("stats"));
        remove(zoneOf("loyalty"));
      }
      continue;
    }
    if (existing) {
      existing.text = value;
      continue;
    }
    // Champ rempli sans zone prévue par le cadre : texte ajouté à un emplacement raisonnable
    if (key === "flavor") {
      const size = (rulesLayer?.fontSize ?? H * 0.03) * 0.88;
      addText("flavor", "Texte d'ambiance", value, { x: rulesBox.x, y: rulesBox.y + rulesBox.height - size * 3.2, width: rulesBox.width, height: size * 2.6 }, size, { italic: true, lineHeight: 1.2 });
    } else if (key === "signature") {
      addText("signature", "Signature de l'artiste", value, { x: W * 0.42, y: footTop, width: W * 0.58 - m, height: footLine }, footSize, { italic: true, align: "right", fontFamily: "Arial", fill: footFill, stroke: footStroke });
    } else if (key === "stats") {
      const size = H * 0.034;
      const z = zoneOf("stats");
      const b = z ? boxOf(z)! : { x: W - m - W * 0.2, y: H * 0.895, width: W * 0.2, height: H * 0.055 };
      addText("stats", "Force / Endurance", value, { ...b, y: b.y + (b.height - size * 1.2) / 2 }, size, { align: "center", bold: true });
    } else if (key === "title") {
      const z = zoneOf("title");
      const b = z ? boxOf(z)! : { x: m, y: H * 0.04, width: W - 2 * m, height: H * 0.06 };
      const size = Math.min(b.height * 0.6, H * 0.045);
      addText("title", "Titre", value, { x: b.x + m * 0.3, y: b.y + (b.height - size * 1.2) / 2, width: b.width - m * 0.6, height: size }, size, { bold: true });
    } else if (key === "type") {
      const z = zoneOf("type");
      const b = z ? boxOf(z)! : { x: m, y: H * 0.56, width: W - 2 * m, height: H * 0.055 };
      const size = Math.min(b.height * 0.55, H * 0.035);
      addText("type", "Ligne de type", value, { x: b.x + m * 0.3, y: b.y + (b.height - size * 1.2) / 2, width: b.width - m * 0.6, height: size }, size);
    } else if (key === "rules") {
      addText("text", "Texte des capacités", value, rulesBox, H * 0.03, { lineHeight: 1.25 });
    }
  }

  // Coût de mana : remplace celui du modèle, sinon se place à droite du titre (le titre est raccourci d'autant)
  const oldMana = layers.find((l) => l.role === "mana");
  const title = firstText("title");
  const manaInput = state.texts.mana.trim();
  if (oldMana || (manaInput && title)) {
    const ob = oldMana ? groupBounds(oldMana) : null;
    const size = ob ? ob.height : (title?.fontSize ?? H * 0.04) * 1.1;
    const right = ob ? ob.x + ob.width : title!.x + title!.width;
    const cy = ob ? ob.y + ob.height / 2 : title!.y + (title!.fontSize * title!.lineHeight) / 2;
    const group = manaInput ? buildManaGroup(manaInput, right, cy, size) : null;
    const idx = oldMana ? layers.indexOf(oldMana) : layers.length;
    layers = layers.filter((l) => l !== oldMana);
    if (group) layers.splice(idx, 0, group);
    if (title) {
      const titleRight = right - manaWidth(manaInput, size) - (manaInput ? size * 0.3 : 0);
      title.width = Math.max(W * 0.2, titleRight - title.x);
    }
  }

  /* --- Étape 3 : illustration --- */
  const art = state.art.image;
  if (art) {
    const zi = layers.findIndex((l) => isShape(l) && l.role === "art");
    const zone = zi >= 0 ? (layers[zi] as Layer & Box) : null;
    const b: Box = zone ? { x: zone.x, y: zone.y, width: zone.width, height: zone.height } : { x: m, y: H * 0.12, width: W - 2 * m, height: H * 0.44 };
    const img = createImage({ assetId: art.assetId, name: "Illustration", ...b });
    img.crop = artCrop(art.meta.width, art.meta.height, b.width, b.height, state.art.zoom, state.art.offsetX, state.art.offsetY);
    img.role = "art";
    if (zone) {
      img.rotation = zone.rotation;
      if (zone.type === "rect") img.cornerRadius = zone.cornerRadius;
    }
    layers.splice(zi >= 0 ? zi + 1 : 0, 0, img);
    assets[art.assetId] = art.meta;
    assetData[art.assetId] = art.dataUrl;
  }

  /* --- Étape 4 : symbole d'extension --- */
  const oldSym = layers.find((l) => l.role === "rarity");
  const typeLayer = firstText("type");
  let sb = oldSym ? groupBounds(oldSym) : null;
  // Symbole fourni par le cadre (dans son groupe) : remplacé par celui de l'étape 4, sinon conservé
  if (!oldSym && fromFrame) {
    let inner: Layer | null = null;
    walkLayers(layers, (l) => { if (!inner && l.role === "rarity" && l.type !== "group") inner = l; });
    if (inner) {
      if (state.symbol.mode === "none") sb = null;
      else {
        sb = boxOf(inner);
        (inner as Layer).visible = false;
      }
    }
  }
  let symBox: Box | null = sb;
  const frameKeepsSymbol = fromFrame && !oldSym && !sb && state.symbol.mode === "none";
  if (!symBox && typeLayer) {
    const s = typeLayer.fontSize * 1.35;
    symBox = { x: typeLayer.x + typeLayer.width - s, y: typeLayer.y + (typeLayer.fontSize * typeLayer.lineHeight - s) / 2, width: s, height: s };
  }
  if (symBox && !frameKeepsSymbol) {
    const symIdx = oldSym ? layers.indexOf(oldSym) : layers.length;
    layers = layers.filter((l) => l !== oldSym);
    const sym = buildSetSymbol(state.symbol, state.collector.rarity, state.collector.setCode, symBox);
    if (sym) {
      layers.splice(symIdx, 0, sym);
      if (state.symbol.mode === "image" && state.symbol.image) {
        assets[state.symbol.image.assetId] = state.symbol.image.meta;
        assetData[state.symbol.image.assetId] = state.symbol.image.dataUrl;
      }
      // La ligne de type ne passe pas sous le symbole
      if (typeLayer && !sb) typeLayer.width = Math.max(W * 0.2, symBox.x - typeLayer.x - symBox.width * 0.2);
      if (typeLayer && sb) typeLayer.width = Math.min(typeLayer.width, Math.max(W * 0.2, symBox.x + symBox.width - symBox.width * state.symbol.scale - typeLayer.x - symBox.width * 0.15));
    }
  }

  /* --- Étape 5 : infos de collection (deux lignes en bas à gauche, mention en bas à droite) --- */
  layers = layers.filter((l) => l !== oldInfo);
  if (c.enabled) {
    const num = [c.number.trim(), c.total.trim()].filter(Boolean).join("/");
    const line1 = [num, RARITY_LETTERS[c.rarity]].filter(Boolean).join(" ");
    const line2 = [c.setCode.trim().toUpperCase(), c.language.trim().toUpperCase()].filter(Boolean).join(" · ");
    const text = [line1, line2].filter(Boolean).join("\n");
    const x = oldInfo ? oldInfo.x : m;
    const t = createText({ name: "Infos de collection", text, x, y: footTop, width: W * 0.34, fontSize: footSize, lineHeight: 1.15, fontFamily: "Arial", bold: true, fill: footFill, stroke: footStroke });
    layers.push(t);
    const yearPart = [c.setName.trim(), c.year.trim()].filter(Boolean).join(" ");
    const right = [c.note.trim(), yearPart].filter(Boolean).join(" · ");
    // Signature du modèle sur la première ligne du pied, la mention en dessous
    const sig = firstText("signature");
    if (sig && oldInfo && Math.abs(sig.y - oldInfo.y) < footSize * 1.5) sig.y = footTop;
    if (right) {
      const r = createText({ name: "Mention de collection", text: right, x: W * 0.42, y: footTop + footLine, width: W * 0.58 - x - (oldInfo ? W * 0.05 : 0), fontSize: footSize * 0.9, align: "right", fontFamily: "Arial", fill: footFill, stroke: footStroke });
      layers.push(r);
    }
  }

  face.layers = layers;

  card.metadata = {
    ...card.metadata,
    ...(state.frame.kind === "template" ? { cardType: state.frame.typeId } : {}),
    rarity: c.rarity,
    ...(c.number.trim() ? { number: c.number.trim().slice(0, 20) } : {}),
    wizard: "1",
  };
  return { card, assets, assetData };
}
