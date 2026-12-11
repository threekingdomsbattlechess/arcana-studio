/**
 * Construction de calques éditables à partir des réponses de l'IA
 * (fonctions pures, testées unitairement).
 */
import { createCard, createEllipse, createFace, createGroup, createRect, createText, defaultStroke, solid } from "../document/factory";
import { flattenLayers, walkLayers } from "../document/tree";
import type { Card, CardFace, GroupLayer, Layer, LayerRole, Paint, TextLayer } from "../document/types";
import { mmToDoc } from "../geometry/units";
import { buildTemplate } from "../templates/build";
import type { Operation } from "../operations/types";
import { completeLayer } from "./convert";
import { getShape } from "../shapes/catalog";
import { instantiateShape } from "../shapes/instantiate";
import type { AnalysisResult, CreatePlan, TextPlan } from "./protocol";

const HEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const paintOrNone = (c: string): Paint => (HEX.test(c) ? solid(c) : { kind: "none" });

/** Calques texte d'une face indexés par rôle (le premier trouvé). */
export function textLayersByRole(layers: Layer[]): Partial<Record<LayerRole, TextLayer>> {
  const out: Partial<Record<LayerRole, TextLayer>> = {};
  walkLayers(layers, (l) => {
    if (l.type === "text" && l.role && !out[l.role]) out[l.role] = l;
  });
  return out;
}

/** Découpe un coût (« 3✦✦ », « 2🔥 ») en jetons : nombres groupés, symboles un par un. */
export function manaTokens(cost: string): string[] {
  return [...cost.replace(/\s+/g, "").matchAll(/\d+|\p{Extended_Pictographic}️?|./gu)].map((m) => m[0]).filter(Boolean);
}

function applyMana(group: GroupLayer, cost: string): GroupLayer | null {
  const tokens = manaTokens(cost);
  if (tokens.length === 0) return null;
  // Le modèle range les pastilles par paires (Symbole n, Valeur n), de droite à gauche.
  const pairs: { coin: Layer; value: TextLayer }[] = [];
  for (let i = 1; ; i++) {
    const coin = group.children.find((c) => c.name === `Symbole ${i}`);
    const value = group.children.find((c): c is TextLayer => c.type === "text" && c.name === `Valeur ${i}`);
    if (!coin || !value) break;
    pairs.push({ coin, value });
  }
  if (pairs.length === 0) return group;
  const rightToLeft = [...tokens].reverse();
  const keep = new Set<string>();
  pairs.forEach((p, i) => {
    if (i < rightToLeft.length) {
      const extra = i === pairs.length - 1 ? rightToLeft.slice(i).reverse().join("") : rightToLeft[i]!;
      p.value.text = extra;
      keep.add(p.coin.id);
      keep.add(p.value.id);
    }
  });
  group.children = group.children.filter((c) => keep.has(c.id) || !/^(Symbole|Valeur) \d+$/.test(c.name));
  return group;
}

export interface BuiltCard {
  card: Card;
  title: string;
  /** Identifiants de formes cités par l'IA mais absents du catalogue */
  unknownShapes?: string[];
}

/** Carte complète à partir d'un plan : modèle à calques + textes + couleurs + ornements. */
export function buildCardFromPlan(plan: CreatePlan, widthMm: number, heightMm: number): BuiltCard {
  const built = buildTemplate(plan.typeId, plan.styleId, widthMm, heightMm);
  const card = createCard({ widthMm, heightMm, background: built.background, name: plan.title || "Carte IA" });
  const front = built.front;
  const texts = textLayersByRole(front);
  const set = (role: LayerRole, value: string) => {
    const t = texts[role];
    if (t && value.trim()) t.text = value;
  };
  set("title", plan.title);
  set("type", plan.typeLine);
  set("text", plan.rules);
  set("flavor", plan.flavor);
  set("stats", plan.stats);
  set("loyalty", plan.stats);
  if (texts.flavor && !plan.flavor.trim()) texts.flavor.text = "";

  // Coût de mana : vide = on retire le groupe ; sinon on remplit les pastilles existantes.
  const manaIdx = front.findIndex((l) => l.type === "group" && l.role === "mana");
  if (manaIdx >= 0) {
    const g = applyMana(front[manaIdx] as GroupLayer, plan.manaCost);
    if (!g) front.splice(manaIdx, 1);
  }

  for (const { role, color } of plan.colorOverrides) {
    if (role === "background") {
      card.faces[0]!.background = solid(color);
      continue;
    }
    walkLayers(front, (l) => {
      if (l.role !== role || l.type === "text" || l.type === "image" || l.type === "group") return;
      (l as { fill: Paint }).fill = solid(color);
    });
    // Rôle porté par un groupe (ornements) : on recolore ses formes.
    for (const g of flattenLayers(front)) {
      if (g.type === "group" && g.role === role) {
        walkLayers(g.children, (c) => {
          if (c.type !== "text" && c.type !== "image" && c.type !== "group") (c as { fill: Paint }).fill = solid(color);
        });
      }
    }
  }

  const extras: Layer[] = [];
  for (const json of plan.extraLayersJson) {
    try {
      extras.push(completeLayer(JSON.parse(json)));
    } catch {
      // Un ornement invalide est ignoré ; le reste de la carte reste utilisable.
    }
  }
  if (extras.length) {
    const g = createGroup(extras, "Ornements IA");
    g.role = "ornament";
    front.push(g);
  }
  // Formes de la bibliothèque citées par identifiant (identifiant inconnu : ignoré et signalé).
  const W = mmToDoc(widthMm);
  const H = mmToDoc(heightMm);
  const shapes: Layer[] = [];
  const unknownShapes: string[] = [];
  for (const o of plan.ornaments) {
    const def = getShape(o.shapeId);
    if (!def) {
      unknownShapes.push(o.shapeId);
      continue;
    }
    const w = Math.max(0.01, Math.min(1, o.width)) * W;
    const h = Math.max(0.01, Math.min(1, o.height)) * H;
    const colors = { ...(HEX.test(o.color) ? { main: o.color } : {}), ...(HEX.test(o.accent) ? { accent: o.accent } : {}) };
    shapes.push(instantiateShape(def, { x: o.x * W, y: o.y * H, width: w, height: h, rotation: o.rotation || 0, flipX: o.mirror === "x" || o.mirror === "xy", flipY: o.mirror === "y" || o.mirror === "xy" }, colors));
  }
  if (shapes.length) {
    const g = createGroup(shapes, "Ornements du catalogue");
    g.role = "ornament";
    front.push(g);
  }
  card.faces[0]!.layers = front;
  if (built.back) card.faces.push({ ...createFace("Verso", built.background), layers: built.back });
  if (plan.illustrationPrompt.trim()) card.metadata = { ...card.metadata, illustrationPrompt: plan.illustrationPrompt.slice(0, 2000) };
  if (plan.backgroundPrompt.trim()) card.metadata = { ...card.metadata, backgroundPrompt: plan.backgroundPrompt.slice(0, 2000) };
  return { card, title: plan.title || "Carte IA", unknownShapes };
}

/** Opérations qui écrivent un contenu textuel dans les calques texte correspondants. */
export function textPlanOperations(face: CardFace, plan: TextPlan, fields: (keyof TextPlan)[]): { ops: Operation[]; missing: string[] } {
  const map: Partial<Record<keyof TextPlan, { role: LayerRole; label: string }>> = {
    name: { role: "title", label: "titre" },
    typeLine: { role: "type", label: "ligne de type" },
    rules: { role: "text", label: "capacités" },
    flavor: { role: "flavor", label: "texte d'ambiance" },
    stats: { role: "stats", label: "force/endurance" },
    loyalty: { role: "loyalty", label: "loyauté" },
  };
  const texts = textLayersByRole(face.layers);
  const ops: Operation[] = [];
  const missing: string[] = [];
  for (const f of fields) {
    const m = map[f];
    const value = plan[f];
    if (!m || typeof value !== "string") continue;
    const t = texts[m.role];
    if (!t) {
      missing.push(m.label);
      continue;
    }
    ops.push({ type: "update_layer", targetId: t.id, patch: { text: value } });
  }
  return { ops, missing };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/** Recrée la mise en page analysée sous forme de calques éditables. */
export function analysisToLayers(a: AnalysisResult, widthMm: number, heightMm: number): Layer[] {
  const W = mmToDoc(widthMm);
  const H = mmToDoc(heightMm);
  const layers: Layer[] = [];
  for (const e of a.elements) {
    const x = clamp01(e.x) * W;
    const y = clamp01(e.y) * H;
    const width = Math.max(4, clamp01(e.width) * W);
    const height = Math.max(4, clamp01(e.height) * H);
    const strokeW = Math.max(0, Math.min(0.1, e.strokeWidth)) * W;
    const stroke = defaultStroke(HEX.test(e.stroke) && strokeW > 0, HEX.test(e.stroke) ? e.stroke : "#000000", Math.max(1, strokeW));
    const name = e.name.trim() || "Zone";
    let layer: Layer;
    if (e.shape === "text") {
      layer = createText({
        name,
        text: e.text || name,
        x,
        y,
        width,
        height,
        fontSize: Math.max(8, Math.min(0.2, e.fontSize || 0.03) * H),
        align: e.align,
        fill: HEX.test(e.fill) ? solid(e.fill) : solid("#111111"),
        autoHeight: false,
      });
    } else if (e.shape === "ellipse") {
      layer = createEllipse({ name, x, y, width, height, fill: paintOrNone(e.fill), stroke });
    } else {
      layer = createRect({ name, x, y, width, height, fill: paintOrNone(e.fill), stroke, cornerRadius: Math.max(0, Math.min(0.2, e.cornerRadius)) * W });
    }
    layer.role = e.role as LayerRole;
    layers.push(layer);
  }
  return layers;
}

/** Ajuste une image (largeur × hauteur source) pour couvrir une boîte : recadrage centré. */
export function coverCrop(srcW: number, srcH: number, boxW: number, boxH: number) {
  const src = srcW / srcH;
  const box = boxW / boxH;
  if (src > box) {
    const w = box / src;
    return { x: (1 - w) / 2, y: 0, width: w, height: 1 };
  }
  const h = src / box;
  return { x: 0, y: (1 - h) / 2, width: 1, height: h };
}

/** Zone d'illustration (role "art", forme non texte) de premier niveau. */
export function findArtZone(layers: Layer[]): Exclude<Layer, GroupLayer> | null {
  for (const l of layers) {
    if (l.role === "art" && l.type !== "group" && l.type !== "text" && l.type !== "image") return l;
  }
  return null;
}
