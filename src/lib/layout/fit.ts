/**
 * Vérification et correction de mise en page d'une face (fonctions pures ;
 * la mesure du texte est fournie par l'appelant : Konva dans le navigateur,
 * une approximation dans les tests).
 *
 * - Les textes sont réduits jusqu'à tenir dans leur zone (une ligne pour le
 *   titre, le type, les statistiques et le pied de carte).
 * - Capacités + texte d'ambiance partagent la zone de texte sans se chevaucher
 *   (l'ambiance est calée en bas, au-dessus de la zone de statistiques).
 * - Les ornements ajoutés sont ramenés dans les marges ; ceux qui masquent un
 *   texte sont retirés.
 */
import { walkLayers } from "../document/tree";
import type { GroupLayer, Layer, LayerRole, TextLayer } from "../document/types";

export type MeasureText = (l: TextLayer) => number;

export interface LayoutReport {
  layers: Layer[];
  /** Corrections appliquées, en français */
  fixes: string[];
  /** Problèmes qui n'ont pas pu être corrigés automatiquement */
  warnings: string[];
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const ROLE_LABEL: Partial<Record<LayerRole, string>> = {
  title: "le titre",
  type: "la ligne de type",
  text: "les capacités",
  flavor: "le texte d'ambiance",
  stats: "la force/endurance",
  loyalty: "la loyauté",
  signature: "la signature",
};
const SINGLE_LINE: LayerRole[] = ["title", "type", "stats", "loyalty", "signature"];
const ZONE_ROLES: LayerRole[] = ["title", "type", "text", "stats", "loyalty"];
/** Groupes d'ornements ajoutés par l'IA ou depuis le catalogue (les modèles intégrés ne sont pas déplacés). */
export const ADDED_ORNAMENT_GROUPS = ["Ornements IA", "Ornements du catalogue"];

const hasBox = (l: Layer): l is Layer & Box => l.type !== "group";
const intersect = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
const contains = (z: Box, x: number, y: number) => x >= z.x - 1 && x <= z.x + z.width + 1 && y >= z.y - 1 && y <= z.y + z.height + 1;
const singleLineHeight = (t: TextLayer) => t.fontSize * t.lineHeight + t.padding * 2;
const label = (t: TextLayer) => ROLE_LABEL[t.role] ?? `« ${t.name} »`;

function groupBox(g: GroupLayer): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  walkLayers(g.children, (c) => {
    if (!hasBox(c)) return;
    x0 = Math.min(x0, c.x);
    y0 = Math.min(y0, c.y);
    x1 = Math.max(x1, c.x + c.width);
    y1 = Math.max(y1, c.y + c.height);
  });
  return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

function translate(l: Layer, dx: number, dy: number) {
  if (l.type === "group") walkLayers(l.children, (c) => { if (hasBox(c)) { c.x += dx; c.y += dy; } });
  else {
    l.x += dx;
    l.y += dy;
  }
}

function scaleAbout(l: Layer, k: number, ox: number, oy: number) {
  const apply = (c: Layer) => {
    if (!hasBox(c)) return;
    c.x = ox + (c.x - ox) * k;
    c.y = oy + (c.y - oy) * k;
    c.width *= k;
    c.height *= k;
    if (c.type === "text") c.fontSize *= k;
  };
  if (l.type === "group") walkLayers(l.children, apply);
  else apply(l);
}

/**
 * Réduit la police d'un texte (et de ses voisins liés) jusqu'à ce que `fits` soit vrai.
 * Renvoie le facteur appliqué, ou null si même la taille minimale ne suffit pas.
 */
function shrinkUntil(texts: TextLayer[], fits: () => boolean, min = 0.45): number | null {
  const base = texts.map((t) => t.fontSize);
  for (let k = 1; k >= min - 1e-9; k -= 0.03) {
    texts.forEach((t, i) => (t.fontSize = Math.round(base[i]! * k * 10) / 10));
    if (fits()) return k;
  }
  return null;
}

export function fixFaceLayout(input: Layer[], W: number, H: number, measure: MeasureText, marginPx = W * 0.025): LayoutReport {
  const layers = structuredClone(input);
  const fixes: string[] = [];
  const warnings: string[] = [];

  const texts: TextLayer[] = [];
  const zones: (Layer & Box)[] = [];
  walkLayers(layers, (l) => {
    if (l.type === "text") texts.push(l);
    else if (hasBox(l) && ZONE_ROLES.includes(l.role)) zones.push(l);
  });
  const zoneFor = (t: TextLayer) => zones.find((z) => z.role === t.role && contains(z, t.x + Math.min(t.width, 4), t.y)) ?? null;
  /** Limite basse d'un texte : bas de sa zone moins la marge intérieure (symétrique de celle du haut). */
  const bottomOf = (t: TextLayer): number => {
    const z = zoneFor(t);
    if (!z) return H - marginPx;
    const inset = Math.max(2, Math.min(t.y - z.y, z.height * 0.25));
    return z.y + z.height - inset;
  };

  // 1. Textes d'une ligne
  for (const t of texts) {
    const isCollector = t.role === "" && /collection/i.test(t.name);
    if (!SINGLE_LINE.includes(t.role) && !isCollector) continue;
    if (!t.text.trim()) continue;
    // Une ligne peut descendre jusqu'au bord de sa zone (les modèles centrent le texte dans des bandeaux étroits).
    const z = zoneFor(t);
    const limit = Math.min(z ? z.y + z.height : H - marginPx * 0.3, H - marginPx * 0.3);
    const fits = () => measure(t) <= singleLineHeight(t) * 1.08 && t.y + singleLineHeight(t) <= limit + 1;
    if (fits()) continue;
    const before = t.fontSize;
    const k = shrinkUntil([t], fits, 0.4);
    if (k === null) {
      t.fontSize = before;
      warnings.push(`${cap(label(t))} est trop long pour sa zone, même en petite taille : raccourcissez-le.`);
    } else {
      fixes.push(`${cap(label(t))} réduit de ${Math.round((1 - k) * 100)} % pour tenir sur une ligne.`);
    }
    t.height = Math.max(measure(t), singleLineHeight(t));
  }

  // 2. Capacités + ambiance
  const rules = texts.find((t) => t.role === "text");
  const flavor = texts.find((t) => t.role === "flavor");
  if (rules) {
    let bottom = bottomOf(rules);
    const rz = zoneFor(rules);
    const statsZone = zones.find((z) => (z.role === "stats" || z.role === "loyalty") && rz && intersect(z, rz) > 0);
    if (statsZone) bottom = Math.min(bottom, statsZone.y - Math.max(2, marginPx * 0.3));
    const hasFlavor = !!flavor && flavor.text.trim().length > 0;
    const gap = () => (hasFlavor ? rules.fontSize * 0.6 : 0);
    const heightNeeded = () => measure(rules) + gap() + (hasFlavor ? measure(flavor!) : 0);
    const fits = () => rules.y + heightNeeded() <= bottom + 1;
    const overlapsNow = hasFlavor && rules.y + measure(rules) > flavor!.y - 1;
    if (!fits() || overlapsNow || (hasFlavor && flavor!.y + measure(flavor!) > bottom + 1)) {
      const k = fits() ? 1 : shrinkUntil(hasFlavor ? [rules, flavor!] : [rules], fits, 0.45);
      if (k === null) warnings.push("Les capacités et le texte d'ambiance sont trop longs pour la zone de texte, même en petite taille : raccourcissez-les.");
      else if (k < 1) fixes.push(`Capacités${hasFlavor ? " et texte d'ambiance" : ""} réduits de ${Math.round((1 - k) * 100)} % pour tenir dans la zone de texte.`);
      if (hasFlavor) {
        const hf = measure(flavor!);
        flavor!.y = Math.max(rules.y + measure(rules) + gap(), bottom - hf);
        flavor!.height = hf;
        if (k !== null) fixes.push("Texte d'ambiance placé sous les capacités, sans chevauchement.");
      }
    }
    rules.height = measure(rules);
  }

  // 3. Autres textes : jamais hors de la carte
  for (const t of texts) {
    if (t === rules || t === flavor || SINGLE_LINE.includes(t.role) || !t.text.trim()) continue;
    const fitsCard = () => t.x >= 0 && t.x + t.width <= W && t.y + measure(t) <= H - marginPx * 0.3;
    if (fitsCard()) continue;
    if (t.x + t.width > W - marginPx) t.width = Math.max(10, W - marginPx - Math.max(t.x, marginPx));
    if (t.x < marginPx) t.x = marginPx;
    const k = shrinkUntil([t], fitsCard, 0.4);
    if (k !== null) fixes.push(`${cap(label(t))} ramené dans la carte.`);
    else warnings.push(`${cap(label(t))} dépasse de la carte.`);
  }

  // 4. Ornements ajoutés : dans les marges, sans masquer de texte
  const protectedTexts = texts.filter((t) => t.text.trim() && (ROLE_LABEL[t.role] || /collection/i.test(t.name)));
  const protectedBoxes = protectedTexts.map((t) => ({ t, box: { x: t.x, y: t.y, width: t.width, height: Math.max(t.height, measure(t)) } as Box }));
  for (const g of layers) {
    if (g.type !== "group" || !ADDED_ORNAMENT_GROUPS.includes(g.name)) continue;
    g.children = g.children.filter((orn) => {
      if (orn.type === "text") return true; // textes décoratifs : traités en 3
      const b = orn.type === "group" ? groupBox(orn) : hasBox(orn) ? (orn as Box) : null;
      if (!b) return true;
      const safe = { x: marginPx, y: marginPx, width: W - marginPx * 2, height: H - marginPx * 2 };
      // Trop grand : réduction ; dehors : translation vers l'intérieur
      const k = Math.min(1, safe.width / b.width, safe.height / b.height);
      if (k < 1) {
        scaleAbout(orn, k, b.x, b.y);
        b.width *= k;
        b.height *= k;
        fixes.push(`Ornement « ${orn.name} » réduit pour tenir dans la carte.`);
      }
      const dx = b.x < safe.x ? safe.x - b.x : b.x + b.width > safe.x + safe.width ? safe.x + safe.width - b.x - b.width : 0;
      const dy = b.y < safe.y ? safe.y - b.y : b.y + b.height > safe.y + safe.height ? safe.y + safe.height - b.y - b.height : 0;
      if (dx || dy) {
        translate(orn, dx, dy);
        b.x += dx;
        b.y += dy;
        fixes.push(`Ornement « ${orn.name} » ramené dans les marges.`);
      }
      const hit = protectedBoxes.find((p) => intersect(p.box, b) > 0.02 * Math.min(b.width * b.height, p.box.width * p.box.height));
      if (hit) {
        fixes.push(`Ornement « ${orn.name} » retiré : il masquait ${label(hit.t)}.`);
        return false;
      }
      return true;
    });
  }
  return { layers, fixes: [...new Set(fixes)], warnings };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Mesure approximative (tests, serveur) : largeur moyenne d'un caractère ≈ 0,55 × la taille. */
export function approxMeasure(l: TextLayer): number {
  const charW = l.fontSize * 0.55 + l.letterSpacing;
  const perLine = Math.max(1, Math.floor((l.width - l.padding * 2) / charW));
  let lines = 0;
  for (const para of (l.text || " ").split("\n")) {
    let cur = 0;
    let n = 1;
    for (const w of para.split(/\s+/)) {
      const len = w.length;
      if (cur === 0) cur = len;
      else if (cur + 1 + len <= perLine) cur += 1 + len;
      else {
        n++;
        cur = len;
      }
      while (cur > perLine) {
        n++;
        cur -= perLine;
      }
    }
    lines += n;
  }
  return lines * l.fontSize * l.lineHeight + l.padding * 2;
}
