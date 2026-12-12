/**
 * Créateur de carte pas à pas : à partir des choix des cinq étapes (cadre, textes,
 * illustration, symbole d'extension, infos de collection), construit une carte
 * normale, entièrement en calques éditables. Fonctions pures, testées unitairement.
 */
import { createCard, createEllipse, createGroup, createImage, createPolygon, createRect, createStar, createText, defaultStroke, solid } from "../document/factory";
import { newId } from "../document/ids";
import { collectAssetIds, walkLayers } from "../document/tree";
import type { AssetMeta, Card, Layer, LayerRole, Paint, TextLayer } from "../document/types";
import { mmToDoc } from "../geometry/units";
import type { FramePayload } from "../library/types";
import { buildTemplate } from "../templates/build";
import { getCardType } from "../templates/cardTypes";
import { buildCardFromFrame } from "../templates/fromFrame";
import { applyFrameEffects, type FrameEffect } from "../templates/effects";
import { getStyle } from "../templates/styles";
import { getShape } from "../shapes/catalog";
import { instantiateShape } from "../shapes/instantiate";
import { normalizeSymbolCode, symbolCodesIn } from "../iconset/codes";

/* ------------------------------------------------------------------ */
/* État de l'assistant                                                  */
/* ------------------------------------------------------------------ */

export type WizardFrame =
  | { kind: "template"; typeId: string; styleId: string; effects?: FrameEffect[]; printMargin?: boolean }
  /** Cadre de la bibliothèque personnelle ou de la communauté (copie des données éditables) */
  | { kind: "frame"; origin: "library" | "community" | "import"; name: string; payload: FramePayload; communityId?: string };

export interface WizardTexts {
  /** Surnom affiché à la place du titre (le vrai nom passe en petit dessous) */
  nickname: string;
  /** Tampon de date (cartes promotionnelles) */
  dateStamp: string;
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

export interface WizardTextOptions {
  /** Taille du texte des règles et d'ambiance (1 = normale) */
  rulesScale: number;
  /** Retire les textes de rappel entre parenthèses */
  hideReminder: boolean;
}

export interface WizardArt {
  image: WizardImage | null;
  /** Rotation en degrés */
  rotation: number;
  /** Noir et blanc (l'image d'origine est conservée pour revenir en couleur) */
  grayscale: boolean;
  original: WizardImage | null;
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
  /** Décalage -1..1 (en tailles de symbole) */
  offsetX: number;
  offsetY: number;
}

export interface WizardWatermark {
  mode: "none" | "shape" | "letters" | "image";
  shapeId: string;
  letters: string;
  image: WizardImage | null;
  /** Couleur gauche et droite (identiques = une seule couleur) */
  colorLeft: string;
  colorRight: string;
  opacity: number;
  scale: number;
  offsetX: number;
  offsetY: number;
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
  /** Nom de l'artiste (nouveau style) */
  artist: string;
  /** Nouveau style : « R 0042 » puis « ARC • FR ✒ Artiste » */
  newStyle: boolean;
  /** Numéro de série (ex. 042/500), en pastille sur l'illustration */
  serial: string;
  /** auto : couleur prévue par le modèle, sinon clair cerné de noir */
  textColor: "auto" | "light" | "dark";
  /** Lettre de rareté (C, U, R, M) dans les infos ; absente = affichée */
  rarityLetter?: boolean;
}

/** Jeu d'icônes personnel (importé par l'utilisateur) : code → image. */
export interface WizardIcons {
  enabled: boolean;
  set: Record<string, WizardImage>;
}

/** Zones réglables à la main (étape Textes) */
export const ADJUST_ZONES = {
  title: "Titre",
  mana: "Coût de mana",
  type: "Ligne de type",
  rules: "Texte des règles",
  flavor: "Texte d'ambiance",
  stats: "Force / Endurance (ou loyauté)",
  signature: "Signature",
  collector: "Infos de collection",
  art: "Illustration (le cadre ne bouge pas)",
} as const;
export type AdjustKey = keyof typeof ADJUST_ZONES;

export interface ZoneAdjust {
  /** Décalage horizontal, en % de la largeur de la carte */
  dx: number;
  /** Décalage vertical, en % de la hauteur de la carte */
  dy: number;
  /** Taille (1 = normale) */
  scale: number;
  /** Alignement du texte (sans effet sur le coût de mana) */
  align?: "left" | "center" | "right";
}

export const NO_ADJUST: ZoneAdjust = { dx: 0, dy: 0, scale: 1 };

export interface WizardState {
  cardName: string;
  /** Réglages manuels de position, taille et alignement par zone */
  adjust?: Partial<Record<AdjustKey, ZoneAdjust>>;
  /** Icônes dans les textes : taille et décalage vertical (fraction de la police) */
  inlineIcons?: { scale: number; offsetY: number };
  icons?: WizardIcons;
  frame: WizardFrame;
  texts: WizardTexts;
  textOptions: WizardTextOptions;
  art: WizardArt;
  symbol: WizardSetSymbol;
  watermark: WizardWatermark;
  collector: WizardCollector;
}

export function defaultWizardState(): WizardState {
  const t = getCardType("creature");
  return {
    cardName: "",
    frame: { kind: "template", typeId: "creature", styleId: "classic:W:black:modern" },
    texts: { nickname: "", dateStamp: "", mana: "2W", title: "Nom de la carte", type: t.typeLine, rules: t.rules, flavor: "", stats: "2/2", signature: "Illustration : Votre nom" },
    textOptions: { rulesScale: 1, hideReminder: false },
    art: { image: null, zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, grayscale: false, original: null },
    symbol: { mode: "generated", shape: "hexagon", letters: "", image: null, scale: 1, offsetX: 0, offsetY: 0 },
    watermark: { mode: "none", shapeId: "", letters: "", image: null, colorLeft: "#000000", colorRight: "#000000", opacity: 0.18, scale: 1, offsetX: 0, offsetY: 0 },
    collector: { enabled: true, number: "001", total: "250", rarity: "rare", setCode: "ARC", setName: "", language: "FR", year: String(new Date().getFullYear()), note: "", artist: "", newStyle: false, serial: "", textColor: "auto" },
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
    stats: t.stats === "pt" ? (/\d\s*\/\s*\d/.test(previous.stats) ? previous.stats : "2/2") : t.stats === "loyalty" ? (t.layout === "battle" ? "5" : "4") : "",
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
export function buildManaGroup(input: string, right: number, cy: number, size: number, icons?: Record<string, WizardImage>): Layer | null {
  const tokens = parseManaCost(input);
  if (tokens.length === 0) return null;
  const gap = size * 0.12;
  const children: Layer[] = [];
  tokens.forEach((tk, idx) => {
    const k = tokens.length - 1 - idx;
    const x = right - size * (k + 1) - gap * k;
    const icon = icons?.[normalizeSymbolCode(tk.label) ?? ""];
    if (icon) {
      const r = Math.min(size / (icon.meta.width || 1), size / (icon.meta.height || 1));
      const iw = (icon.meta.width || 1) * r, ih = (icon.meta.height || 1) * r;
      children.push(createImage({ assetId: icon.assetId, name: `Symbole ${idx + 1} (${tk.label})`, x: x + (size - iw) / 2, y: cy - ih / 2, width: iw, height: ih }));
      return;
    }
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
/* Filigrane                                                            */
/* ------------------------------------------------------------------ */

export function buildWatermark(w: WizardWatermark, rules: Box, zone?: Box): Layer | null {
  if (w.mode === "none") return null;
  const area = zone ?? rules;
  const size = Math.min(area.width, area.height) * 0.8 * Math.min(2, Math.max(0.3, w.scale || 1));
  const x = area.x + (area.width - size) / 2 + (w.offsetX || 0) * area.width * 0.5;
  const y = area.y + (area.height - size) / 2 + (w.offsetY || 0) * area.height * 0.5;
  const fill: Paint = w.colorLeft.toLowerCase() === w.colorRight.toLowerCase()
    ? solid(w.colorLeft)
    : { kind: "linear", angle: 0, stops: [{ offset: 0, color: w.colorLeft }, { offset: 0.499, color: w.colorLeft }, { offset: 0.5, color: w.colorRight }, { offset: 1, color: w.colorRight }] };
  let g: Layer | null = null;
  if (w.mode === "image" && w.image) {
    const { width: iw, height: ih } = w.image.meta;
    const k = Math.min(size / Math.max(1, iw), size / Math.max(1, ih));
    g = createImage({ assetId: w.image.assetId, name: "Filigrane", x: x + (size - iw * k) / 2, y: y + (size - ih * k) / 2, width: iw * k, height: ih * k });
  } else if (w.mode === "letters" && w.letters.trim()) {
    const txt = w.letters.trim().slice(0, 4).toUpperCase();
    const fs = size / Math.max(1.2, txt.length * 0.62);
    g = createText({ name: "Filigrane", text: txt, x: area.x, y: y + (size - fs * 1.2) / 2, width: area.width, fontSize: fs, align: "center", bold: true, fontFamily: "Georgia", fill });
  } else if (w.mode === "shape") {
    const def = getShape(w.shapeId);
    if (!def) return null;
    const grp = instantiateShape(def, { x, y, width: size, height: size / Math.max(0.2, def.aspect) > size ? size : size / Math.max(0.2, def.aspect) }, { main: w.colorLeft, accent: w.colorRight, dark: w.colorLeft, light: w.colorRight }, "");
    // Une seule teinte (ou deux moitiés) : toutes les primitives prennent la couleur du filigrane
    const recolor = (l: Layer) => {
      if (l.type === "group") return l.children.forEach(recolor);
      if ("fill" in l && l.fill.kind !== "none" && l.blendMode !== "destination-out") (l as { fill: Paint }).fill = fill;
      if ("stroke" in l && l.stroke.enabled) l.stroke = { ...l.stroke, color: w.colorLeft };
    };
    recolor(grp);
    grp.name = "Filigrane";
    g = grp;
  }
  if (!g) return null;
  g.opacity = Math.min(1, Math.max(0.03, w.opacity));
  g.role = "";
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

const TEXT_ROLES: Record<Exclude<keyof WizardTexts, "mana" | "nickname" | "dateStamp">, LayerRole> = {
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

function shiftLayer(l: Layer, dx: number, dy: number) {
  l.x += dx;
  l.y += dy;
}

/** Zones visées par un réglage. */
function adjustTargets(layers: Layer[], key: AdjustKey): Layer[] {
  const texts = (pred: (t: TextLayer) => boolean) => layers.filter((l): l is TextLayer => l.type === "text" && pred(l));
  switch (key) {
    case "mana": return layers.filter((l) => l.role === "mana");
    case "art": return layers.filter((l) => l.type === "image" && l.role === "art");
    case "rules": return texts((t) => t.role === "text");
    case "stats": return texts((t) => t.role === "stats" || t.role === "loyalty");
    case "collector": return texts((t) => t.name === "Infos de collection" || t.name === "Mention de collection");
    default: return texts((t) => t.role === key);
  }
}

/**
 * Boîtes des zones réglables sur la carte construite (unités du document), pour les
 * sélectionner et les glisser directement sur l'aperçu.
 */
export function zoneBoxes(layers: Layer[]): Partial<Record<AdjustKey, Box>> {
  const out: Partial<Record<AdjustKey, Box>> = {};
  for (const key of Object.keys(ADJUST_ZONES) as AdjustKey[]) {
    const bs = adjustTargets(layers, key)
      .filter((l) => l.visible)
      .map((l) => {
        if (l.type === "text") {
          const lines = Math.max(1, l.text.split("\n").length);
          return { x: l.x, y: l.y, width: l.width, height: Math.max(l.autoHeight ? 0 : l.height, l.fontSize * l.lineHeight * lines) };
        }
        if (l.type === "group") {
          const b = groupBounds(l);
          if (!b) return null;
          // Mise à l'échelle du groupe autour de son origine
          const x0 = b.x - l.x, y0 = b.y - l.y;
          return { x: l.x + x0 * l.scaleX, y: l.y + y0 * l.scaleY, width: b.width * l.scaleX, height: b.height * l.scaleY };
        }
        return boxOf(l);
      })
      .filter((b): b is Box => !!b && b.width > 0 && b.height > 0);
    if (!bs.length) continue;
    const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
    out[key] = { x, y, width: Math.max(...bs.map((b) => b.x + b.width)) - x, height: Math.max(...bs.map((b) => b.y + b.height)) - y };
  }
  return out;
}

export function applyAdjustments(layers: Layer[], state: Pick<WizardState, "adjust" | "inlineIcons">, W: number, H: number) {
  for (const [key, a] of Object.entries(state.adjust ?? {}) as [AdjustKey, ZoneAdjust | undefined][]) {
    if (!a) continue;
    const k = Math.min(3, Math.max(0.3, a.scale || 1));
    const dx = (a.dx / 100) * W, dy = (a.dy / 100) * H;
    for (const l of adjustTargets(layers, key)) {
      if (l.type === "group") {
        const b = groupBounds(l);
        if (b && k !== 1) {
          // Mise à l'échelle autour du centre du groupe
          const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
          l.x = cx * (1 - k) + k * l.x;
          l.y = cy * (1 - k) + k * l.y;
          l.scaleX *= k;
          l.scaleY *= k;
        }
        shiftLayer(l, dx, dy);
      } else if (l.type === "text") {
        if (k !== 1 && key !== "rules" && key !== "flavor" && key !== "collector") {
          // Ligne unique : la taille change autour du centre de la ligne, le texte reste à sa place
          const lh = l.fontSize * l.lineHeight;
          l.fontSize *= k;
          l.y -= (l.fontSize * l.lineHeight - lh) / 2;
        } else if (k !== 1) l.fontSize *= k;
        if (a.align) l.align = a.align;
        shiftLayer(l, dx, dy);
      } else if (l.type === "image") {
        // Illustration : la boîte de l'image grandit autour de son centre, le recadrage est conservé
        const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
        l.width *= k;
        l.height *= k;
        l.x = cx - l.width / 2 + dx;
        l.y = cy - l.height / 2 + dy;
      }
    }
  }
  const ii = state.inlineIcons;
  if (ii && (ii.scale !== 1 || ii.offsetY !== 0)) {
    walkLayers(layers, (l) => {
      if (l.type !== "text" || !l.symbols) return;
      l.symbolScale = Math.min(2, Math.max(0.4, ii.scale));
      l.symbolOffsetY = Math.min(1, Math.max(-1, ii.offsetY));
    });
  }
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
  const t = getCardType(state.frame.typeId);
  const [wMm, hMm] = t.landscape ? [88, 63] : [63, 88];
  const built = buildTemplate(state.frame.typeId, state.frame.styleId, wMm, hMm);
  const card = createCard({ name, background: built.background, widthMm: wMm, heightMm: hMm });
  const effects = state.frame.effects ?? [];
  const style = getStyle(state.frame.styleId);
  card.faces[0]!.layers = applyFrameEffects(built.front, effects, mmToDoc(wMm), mmToDoc(hMm), style);
  if (effects.includes("fullart") || effects.includes("devoid")) card.faces[0]!.background = style.art;
  if (state.frame.printMargin) {
    // Marge d'impression de 1/8 de pouce (3,175 mm) : fond perdu noir autour de la carte
    card.bleedMm = 3.175;
    card.metadata.printMargin = "1";
  }
  if (built.back) card.faces.push({ id: newId("f"), label: "Verso", background: built.background, layers: applyFrameEffects(built.back, effects.filter((e) => e !== "legendary"), mmToDoc(wMm), mmToDoc(hMm), style), guides: [] });
  card.metadata = { ...card.metadata, cardType: state.frame.typeId, ...(effects.length ? { frameEffects: effects.join(",") } : {}) };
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
  const icons = state.icons?.enabled && Object.keys(state.icons.set).length ? state.icons.set : undefined;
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
    let value = state.texts[key].trim();
    // « Sans texte » : pas de règles ni d'ambiance
    if ((key === "rules" || key === "flavor") && state.frame.kind === "template" && state.frame.effects?.includes("textless")) value = "";
    if (key === "rules" && state.textOptions.hideReminder) value = value.replace(/[ \t]*\([^()]*\)/g, "").replace(/\n{3,}/g, "\n\n").trim();
    // Surnom : il prend la place du titre, le vrai nom est rappelé en petit
    if (key === "title" && state.texts.nickname.trim()) value = state.texts.nickname.trim();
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
    const group = manaInput ? buildManaGroup(manaInput, right, cy, size, icons) : null;
    const idx = oldMana ? layers.indexOf(oldMana) : layers.length;
    layers = layers.filter((l) => l !== oldMana);
    if (group) layers.splice(idx, 0, group);
    if (title) {
      const titleRight = right - manaWidth(manaInput, size) - (manaInput ? size * 0.3 : 0);
      title.width = Math.max(W * 0.2, titleRight - title.x);
    }
  }

  // Taille du texte des règles et d'ambiance
  const k = Math.min(1.6, Math.max(0.6, state.textOptions.rulesScale || 1));
  if (k !== 1) for (const l of layers) if (isText(l) && (l.role === "text" || l.role === "flavor")) l.fontSize *= k;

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
    img.rotation += state.art.rotation || 0;
    layers.splice(zi >= 0 ? zi + 1 : 0, 0, img);
    assets[art.assetId] = art.meta;
    assetData[art.assetId] = art.dataUrl;
  }

  // Petits textes posés sur l'illustration : nom d'origine (surnom), tampon de date, numéro de série
  const artZone = layers.find((l) => l.role === "art" && l.type !== "group" && l.type !== "text") as (Layer & Box) | undefined;
  const ab: Box = artZone ? { x: artZone.x, y: artZone.y, width: artZone.width, height: artZone.height } : { x: m, y: H * 0.12, width: W - 2 * m, height: H * 0.44 };
  const overlay = (name: string, value: string, x: number, y: number, w: number, size: number, align: "left" | "right" = "left", italic = false) => {
    const t = createText({ name, text: value, x, y, width: w, fontSize: size, align, italic, bold: !italic, fontFamily: "Arial", fill: solid("#FFFFFF"), stroke: defaultStroke(true, "#000000", Math.max(1, size * 0.12)) });
    layers.push(t);
    return t;
  };
  if (state.texts.nickname.trim() && state.texts.title.trim()) overlay("Nom d'origine", state.texts.title.trim(), ab.x + ab.width * 0.03, ab.y + H * 0.008, ab.width * 0.94, H * 0.02, "left", true);
  if (state.texts.dateStamp.trim()) overlay("Tampon de date", state.texts.dateStamp.trim(), ab.x + ab.width * 0.4, ab.y + ab.height - H * 0.03, ab.width * 0.57, H * 0.019, "right");
  if (state.collector.serial.trim()) {
    const size = H * 0.017;
    const bw = W * 0.2, bh = size * 1.7;
    const bx = ab.x + ab.width * 0.03, by = ab.y + ab.height - bh - H * 0.008;
    const badge = createRect({ name: "Pastille du numéro de série", x: bx, y: by, width: bw, height: bh, fill: rarityPaint(state.collector.rarity), cornerRadius: bh / 2, stroke: defaultStroke(true, "#141414", Math.max(1, size * 0.08)) });
    const txt = createText({ name: "Numéro de série", text: state.collector.serial.trim().slice(0, 20), x: bx, y: by + (bh - size * 1.2) / 2, width: bw, fontSize: size, align: "center", bold: true, fontFamily: "Arial", fill: solid(state.collector.rarity === "common" ? "#FFFFFF" : "#141414") });
    const g = createGroup([badge, txt], "Numéro de série");
    layers.push(g);
  }

  /* --- Filigrane : au-dessus de l'encadré des capacités, sous les textes --- */
  const wm = buildWatermark(state.watermark, rulesBox, layers.find((l) => isShape(l) && l.role === "text") as (Layer & Box) | undefined);
  if (wm) {
    const anchor = layers.find((l) => isShape(l) && l.role === "text") ?? layers.find((l) => l.type === "group" && l.name.startsWith("Cadre"));
    const ti = layers.findIndex((l) => isText(l) && (l.role === "text" || l.role === "flavor"));
    const idx = anchor ? layers.indexOf(anchor) + 1 : ti >= 0 ? ti : layers.length;
    layers.splice(idx, 0, wm);
    if (state.watermark.mode === "image" && state.watermark.image) {
      assets[state.watermark.image.assetId] = state.watermark.image.meta;
      assetData[state.watermark.image.assetId] = state.watermark.image.dataUrl;
    }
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
      const dx = (state.symbol.offsetX || 0) * symBox.height, dy = (state.symbol.offsetY || 0) * symBox.height;
      sym.x += dx;
      sym.y += dy;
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
    const artist = c.artist.trim();
    const letter = c.rarityLetter === false ? "" : RARITY_LETTERS[c.rarity];
    const line1 = c.newStyle
      ? [letter, c.number.trim() ? c.number.trim().padStart(4, "0") : ""].filter(Boolean).join(" ")
      : [num, letter].filter(Boolean).join(" ");
    const line2 = c.newStyle
      ? [[c.setCode.trim().toUpperCase(), c.language.trim().toUpperCase()].filter(Boolean).join(" • "), artist ? `✒ ${artist}` : ""].filter(Boolean).join("  ")
      : [c.setCode.trim().toUpperCase(), c.language.trim().toUpperCase()].filter(Boolean).join(" · ");
    const text = [line1, line2].filter(Boolean).join("\n");
    const x = oldInfo ? oldInfo.x : m;
    // Tout vidé : rien n'est écrit en bas de la carte
    if (text) layers.push(createText({ name: "Infos de collection", text, x, y: footTop, width: c.newStyle ? W * 0.5 : W * 0.34, fontSize: footSize, lineHeight: 1.15, fontFamily: "Arial", bold: true, fill: footFill, stroke: footStroke }));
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

  // Jeu d'icônes personnel : « {W} », « {T} »… des textes s'affichent avec les icônes importées
  if (icons) {
    walkLayers(layers, (l) => {
      if (l.type !== "text" || !l.text.includes("{")) return;
      const map: Record<string, string> = {};
      for (const code of symbolCodesIn(l.text)) if (icons[code]) map[code] = icons[code]!.assetId;
      if (Object.keys(map).length) l.symbols = map;
    });
    const used = collectAssetIds(layers);
    for (const icon of Object.values(icons)) {
      if (!used.has(icon.assetId)) continue;
      assets[icon.assetId] = icon.meta;
      assetData[icon.assetId] = icon.dataUrl;
    }
  }

  // Réglages manuels (étape Textes) : position, taille, alignement de chaque zone
  applyAdjustments(layers, state, W, H);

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
