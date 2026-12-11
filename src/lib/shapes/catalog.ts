/**
 * Catalogue de formes originales, généré de façon déterministe (aucun dessin
 * repris d'un jeu existant). Les identifiants sont stables : l'IA les cite.
 */
import type { Prim, ShapeCategory, ShapeDef, Slot } from "./types";

const TAU = Math.PI * 2;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function ring(cx: number, cy: number, rx: number, ry: number, n: number, start = -Math.PI / 2): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = start + (i / n) * TAU;
    out.push(r3(cx + Math.cos(a) * rx), r3(cy + Math.sin(a) * ry));
  }
  return out;
}

function starPts(n: number, inner: number, cx = 0.5, cy = 0.5, r = 0.5): number[] {
  const out: number[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i / (n * 2)) * TAU;
    const rr = i % 2 === 0 ? r : r * inner;
    out.push(r3(cx + Math.cos(a) * rr), r3(cy + Math.sin(a) * rr));
  }
  return out;
}

const path = (pts: number[], closed = true, tension = 0, fill: Slot = closed ? "main" : "none", stroke?: Slot, sw?: number): Prim => ({ k: "path", pts, closed, tension, fill, ...(stroke ? { stroke, sw: sw ?? 0.04 } : {}) });
const ell = (x: number, y: number, w: number, h: number, fill: Slot = "main", extra: Partial<Prim> = {}): Prim => ({ k: "ellipse", x, y, w, h, fill, ...extra }) as Prim;
const rect = (x: number, y: number, w: number, h: number, fill: Slot = "main", extra: Partial<Prim> = {}): Prim => ({ k: "rect", x, y, w, h, fill, ...extra }) as Prim;
const star = (x: number, y: number, w: number, h: number, n: number, inner: number, fill: Slot = "main", extra: Partial<Prim> = {}): Prim => ({ k: "star", x, y, w, h, n, inner, fill, ...extra }) as Prim;
const poly = (x: number, y: number, w: number, h: number, sides: number, fill: Slot = "main", extra: Partial<Prim> = {}): Prim => ({ k: "polygon", x, y, w, h, sides, fill, ...extra }) as Prim;

/** Place des primitives (définies dans 0..1) dans la sous-boîte (x, y, s×s). */
function fit(prims: Prim[], x: number, y: number, w: number, h = w): Prim[] {
  return prims.map((p) => {
    if (p.k === "path") {
      const pts = p.pts.map((v, i) => r3(i % 2 === 0 ? x + v * w : y + v * h));
      return { ...p, pts };
    }
    return { ...p, x: r3(x + p.x * w), y: r3(y + p.y * h), w: r3(p.w * w), h: r3(p.h * h) };
  });
}

const defs: ShapeDef[] = [];
const add = (id: string, name: string, category: ShapeCategory, tags: string[], prims: Prim[], aspect = 1) => defs.push({ id, name, category, tags, prims, aspect });

/* ---------------------------------------------------------------- */
/* Symboles (dessins originaux) × 4 présentations                    */
/* ---------------------------------------------------------------- */

function spiral(turns: number, cx = 0.5, cy = 0.5, r = 0.45): number[] {
  const out: number[] = [];
  const n = Math.round(turns * 14);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * turns * TAU;
    out.push(r3(cx + Math.cos(a) * r * t), r3(cy + Math.sin(a) * r * t));
  }
  return out;
}

const SYMBOLS: { id: string; name: string; tags: string[]; prims: Prim[] }[] = [
  { id: "flame", name: "Flamme", tags: ["feu", "rouge", "chaleur"], prims: [path([0.5, 0, 0.74, 0.3, 0.86, 0.62, 0.7, 0.92, 0.5, 1, 0.3, 0.92, 0.14, 0.62, 0.3, 0.34, 0.42, 0.5], true, 0.45), path([0.5, 0.45, 0.62, 0.66, 0.58, 0.88, 0.5, 0.94, 0.42, 0.88, 0.38, 0.68], true, 0.45, "light")] },
  { id: "drop", name: "Goutte", tags: ["eau", "bleu", "pluie"], prims: [path([0.5, 0, 0.78, 0.48, 0.84, 0.72, 0.5, 1, 0.16, 0.72, 0.22, 0.48], true, 0.5), ell(0.32, 0.55, 0.14, 0.22, "light", { opacity: 0.7 })] },
  { id: "leaf", name: "Feuille", tags: ["nature", "vert", "forêt"], prims: [path([0.5, 0, 0.86, 0.36, 0.8, 0.72, 0.5, 1, 0.2, 0.72, 0.14, 0.36], true, 0.5), path([0.5, 0.1, 0.5, 0.95], false, 0, "none", "dark", 0.05)] },
  { id: "moon", name: "Croissant de lune", tags: ["nuit", "lune", "mystère"], prims: [ell(0.08, 0.08, 0.84, 0.84), ell(0.32, 0.02, 0.76, 0.76, "main", { cut: true })] },
  { id: "sun", name: "Soleil", tags: ["lumière", "jour", "blanc"], prims: [star(0, 0, 1, 1, 12, 0.72), ell(0.22, 0.22, 0.56, 0.56, "accent")] },
  { id: "bolt", name: "Éclair", tags: ["foudre", "énergie", "tempête"], prims: [path([0.62, 0, 0.18, 0.56, 0.46, 0.56, 0.34, 1, 0.84, 0.4, 0.56, 0.4, 0.74, 0], true, 0)] },
  { id: "snowflake", name: "Flocon", tags: ["glace", "hiver", "froid"], prims: [0, 60, 120].map((rot) => rect(0.46, 0, 0.08, 1, "main", { rot })).concat([poly(0.36, 0.36, 0.28, 0.28, 6, "accent")]) },
  { id: "sword", name: "Épée", tags: ["arme", "guerrier", "combat"], prims: [path([0.5, 0, 0.57, 0.12, 0.57, 0.66, 0.43, 0.66, 0.43, 0.12], true, 0), rect(0.22, 0.66, 0.56, 0.07, "accent", { r: 0.03 }), rect(0.45, 0.73, 0.1, 0.18, "dark"), ell(0.42, 0.88, 0.16, 0.12, "accent")] },
  { id: "shield", name: "Bouclier", tags: ["défense", "protection", "chevalier"], prims: [path([0.1, 0.05, 0.9, 0.05, 0.9, 0.45, 0.5, 1, 0.1, 0.45], true, 0.15), path([0.5, 0.12, 0.5, 0.88], false, 0, "none", "accent", 0.06), path([0.18, 0.38, 0.82, 0.38], false, 0, "none", "accent", 0.06)] },
  { id: "crown", name: "Couronne", tags: ["roi", "noblesse", "pouvoir"], prims: [path([0.05, 0.85, 0.05, 0.28, 0.28, 0.55, 0.5, 0.12, 0.72, 0.55, 0.95, 0.28, 0.95, 0.85], true, 0), rect(0.05, 0.78, 0.9, 0.1, "accent"), ell(0.44, 0.48, 0.12, 0.12, "accent")] },
  { id: "eye", name: "Œil", tags: ["vision", "mystère", "magie"], prims: [path([0, 0.5, 0.5, 0.12, 1, 0.5, 0.5, 0.88], true, 0.5), ell(0.32, 0.32, 0.36, 0.36, "accent"), ell(0.43, 0.43, 0.14, 0.14, "dark")] },
  { id: "heart", name: "Cœur", tags: ["vie", "amour", "soin"], prims: [path([0.5, 0.24, 0.64, 0.06, 0.86, 0.04, 1, 0.26, 0.92, 0.54, 0.5, 0.96, 0.08, 0.54, 0, 0.26, 0.14, 0.04, 0.36, 0.06], true, 0.3)] },
  { id: "gem", name: "Gemme", tags: ["cristal", "trésor", "rare"], prims: [path([0.2, 0.08, 0.8, 0.08, 1, 0.36, 0.5, 1, 0, 0.36], true, 0), path([0, 0.36, 1, 0.36], false, 0, "none", "light", 0.03), path([0.2, 0.08, 0.35, 0.36, 0.5, 1, 0.65, 0.36, 0.8, 0.08], false, 0, "none", "light", 0.03)] },
  { id: "mountain", name: "Montagne", tags: ["terre", "roche", "sommet"], prims: [path([0, 1, 0.34, 0.28, 0.5, 0.56, 0.7, 0.1, 1, 1], true, 0), path([0.62, 0.27, 0.7, 0.1, 0.79, 0.3, 0.72, 0.26], true, 0, "light")] },
  { id: "tree", name: "Arbre", tags: ["forêt", "nature", "vie"], prims: [rect(0.44, 0.7, 0.12, 0.3, "dark"), path([0.5, 0, 0.8, 0.34, 0.2, 0.34], true, 0), path([0.5, 0.18, 0.88, 0.56, 0.12, 0.56], true, 0), path([0.5, 0.36, 0.95, 0.78, 0.05, 0.78], true, 0)] },
  { id: "wave", name: "Vague", tags: ["eau", "mer", "océan"], prims: [path([0, 0.42, 0.25, 0.22, 0.5, 0.42, 0.75, 0.22, 1, 0.42], false, 0.5, "none", "main", 0.1), path([0, 0.72, 0.25, 0.52, 0.5, 0.72, 0.75, 0.52, 1, 0.72], false, 0.5, "none", "accent", 0.1)] },
  { id: "spiral", name: "Spirale", tags: ["magie", "vent", "énergie"], prims: [path(spiral(2.6), false, 0.4, "none", "main", 0.07)] },
  { id: "arrow", name: "Flèche", tags: ["direction", "vitesse", "chasse"], prims: [path([0, 0.38, 0.58, 0.38, 0.58, 0.12, 1, 0.5, 0.58, 0.88, 0.58, 0.62, 0, 0.62], true, 0)] },
  { id: "key", name: "Clé", tags: ["secret", "porte", "accès"], prims: [ell(0.04, 0.3, 0.4, 0.4), ell(0.14, 0.4, 0.2, 0.2, "main", { cut: true }), rect(0.4, 0.45, 0.56, 0.1), rect(0.78, 0.55, 0.07, 0.16), rect(0.89, 0.55, 0.07, 0.12)] },
  { id: "hourglass", name: "Sablier", tags: ["temps", "patience"], prims: [path([0.2, 0.06, 0.8, 0.06, 0.56, 0.5, 0.8, 0.94, 0.2, 0.94, 0.44, 0.5], true, 0), rect(0.14, 0, 0.72, 0.07, "dark"), rect(0.14, 0.93, 0.72, 0.07, "dark")] },
  { id: "feather", name: "Plume", tags: ["air", "vol", "écriture"], prims: [path([0.62, 0, 0.82, 0.3, 0.64, 0.72, 0.42, 0.92, 0.3, 0.62, 0.42, 0.24], true, 0.5), path([0.6, 0.06, 0.28, 1], false, 0.2, "none", "dark", 0.04)] },
  { id: "cloud", name: "Nuage", tags: ["ciel", "air", "tempête"], prims: [ell(0.05, 0.42, 0.4, 0.36), ell(0.26, 0.2, 0.46, 0.5), ell(0.55, 0.36, 0.4, 0.4), rect(0.2, 0.58, 0.6, 0.2)] },
  { id: "paw", name: "Empreinte", tags: ["bête", "animal", "piste"], prims: [ell(0.26, 0.46, 0.48, 0.44), ell(0.08, 0.22, 0.18, 0.24), ell(0.3, 0.04, 0.18, 0.24), ell(0.52, 0.04, 0.18, 0.24), ell(0.74, 0.22, 0.18, 0.24)] },
  { id: "triskel", name: "Triskèle", tags: ["celtique", "cycle", "magie"], prims: [0, 120, 240].map((deg) => {
    const a = (deg * Math.PI) / 180;
    const pts = spiral(1.2, 0.5 + Math.cos(a) * 0.2, 0.5 + Math.sin(a) * 0.2, 0.26);
    return path(pts, false, 0.4, "none", "main", 0.07);
  }) },
  { id: "tower", name: "Tour", tags: ["château", "forteresse", "garde"], prims: [rect(0.25, 0.25, 0.5, 0.75), ...[0, 1, 2].map((i) => rect(0.25 + i * 0.2, 0.1, 0.1, 0.15)), path([0.42, 1, 0.42, 0.72, 0.5, 0.64, 0.58, 0.72, 0.58, 1], true, 0, "dark")] },
  { id: "infinity", name: "Infini", tags: ["éternité", "boucle"], prims: [path([0.5, 0.5, 0.75, 0.25, 0.95, 0.5, 0.75, 0.75, 0.5, 0.5, 0.25, 0.25, 0.05, 0.5, 0.25, 0.75], true, 0.5, "none", "main", 0.08)] },
  { id: "skullbone", name: "Os croisés", tags: ["mort", "ombre", "noir"], prims: [rect(0.08, 0.44, 0.84, 0.12, "main", { rot: 40, r: 0.06 }), rect(0.08, 0.44, 0.84, 0.12, "main", { rot: -40, r: 0.06 })] },
  { id: "clover", name: "Trèfle", tags: ["chance", "nature"], prims: [ell(0.29, 0.04, 0.42, 0.42), ell(0.04, 0.38, 0.42, 0.42), ell(0.54, 0.38, 0.42, 0.42), rect(0.46, 0.6, 0.08, 0.4, "dark")] },
  { id: "plus", name: "Croix pleine", tags: ["soin", "bénédiction"], prims: [rect(0.36, 0.05, 0.28, 0.9, "main", { r: 0.04 }), rect(0.05, 0.36, 0.9, 0.28, "main", { r: 0.04 })] },
  { id: "orb", name: "Orbe", tags: ["magie", "arcane", "sphère"], prims: [ell(0.05, 0.05, 0.9, 0.9), ell(0.2, 0.16, 0.3, 0.22, "light", { opacity: 0.65 }), ell(0.05, 0.05, 0.9, 0.9, "none", { stroke: "dark", sw: 0.04 })] },
];

const SYMBOL_FRAMES: { id: string; name: string; wrap: (inner: Prim[]) => Prim[] }[] = [
  { id: "plain", name: "", wrap: (p) => p },
  { id: "circle", name: "en médaillon", wrap: (p) => [ell(0, 0, 1, 1, "dark"), ell(0.04, 0.04, 0.92, 0.92, "none", { stroke: "accent", sw: 0.04 }), ...fit(p, 0.2, 0.2, 0.6)] },
  { id: "hex", name: "en hexagone", wrap: (p) => [poly(0, 0, 1, 1, 6, "dark", { stroke: "accent", sw: 0.04 }), ...fit(p, 0.22, 0.22, 0.56)] },
  { id: "shield", name: "sur écu", wrap: (p) => [path([0.08, 0.02, 0.92, 0.02, 0.92, 0.46, 0.5, 1, 0.08, 0.46], true, 0.15, "dark", "accent", 0.04), ...fit(p, 0.24, 0.14, 0.52)] },
];

for (const s of SYMBOLS) {
  for (const f of SYMBOL_FRAMES) {
    // Sur un fond, une découpe percerait aussi le fond : elle devient une forme de la couleur du fond.
    const inner = f.id === "plain" ? s.prims : s.prims.map((p) => (p.cut ? { ...p, cut: false, fill: "dark" as Slot } : p));
    add(`symbol-${s.id}${f.id === "plain" ? "" : `-${f.id}`}`, f.name ? `${s.name} ${f.name}` : s.name, "symbol", [...s.tags, f.id], f.wrap(inner));
  }
}

/* ---------------------------------------------------------------- */
/* Étoiles et éclats                                                  */
/* ---------------------------------------------------------------- */
const INNER = [
  [0.22, "aiguë"],
  [0.38, "fine"],
  [0.55, "ronde"],
  [0.75, "dentelée"],
] as const;
for (const n of [4, 5, 6, 7, 8, 10, 12, 16]) {
  for (const [inner, label] of INNER) add(`star-${n}-${Math.round(inner * 100)}`, `Étoile ${n} branches ${label}`, "star", ["étoile", "éclat", String(n)], [star(0, 0, 1, 1, n, inner)]);
  add(`star-${n}-double`, `Étoile ${n} branches double`, "star", ["étoile", "double"], [star(0, 0, 1, 1, n, 0.4), star(0.2, 0.2, 0.6, 0.6, n, 0.45, "accent", { rot: 180 / n })]);
  add(`star-${n}-ringed`, `Étoile ${n} branches cerclée`, "star", ["étoile", "cercle"], [ell(0.06, 0.06, 0.88, 0.88, "none", { stroke: "accent", sw: 0.05 }), star(0.1, 0.1, 0.8, 0.8, n, 0.42)]);
}
for (const n of [16, 24, 32]) add(`burst-${n}`, `Éclat solaire ${n} rayons`, "star", ["éclat", "explosion", "lumière"], [star(0, 0, 1, 1, n, 0.62), ell(0.25, 0.25, 0.5, 0.5, "accent")]);
add("sparkle-cluster", "Scintillements", "star", ["scintillement", "magie"], [star(0.05, 0.1, 0.55, 0.55, 4, 0.22), star(0.55, 0.05, 0.35, 0.35, 4, 0.22, "accent"), star(0.55, 0.58, 0.4, 0.4, 4, 0.22)]);
add("compass-rose", "Rose des vents", "star", ["boussole", "voyage", "carte"], [star(0, 0, 1, 1, 4, 0.18), star(0.12, 0.12, 0.76, 0.76, 4, 0.2, "accent", { rot: 45 }), ell(0.42, 0.42, 0.16, 0.16, "dark")]);

/* ---------------------------------------------------------------- */
/* Polygones et gemmes                                                */
/* ---------------------------------------------------------------- */
const POLY_NAMES: Record<number, string> = { 3: "Triangle", 4: "Losange", 5: "Pentagone", 6: "Hexagone", 7: "Heptagone", 8: "Octogone", 9: "Ennéagone", 10: "Décagone", 12: "Dodécagone" };
for (const sides of [3, 4, 5, 6, 7, 8, 9, 10, 12]) {
  const nm = POLY_NAMES[sides]!;
  add(`poly-${sides}`, nm, "polygon", ["polygone", "forme"], [poly(0, 0, 1, 1, sides)]);
  add(`poly-${sides}-framed`, `${nm} serti`, "polygon", ["polygone", "serti"], [poly(0, 0, 1, 1, sides, "accent"), poly(0.1, 0.1, 0.8, 0.8, sides)]);
  add(`poly-${sides}-facet`, `${nm} à facettes`, "polygon", ["gemme", "facettes"], [poly(0, 0, 1, 1, sides), poly(0.25, 0.25, 0.5, 0.5, sides, "light", { opacity: 0.6 }), ...ring(0.5, 0.5, 0.5, 0.5, sides).reduce<Prim[]>((acc, _v, i, arr) => (i % 2 === 0 ? [...acc, path([0.5, 0.5, arr[i]!, arr[i + 1]!], false, 0, "none", "dark", 0.02)] : acc), [])]);
}
add("gem-cut-oval", "Gemme ovale taillée", "polygon", ["gemme", "ovale"], [ell(0.1, 0, 0.8, 1), ell(0.28, 0.2, 0.44, 0.6, "light", { opacity: 0.5 })], 0.8);
add("gem-baguette", "Gemme baguette", "polygon", ["gemme", "rectangle"], [path([0.1, 0, 0.9, 0, 1, 0.12, 1, 0.88, 0.9, 1, 0.1, 1, 0, 0.88, 0, 0.12]), rect(0.2, 0.15, 0.6, 0.7, "light", { opacity: 0.4 })], 0.5);
add("gem-pear", "Gemme poire", "polygon", ["gemme", "goutte"], [path([0.5, 0, 0.85, 0.55, 0.75, 0.9, 0.5, 1, 0.25, 0.9, 0.15, 0.55], true, 0.45), path([0.5, 0.2, 0.68, 0.6, 0.5, 0.85, 0.32, 0.6], true, 0.3, "light")], 0.75);
add("gem-heart", "Gemme cœur", "polygon", ["gemme", "cœur"], [path([0.5, 0.3, 0.72, 0.06, 0.98, 0.26, 0.5, 0.96, 0.02, 0.26, 0.28, 0.06], true, 0.3), path([0.5, 0.42, 0.66, 0.3, 0.76, 0.4, 0.5, 0.74, 0.24, 0.4, 0.34, 0.3], true, 0.2, "light")]);
add("crystal-cluster", "Grappe de cristaux", "polygon", ["cristal", "minéral"], [path([0.4, 1, 0.3, 0.3, 0.45, 0, 0.6, 0.3, 0.55, 1]), path([0.1, 1, 0.05, 0.5, 0.18, 0.3, 0.32, 0.55, 0.35, 1], true, 0, "accent"), path([0.6, 1, 0.68, 0.45, 0.82, 0.25, 0.95, 0.5, 0.88, 1], true, 0, "accent")]);

/* ---------------------------------------------------------------- */
/* Rosaces et fleurs                                                  */
/* ---------------------------------------------------------------- */
for (const n of [4, 5, 6, 8, 10, 12]) {
  const petals = (len: number, wid: number, slot: Slot, offset = 0): Prim[] =>
    Array.from({ length: n }, (_, i) => {
      const a = -90 + offset + (i * 360) / n;
      const rad = (a * Math.PI) / 180;
      const cx = 0.5 + Math.cos(rad) * len * 0.5;
      const cy = 0.5 + Math.sin(rad) * len * 0.5;
      return ell(r3(cx - wid / 2), r3(cy - len / 2), wid, len, slot, { rot: a + 90 });
    });
  add(`flower-${n}`, `Fleur ${n} pétales`, "rosette", ["fleur", "nature", String(n)], [...petals(0.46, 0.22, "main"), ell(0.38, 0.38, 0.24, 0.24, "accent")]);
  add(`flower-${n}-double`, `Fleur double ${n} pétales`, "rosette", ["fleur", "double"], [...petals(0.5, 0.2, "main"), ...petals(0.32, 0.16, "light", 180 / n), ell(0.4, 0.4, 0.2, 0.2, "accent")]);
  add(`rosette-${n}`, `Rosace ${n} lobes`, "rosette", ["rosace", "vitrail"], [ell(0, 0, 1, 1, "dark"), ...Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU - Math.PI / 2;
    const s = 0.9 / (1 + n / 6);
    return ell(r3(0.5 + Math.cos(a) * 0.3 - s / 2), r3(0.5 + Math.sin(a) * 0.3 - s / 2), r3(s), r3(s), i % 2 ? "accent" : "main");
  }), ell(0.38, 0.38, 0.24, 0.24, "light")]);
  add(`mandala-${n}`, `Mandala ${n}`, "rosette", ["mandala", "géométrique"], [star(0, 0, 1, 1, n * 2, 0.8, "dark"), star(0.12, 0.12, 0.76, 0.76, n, 0.5, "main"), poly(0.3, 0.3, 0.4, 0.4, n, "accent"), ell(0.42, 0.42, 0.16, 0.16, "light")]);
}

/* ---------------------------------------------------------------- */
/* Coins (dessinés pour le coin supérieur gauche ; miroir à l'insertion) */
/* ---------------------------------------------------------------- */
const CORNER_STYLES: { id: string; name: string; prims: (t: number) => Prim[] }[] = [
  { id: "bracket", name: "Équerre", prims: (t) => [path([1, t / 2, t / 2, t / 2, t / 2, 1], false, 0, "none", "main", t)] },
  { id: "double", name: "Double équerre", prims: (t) => [path([1, t / 2, t / 2, t / 2, t / 2, 1], false, 0, "none", "main", t), path([0.8, t * 2.2, t * 2.2, t * 2.2, t * 2.2, 0.8], false, 0, "none", "accent", t * 0.6)] },
  { id: "curl", name: "Volute", prims: (t) => [path([1, 0.06, 0.3, 0.06, 0.08, 0.2, 0.06, 0.6, 0.06, 1], false, 0.4, "none", "main", t), path(spiral(1.3, 0.3, 0.3, 0.2), false, 0.4, "none", "accent", t * 0.7)] },
  { id: "leafy", name: "Rinceau", prims: (t) => [path([1, 0.05, 0.4, 0.08, 0.08, 0.4, 0.05, 1], false, 0.5, "none", "main", t), path([0.5, 0.06, 0.62, 0.2, 0.48, 0.28, 0.42, 0.12], true, 0.5, "accent"), path([0.06, 0.5, 0.2, 0.62, 0.28, 0.48, 0.12, 0.42], true, 0.5, "accent")] },
  { id: "notch", name: "Pan coupé", prims: (t) => [path([1, t / 2, 0.3, t / 2, t / 2, 0.3, t / 2, 1], false, 0, "none", "main", t)] },
  { id: "diamond", name: "Équerre et losange", prims: (t) => [path([1, t / 2, t / 2, t / 2, t / 2, 1], false, 0, "none", "main", t), poly(0.1, 0.1, 0.24, 0.24, 4, "accent")] },
  { id: "gem", name: "Écoinçon serti", prims: (t) => [path([0, 0, 0.7, 0, 0, 0.7], true, 0, "main"), path([0.08, 0.08, 0.5, 0.08, 0.08, 0.5], true, 0, "dark"), ell(0.13, 0.13, 0.16, 0.16, "accent", { stroke: "light", sw: t / 2 })] },
  { id: "fan", name: "Éventail", prims: (t) => [path([0, 0, 0.8, 0, 0.7, 0.4, 0.4, 0.7, 0, 0.8], true, 0.3, "main"), ...[0.2, 0.4, 0.6].map((k) => path([0, 0, 0.8 * (1 - k), 0.8 * k], false, 0, "none", "dark", t / 2))] },
  { id: "stepped", name: "Gradins", prims: (t) => [path([1, 0, 0, 0, 0, 1, 0.12, 1, 0.12, 0.36, 0.24, 0.36, 0.24, 0.24, 0.36, 0.24, 0.36, 0.12, 1, 0.12], true, 0, "main"), rect(0.3, 0.3, 0.1, 0.1, "accent", { sw: t })] },
  { id: "thorn", name: "Épines", prims: (t) => [path([1, 0.06, 0.06, 0.06, 0.06, 1], false, 0, "none", "main", t), ...[0.3, 0.55, 0.8].flatMap((k) => [path([k, 0.06, k + 0.06, 0.2, k + 0.12, 0.06], true, 0, "main"), path([0.06, k, 0.2, k + 0.06, 0.06, k + 0.12], true, 0, "main")])] },
  { id: "pearl", name: "Perles", prims: (t) => [path([1, 0.08, 0.08, 0.08, 0.08, 1], false, 0, "none", "main", t / 2), ...[0.08, 0.3, 0.52, 0.74].flatMap((k) => [ell(k, 0.02, 0.12, 0.12, "accent"), ...(k > 0.1 ? [ell(0.02, k, 0.12, 0.12, "accent")] : [])])] },
  { id: "wing", name: "Aile", prims: () => [path([0, 0, 1, 0.05, 0.75, 0.15, 0.95, 0.25, 0.6, 0.32, 0.8, 0.45, 0.4, 0.5, 0.45, 0.75, 0.2, 0.6, 0.15, 1, 0, 0.7], true, 0.25, "main")] },
  { id: "celtic", name: "Entrelacs", prims: (t) => [path([1, 0.12, 0.25, 0.12, 0.12, 0.25, 0.12, 1], false, 0.3, "none", "main", t), path([0.85, 0.28, 0.4, 0.28, 0.28, 0.4, 0.28, 0.85], false, 0.3, "none", "accent", t), ell(0.02, 0.02, 0.2, 0.2, "none", { stroke: "main", sw: t })] },
  { id: "flare", name: "Éclat d'angle", prims: () => [star(0, 0, 0.45, 0.45, 4, 0.22, "accent"), path([0.42, 0.22, 1, 0.22], false, 0, "none", "main", 0.03), path([0.22, 0.42, 0.22, 1], false, 0, "none", "main", 0.03)] },
  { id: "scroll", name: "Parchemin roulé", prims: (t) => [ell(0, 0, 0.32, 0.32, "main"), ell(0.08, 0.08, 0.16, 0.16, "dark"), path([0.16, 0, 1, 0.08], false, 0.2, "none", "main", t), path([0, 0.16, 0.08, 1], false, 0.2, "none", "main", t)] },
];
for (const c of CORNER_STYLES) {
  for (const [t, label] of [[0.06, "fin"], [0.12, "épais"]] as const) {
    add(`corner-${c.id}-${label === "fin" ? "thin" : "bold"}`, `Coin ${c.name.toLowerCase()} ${label}`, "corner", ["coin", "angle", c.id], c.prims(t));
  }
}

/* ---------------------------------------------------------------- */
/* Bordures et séparateurs (horizontaux, proportions 6:1)             */
/* ---------------------------------------------------------------- */
function wavePts(periods: number, amp: number, steps = 8): number[] {
  const out: number[] = [];
  const n = periods * steps;
  for (let i = 0; i <= n; i++) out.push(r3(i / n), r3(0.5 + Math.sin((i / n) * periods * TAU) * amp));
  return out;
}
function zigzag(periods: number, amp: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= periods * 2; i++) out.push(r3(i / (periods * 2)), r3(i % 2 ? 0.5 - amp : 0.5 + amp));
  return out;
}
const DIV = 6;
for (const periods of [3, 5, 8]) {
  for (const amp of [0.15, 0.3]) {
    add(`divider-wave-${periods}-${amp === 0.15 ? "low" : "high"}`, `Ondulation ${periods} ${amp === 0.15 ? "douce" : "marquée"}`, "divider", ["vague", "bordure"], [path(wavePts(periods, amp), false, 0.5, "none", "main", 0.16)], DIV);
    add(`divider-zigzag-${periods}-${amp === 0.15 ? "low" : "high"}`, `Zigzag ${periods} ${amp === 0.15 ? "bas" : "haut"}`, "divider", ["zigzag", "bordure"], [path(zigzag(periods, amp), false, 0, "none", "main", 0.14)], DIV);
  }
}
const CENTERS: [string, string, Prim][] = [
  ["diamond", "losange", poly(0.44, 0.1, 0.12, 0.8, 4, "accent")],
  ["circle", "perle", ell(0.46, 0.2, 0.08, 0.6, "accent")],
  ["star", "étoile", star(0.43, 0, 0.14, 1, 4, 0.3, "accent")],
  ["gem", "gemme", poly(0.44, 0.05, 0.12, 0.9, 6, "accent", { stroke: "dark", sw: 0.05 })],
  ["flower", "fleur", star(0.43, 0, 0.14, 1, 6, 0.6, "accent")],
];
for (const [id, nm, center] of CENTERS) {
  add(`divider-line-${id}`, `Filet avec ${nm}`, "divider", ["filet", "séparateur"], [rect(0, 0.45, 0.4, 0.1), rect(0.6, 0.45, 0.4, 0.1), center], DIV);
  add(`divider-double-${id}`, `Double filet avec ${nm}`, "divider", ["filet", "double"], [rect(0, 0.3, 0.4, 0.08), rect(0, 0.62, 0.4, 0.08), rect(0.6, 0.3, 0.4, 0.08), rect(0.6, 0.62, 0.4, 0.08), center], DIV);
  add(`divider-taper-${id}`, `Filet effilé avec ${nm}`, "divider", ["filet", "effilé"], [path([0, 0.5, 0.4, 0.38, 0.4, 0.62], true, 0), path([1, 0.5, 0.6, 0.38, 0.6, 0.62], true, 0), center], DIV);
}
for (const n of [6, 10, 16]) {
  add(`divider-dots-${n}`, `Pointillés ${n}`, "divider", ["points", "perles"], Array.from({ length: n }, (_, i) => ell(r3(i / n + 0.15 / n), 0.3, r3(0.7 / n), 0.4, i % 2 ? "accent" : "main")), DIV);
  add(`divider-diamonds-${n}`, `Frise de losanges ${n}`, "divider", ["losanges", "frise"], Array.from({ length: n }, (_, i) => poly(r3(i / n), 0.1, r3(1 / n), 0.8, 4, i % 2 ? "accent" : "main")), DIV);
}
add("divider-vine", "Vigne", "divider", ["vigne", "nature"], [path(wavePts(3, 0.2), false, 0.5, "none", "main", 0.08), ...[0.17, 0.5, 0.83].map((x) => path([x, 0.3, x + 0.05, 0.05, x + 0.1, 0.3, x + 0.05, 0.4], true, 0.5, "accent"))], DIV);
add("divider-rope", "Corde tressée", "divider", ["corde", "tresse"], Array.from({ length: 12 }, (_, i) => ell(r3(i / 12), 0.2, r3(1.6 / 12), 0.6, i % 2 ? "accent" : "main", { rot: 30 })), DIV);
add("divider-scroll-ends", "Filet à volutes", "divider", ["volute", "parchemin"], [rect(0.12, 0.44, 0.76, 0.12), path(spiral(1.2, 0.08, 0.5, 0.08), false, 0.4, "none", "main", 0.08), path(spiral(1.2, 0.92, 0.5, 0.08), false, 0.4, "none", "main", 0.08)], DIV);
add("divider-chain", "Chaîne", "divider", ["chaîne", "métal"], Array.from({ length: 8 }, (_, i) => ell(r3(i / 8), 0.25, r3(1.4 / 8), 0.5, "none", { stroke: i % 2 ? "accent" : "main", sw: 0.12 })), DIV);
add("divider-greek", "Grecque", "divider", ["grecque", "antique"], [path(Array.from({ length: 6 }, (_, i) => { const x = i / 6; const u = 1 / 6; return [x, 0.85, x, 0.15, x + u * 0.75, 0.15, x + u * 0.75, 0.6, x + u * 0.35, 0.6, x + u * 0.35, 0.4]; }).flat().map(r3), false, 0, "none", "main", 0.1)], DIV);

/* ---------------------------------------------------------------- */
/* Pastilles et blasons                                               */
/* ---------------------------------------------------------------- */
const BADGES: { id: string; name: string; base: (fill: Slot, stroke?: Slot) => Prim; aspect?: number }[] = [
  { id: "circle", name: "Pastille ronde", base: (f, s) => ell(0, 0, 1, 1, f, s ? { stroke: s, sw: 0.06 } : {}) },
  { id: "hex", name: "Pastille hexagonale", base: (f, s) => poly(0, 0, 1, 1, 6, f, s ? { stroke: s, sw: 0.06 } : {}) },
  { id: "octagon", name: "Pastille octogonale", base: (f, s) => poly(0, 0, 1, 1, 8, f, s ? { stroke: s, sw: 0.06 } : {}) },
  { id: "diamond", name: "Pastille losange", base: (f, s) => poly(0, 0, 1, 1, 4, f, s ? { stroke: s, sw: 0.06 } : {}) },
  { id: "rounded", name: "Pastille carrée arrondie", base: (f, s) => rect(0, 0, 1, 1, f, { r: 0.22, ...(s ? { stroke: s, sw: 0.06 } : {}) }) },
  { id: "shield", name: "Écu", base: (f, s) => path([0.06, 0.02, 0.94, 0.02, 0.94, 0.46, 0.5, 1, 0.06, 0.46], true, 0.15, f, s, 0.06), aspect: 0.85 },
  { id: "heater", name: "Écu pointu", base: (f, s) => path([0.04, 0.02, 0.96, 0.02, 0.96, 0.36, 0.5, 1, 0.04, 0.36], true, 0, f, s, 0.06), aspect: 0.85 },
  { id: "seal", name: "Sceau dentelé", base: (f, s) => star(0, 0, 1, 1, 20, 0.88, f, s ? { stroke: s, sw: 0.04 } : {}) },
  { id: "tag", name: "Étiquette", base: (f, s) => path([0, 0.2, 0.72, 0.2, 1, 0.5, 0.72, 0.8, 0, 0.8], true, 0, f, s, 0.05), aspect: 1.8 },
  { id: "pill", name: "Gélule", base: (f, s) => rect(0, 0.2, 1, 0.6, f, { r: 0.3, ...(s ? { stroke: s, sw: 0.05 } : {}) }), aspect: 2.2 },
  { id: "drop", name: "Pastille goutte", base: (f, s) => path([0.5, 0, 0.85, 0.55, 0.5, 1, 0.15, 0.55], true, 0.45, f, s, 0.06), aspect: 0.8 },
  { id: "triangle", name: "Pastille triangulaire", base: (f, s) => poly(0, 0, 1, 1, 3, f, s ? { stroke: s, sw: 0.06 } : {}) },
];
for (const b of BADGES) {
  add(`badge-${b.id}`, b.name, "badge", ["pastille", b.id], [b.base("main", "dark")], b.aspect ?? 1);
  add(`badge-${b.id}-rim`, `${b.name} à bordure`, "badge", ["pastille", "bordure"], [b.base("accent"), ...fit([b.base("main")], 0.1, 0.1, 0.8)], b.aspect ?? 1);
  add(`badge-${b.id}-double`, `${b.name} double trait`, "badge", ["pastille", "double"], [b.base("dark", "accent"), ...fit([b.base("none", "light")], 0.12, 0.12, 0.76)], b.aspect ?? 1);
}
add("ribbon-banner", "Ruban à pans", "badge", ["ruban", "bannière"], [path([0, 0.3, 0.12, 0.3, 0.12, 0.2, 0.88, 0.2, 0.88, 0.3, 1, 0.3, 0.92, 0.55, 1, 0.8, 0.8, 0.8, 0.8, 0.7, 0.2, 0.7, 0.2, 0.8, 0, 0.8, 0.08, 0.55], true, 0), rect(0.12, 0.2, 0.76, 0.5, "accent")], 3);
add("ribbon-rosette", "Cocarde", "badge", ["cocarde", "récompense"], [path([0.35, 0.55, 0.2, 1, 0.35, 0.92, 0.45, 1, 0.48, 0.6], true, 0, "accent"), path([0.65, 0.55, 0.8, 1, 0.65, 0.92, 0.55, 1, 0.52, 0.6], true, 0, "accent"), star(0.1, 0, 0.8, 0.7, 16, 0.85), ell(0.28, 0.13, 0.44, 0.44, "light")], 0.8);
add("coin-rim", "Pièce crénelée", "badge", ["pièce", "trésor", "coût"], [star(0, 0, 1, 1, 36, 0.93, "dark"), ell(0.08, 0.08, 0.84, 0.84, "main"), ell(0.18, 0.18, 0.64, 0.64, "none", { stroke: "dark", sw: 0.03 })]);
add("wax-seal", "Cachet de cire", "badge", ["cachet", "lettre"], [path(ring(0.5, 0.5, 0.5, 0.48, 14).map((v, i) => r3(v + (i % 4 === 0 ? 0.02 : -0.01))), true, 0.4), ell(0.2, 0.2, 0.6, 0.6, "dark", { opacity: 0.4 })]);

/* ---------------------------------------------------------------- */
/* Cartouches (titre, type, texte)                                    */
/* ---------------------------------------------------------------- */
const CARTOUCHES: { id: string; name: string; shape: (fill: Slot, stroke?: Slot, sw?: number) => Prim }[] = [
  { id: "rounded", name: "Cartouche arrondi", shape: (f, s, sw) => rect(0, 0, 1, 1, f, { r: 0.18, ...(s ? { stroke: s, sw } : {}) }) },
  { id: "square", name: "Cartouche droit", shape: (f, s, sw) => rect(0, 0, 1, 1, f, s ? { stroke: s, sw } : {}) },
  { id: "pill", name: "Cartouche gélule", shape: (f, s, sw) => rect(0, 0, 1, 1, f, { r: 0.5, ...(s ? { stroke: s, sw } : {}) }) },
  { id: "notched", name: "Cartouche à pans coupés", shape: (f, s, sw) => path([0.04, 0, 0.96, 0, 1, 0.25, 1, 0.75, 0.96, 1, 0.04, 1, 0, 0.75, 0, 0.25], true, 0, f, s, sw) },
  { id: "pointed", name: "Cartouche à pointes", shape: (f, s, sw) => path([0.06, 0, 0.94, 0, 1, 0.5, 0.94, 1, 0.06, 1, 0, 0.5], true, 0, f, s, sw) },
  { id: "concave", name: "Cartouche à angles rentrants", shape: (f, s, sw) => path([0.05, 0, 0.95, 0, 0.95, 0.12, 1, 0.2, 1, 0.8, 0.95, 0.88, 0.95, 1, 0.05, 1, 0.05, 0.88, 0, 0.8, 0, 0.2, 0.05, 0.12], true, 0, f, s, sw) },
  { id: "scroll", name: "Cartouche parchemin", shape: (f, s, sw) => path([0.03, 0.1, 0.5, 0, 0.97, 0.1, 1, 0.5, 0.97, 0.9, 0.5, 1, 0.03, 0.9, 0, 0.5], true, 0.25, f, s, sw) },
  { id: "bevel", name: "Cartouche biseauté", shape: (f, s, sw) => path([0.02, 0, 0.98, 0, 1, 0.12, 1, 0.88, 0.98, 1, 0.02, 1, 0, 0.88, 0, 0.12], true, 0, f, s, sw) },
  { id: "tab", name: "Cartouche à onglet", shape: (f, s, sw) => path([0, 0.2, 0.3, 0.2, 0.35, 0, 0.65, 0, 0.7, 0.2, 1, 0.2, 1, 1, 0, 1], true, 0, f, s, sw) },
  { id: "banner", name: "Cartouche bannière", shape: (f, s, sw) => path([0, 0, 1, 0, 0.96, 0.5, 1, 1, 0, 1, 0.04, 0.5], true, 0, f, s, sw) },
];
for (const c of CARTOUCHES) {
  for (const [aspect, label, sfx] of [[6, "titre", "title"], [10, "bandeau", "band"], [1.6, "texte", "text"]] as const) {
    add(`cartouche-${c.id}-${sfx}`, `${c.name} (${label})`, "cartouche", ["cartouche", label, c.id], [c.shape("main", "dark", 0.06 / Math.sqrt(aspect))], aspect);
  }
  add(`cartouche-${c.id}-double`, `${c.name} double bordure`, "cartouche", ["cartouche", "double"], [c.shape("main", "accent", 0.05), ...fit([c.shape("none", "dark", 0.03)], 0.02, 0.08, 0.96, 0.84)], 6);
}

/* ---------------------------------------------------------------- */
/* Motifs (tuiles)                                                    */
/* ---------------------------------------------------------------- */
function grid(n: number, cell: (x: number, y: number, s: number, i: number, j: number) => Prim[]): Prim[] {
  const out: Prim[] = [];
  const s = 1 / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(...cell(r3(i * s), r3(j * s), r3(s), i, j));
  return out;
}
for (const n of [4, 6, 8]) {
  add(`pattern-dots-${n}`, `Semis de points ${n}×${n}`, "pattern", ["points", "semis"], grid(n, (x, y, s) => [ell(r3(x + s * 0.3), r3(y + s * 0.3), r3(s * 0.4), r3(s * 0.4))]));
  add(`pattern-checker-${n}`, `Damier ${n}×${n}`, "pattern", ["damier", "carreaux"], grid(n, (x, y, s, i, j) => ((i + j) % 2 ? [rect(x, y, s, s)] : [])));
  add(`pattern-diamonds-${n}`, `Losanges ${n}×${n}`, "pattern", ["losanges", "arlequin"], grid(n, (x, y, s, i, j) => [poly(x, y, s, s, 4, (i + j) % 2 ? "main" : "accent")]));
  add(`pattern-stars-${n}`, `Ciel étoilé ${n}×${n}`, "pattern", ["étoiles", "nuit"], grid(n, (x, y, s, i, j) => [star(r3(x + s * (0.15 + ((i * 7 + j * 3) % 5) * 0.06)), r3(y + s * (0.15 + ((i * 3 + j * 5) % 5) * 0.06)), r3(s * 0.45), r3(s * 0.45), 4, 0.3, (i * j) % 3 ? "main" : "accent")]));
  add(`pattern-scales-${n}`, `Écailles ${n}×${n}`, "pattern", ["écailles", "dragon"], grid(n, (x, y, s, i, j) => [ell(r3(x + (j % 2 ? s / 2 : 0) - s * 0.05), y, r3(s * 1.1), r3(s * 1.1), (i + j) % 2 ? "main" : "accent", { stroke: "dark", sw: 0.04 })]));
  add(`pattern-hex-${n}`, `Nid d'abeille ${n}×${n}`, "pattern", ["hexagones", "ruche"], grid(n, (x, y, s, i, j) => [poly(r3(x + (j % 2 ? s / 2 : 0)), y, r3(s * 0.95), r3(s * 0.95), 6, "none", { stroke: "main", sw: 0.05 })]));
  add(`pattern-crosses-${n}`, `Croisillons ${n}×${n}`, "pattern", ["croix", "tissage"], grid(n, (x, y, s) => [rect(r3(x + s * 0.42), r3(y + s * 0.15), r3(s * 0.16), r3(s * 0.7)), rect(r3(x + s * 0.15), r3(y + s * 0.42), r3(s * 0.7), r3(s * 0.16))]));
}
for (const n of [5, 8, 12]) {
  add(`pattern-stripes-${n}`, `Rayures ${n}`, "pattern", ["rayures", "lignes"], Array.from({ length: n }, (_, i) => rect(r3(i / n), 0, r3(0.5 / n), 1)));
  add(`pattern-waves-${n}`, `Vagues en rangs ${n}`, "pattern", ["vagues", "eau"], Array.from({ length: n }, (_, i) => path(wavePts(4, 0.25 / n).map((v, k) => (k % 2 ? r3(v - 0.5 + (i + 0.5) / n) : v)), false, 0.5, "none", i % 2 ? "accent" : "main", 0.03)));
  add(`pattern-chevrons-${n}`, `Chevrons ${n}`, "pattern", ["chevrons", "zigzag"], Array.from({ length: n }, (_, i) => path(zigzag(4, 0.3 / n).map((v, k) => (k % 2 ? r3(v - 0.5 + (i + 0.5) / n) : v)), false, 0, "none", i % 2 ? "accent" : "main", 0.04)));
}

/* ---------------------------------------------------------------- */

export const SHAPES: readonly ShapeDef[] = defs;
const BY_ID = new Map(defs.map((d) => [d.id, d]));

export function getShape(id: string): ShapeDef | undefined {
  return BY_ID.get(id);
}

/** Recherche (nom, identifiant, mots-clés), insensible aux accents. */
export function searchShapes(query: string, category?: ShapeDef["category"] | ""): ShapeDef[] {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const words = norm(query).split(/\s+/).filter(Boolean);
  return defs.filter((d) => (!category || d.category === category) && words.every((w) => norm(`${d.id} ${d.name} ${d.tags.join(" ")}`).includes(w)));
}

/** Catalogue compact pour le modèle : une ligne par catégorie, identifiants seulement. */
export function shapeCatalogForPrompt(): string {
  const byCat = new Map<string, string[]>();
  for (const d of defs) byCat.set(d.category, [...(byCat.get(d.category) ?? []), d.id]);
  return [...byCat].map(([cat, ids]) => `${cat} : ${ids.join(", ")}`).join("\n");
}
