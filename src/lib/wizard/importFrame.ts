/**
 * Import d'un cadre dans le créateur pas à pas : image de cadre (PNG/WebP/SVG,
 * idéalement avec une fenêtre transparente) ou fichier de cadre Arcana (.json).
 * Fonctions pures, testées unitairement.
 */
import { createImage, createRect } from "../document/factory";
import type { AssetMeta, Layer, LayerRole } from "../document/types";
import { mmToDoc } from "../geometry/units";
import type { FramePayload } from "../library/types";

export interface FracBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Fenêtre d'illustration d'une image de cadre : la plus grande zone transparente
 * qui ne touche pas le bord (les coins arrondis transparents sont ignorés).
 * `alpha` : canal alpha d'une version réduite de l'image (w × h). Résultat en fractions 0..1.
 */
export function findTransparentWindow(alpha: ArrayLike<number>, w: number, h: number, threshold = 40): FracBox | null {
  const seen = new Uint8Array(w * h);
  let best: { n: number; x0: number; y0: number; x1: number; y1: number } | null = null;
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || alpha[start]! > threshold) continue;
    let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, touches = false;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nb) {
        if (j >= 0 && !seen[j] && alpha[j]! <= threshold) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (!touches && n >= w * h * 0.02 && (!best || n > best.n)) best = { n, x0, y0, x1, y1 };
  }
  if (!best) return null;
  // Une cellule de marge : l'illustration déborde sous le cadre opaque plutôt que de laisser un liseré vide
  const x0 = Math.max(0, best.x0 - 1), y0 = Math.max(0, best.y0 - 1), x1 = Math.min(w - 1, best.x1 + 1), y1 = Math.min(h - 1, best.y1 + 1);
  return { x: x0 / w, y: y0 / h, width: (x1 - x0 + 1) / w, height: (y1 - y0 + 1) / h };
}

/** Cadre en image : l'image couvre la carte, la fenêtre (si trouvée) devient la zone d'illustration. */
export function framePayloadFromImage(meta: AssetMeta, dataUrl: string, window: FracBox | null, widthMm = 63, heightMm = 88): FramePayload {
  const W = mmToDoc(widthMm), H = mmToDoc(heightMm);
  const layers: Layer[] = [];
  if (window) {
    const zone = createRect({ name: "Fenêtre d'illustration", x: window.x * W, y: window.y * H, width: window.width * W, height: window.height * H, fill: { kind: "none" } });
    zone.role = "art";
    layers.push(zone);
  }
  const img = createImage({ assetId: meta.id, name: `Cadre : ${meta.name}`.slice(0, 120), x: 0, y: 0, width: W, height: H });
  layers.push(img);
  return {
    widthMm,
    heightMm,
    cornerRadiusMm: 3,
    layers,
    assets: { [meta.id]: meta },
    assetData: { [meta.id]: dataUrl },
  };
}

/* ------------------------------------------------------------------ */
/* Cadre en plusieurs calques (ZIP ou plusieurs PNG de même taille)      */
/* ------------------------------------------------------------------ */

export interface ImportedLayer {
  /** Nom du fichier sans extension (ex. « 04_cartouche_nom ») */
  name: string;
  /** Image recadrée sur son contenu ; null si le calque est vide */
  image: { meta: AssetMeta; dataUrl: string } | null;
  /** Boîte du contenu en pixels de l'image source ; null si vide */
  bbox: { x: number; y: number; width: number; height: number } | null;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Rôle deviné d'après le nom du fichier. Les calques « texte_… » sont des textes d'exemple. */
export function guessLayerRole(fileName: string): { role: LayerRole; isText: boolean } {
  const n = norm(fileName);
  // « 05_texte_nom » : texte d'exemple en image ; « 18_panneau_regles » : fond de zone
  const isText = /(^|[^a-z])texte?([^a-z]|$)/.test(n) && !/(panneau|cartouche|bandeau|zone|cadre|fond)/.test(n);
  let role: LayerRole = "";
  if (/(illustration|artwork|(^|[^a-z])art([^a-z]|$)|image_?carte)/.test(n) && !/cadre/.test(n)) role = "art";
  else if (/(nom|titre|title|name)/.test(n)) role = "title";
  else if (/(regle|capacit|rules|ability|panneau)/.test(n)) role = "text";
  else if (/(ambiance|flavor)/.test(n)) role = "flavor";
  else if (/(stat|force|endurance|power|tough)/.test(n)) role = "stats";
  else if (/(loyaute|loyalty)/.test(n)) role = "loyalty";
  else if (/(symbole|edition|extension|rarete|rarity|set_?symbol)/.test(n)) role = "rarity";
  else if (/(type)/.test(n)) role = "type";
  else if (/(mana|cout|cost)/.test(n)) role = "mana";
  else if (/(signature|artiste|artist)/.test(n)) role = "signature";
  else if (/(bordure|contour|border)/.test(n)) role = "outer";
  else if (/(fond|background)/.test(n)) role = "background";
  return { role, isText: isText && role !== "art" };
}

/**
 * Construit un cadre à partir de calques images (ordre : du bas vers le haut).
 * - chaque image devient un calque, nommé d'après son fichier ;
 * - les cartouches (nom, type, règles, stats) reçoivent une zone de rôle invisible pour placer les vrais textes ;
 * - les textes d'exemple en image sont conservés mais masqués (remplacés par des textes modifiables) ;
 * - la fenêtre d'illustration vient du calque « illustration » s'il a un contenu, sinon de la transparence détectée.
 */
export function framePayloadFromLayers(layers: ImportedLayer[], srcW: number, srcH: number, window: FracBox | null, widthMm = 63, heightMm = 88): { payload: FramePayload; roles: string[]; hiddenTexts: string[] } {
  const W = mmToDoc(widthMm), H = mmToDoc(heightMm);
  const kx = W / srcW, ky = H / srcH;
  const out: Layer[] = [];
  const assets: Record<string, AssetMeta> = {};
  const assetData: Record<string, string> = {};
  const roles: string[] = [];
  const hiddenTexts: string[] = [];
  const zoneFor = (role: LayerRole, b: { x: number; y: number; width: number; height: number }, label: string) => {
    const z = createRect({ name: `Zone : ${label}`, x: b.x * kx, y: b.y * ky, width: b.width * kx, height: b.height * ky, fill: { kind: "none" } });
    z.role = role;
    return z;
  };
  let artPlaced = false;
  for (const l of layers) {
    const { role, isText } = guessLayerRole(l.name);
    if (role === "art" && !artPlaced) {
      const b = l.bbox ?? (window ? { x: window.x * srcW, y: window.y * srcH, width: window.width * srcW, height: window.height * srcH } : null);
      if (b) {
        out.push(zoneFor("art", b, "illustration"));
        artPlaced = true;
        roles.push("art");
      }
      // Une illustration d'exemple n'est pas reprise : l'étape 3 fournit la vraie
      continue;
    }
    if (!l.image || !l.bbox) continue;
    const b = l.bbox;
    const img = createImage({ assetId: l.image.meta.id, name: l.name.slice(0, 120), x: b.x * kx, y: b.y * ky, width: b.width * kx, height: b.height * ky });
    assets[l.image.meta.id] = l.image.meta;
    assetData[l.image.meta.id] = l.image.dataUrl;
    if (isText) {
      img.visible = false;
      img.name = `${l.name} (texte d'exemple masqué)`.slice(0, 120);
      hiddenTexts.push(l.name);
      out.push(img);
      continue;
    }
    if (role === "rarity" || role === "mana" || role === "signature") {
      img.role = role;
      roles.push(role);
      out.push(img);
      continue;
    }
    if (role === "title" || role === "type" || role === "text" || role === "stats" || role === "loyalty" || role === "flavor") {
      out.push(img);
      if (!roles.includes(role)) {
        out.push(zoneFor(role, b, l.name));
        roles.push(role);
      }
      continue;
    }
    if (role) img.role = role;
    out.push(img);
  }
  // Pas de calque « illustration » : fenêtre transparente détectée, tout en bas
  if (!artPlaced && window) {
    out.unshift(zoneFor("art", { x: window.x * srcW, y: window.y * srcH, width: window.width * srcW, height: window.height * srcH }, "illustration"));
    roles.push("art");
  }
  return { payload: { widthMm, heightMm, cornerRadiusMm: 3, layers: out, assets, assetData }, roles, hiddenTexts };
}
