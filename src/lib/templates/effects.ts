/**
 * Effets de cadre (originaux) appliqués après la construction d'un modèle :
 * légendaire, ciel étoilé, miracle, translucide, neige, art étendu, art haut,
 * art pleine carte, sans texte. Fonctions pures.
 */
import { createGroup, createPath, createRect, createStar, defaultStroke, solid } from "../document/factory";
import type { Layer, Paint, RectLayer } from "../document/types";
import type { StylePreset } from "./styles";

export const FRAME_EFFECTS = {
  legendary: "Légendaire (couronne)",
  nyx: "Ciel étoilé (enchantement)",
  miracle: "Miracle (titre lumineux)",
  devoid: "Translucide (cadre transparent)",
  snow: "Neige",
  extended: "Art étendu (bord à bord)",
  tall: "Art haut (promo)",
  fullart: "Art pleine carte",
  textless: "Sans texte",
} as const;
export type FrameEffect = keyof typeof FRAME_EFFECTS;

type Box = { x: number; y: number; width: number; height: number };
const isRect = (l: Layer): l is RectLayer => l.type === "rect";

/** Petit générateur pseudo-aléatoire déterministe (les aperçus ne « bougent » pas). */
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10000) / 10000;
  };
}

function scatter(name: string, area: Box, count: number, size: number, fill: Paint, seed: number, points: number, opacity: number): Layer {
  const r = rng(seed);
  const items: Layer[] = [];
  for (let i = 0; i < count; i++) {
    const k = 0.4 + r() * 0.9;
    const st = createStar({ name: `${name} ${i + 1}`, x: area.x + r() * (area.width - size), y: area.y + r() * (area.height - size), width: size * k, height: size * k, points, innerRatio: points === 4 ? 0.35 : 0.85, fill });
    st.opacity = opacity * (0.5 + r() * 0.5);
    items.push(st);
  }
  const g = createGroup(items, name);
  g.role = "ornament";
  return g;
}

export function applyFrameEffects(input: Layer[], effects: readonly FrameEffect[], W: number, H: number, s: StylePreset): Layer[] {
  if (!effects.length) return input;
  let layers = [...input];
  const has = (e: FrameEffect) => effects.includes(e);
  const find = (role: string, name?: RegExp) => layers.find((l) => l.role === role && isRect(l) && (!name || name.test(l.name))) as RectLayer | undefined;
  const art = find("art");
  const inner = find("inner");
  const titleZ = find("title");
  const typeZ = find("type");
  const textZ = find("text");
  const after = (anchor: Layer | undefined, l: Layer) => {
    const i = anchor ? layers.indexOf(anchor) : -1;
    layers.splice(i + 1, 0, l);
  };

  if (has("nyx") && inner) after(inner, scatter("Ciel étoilé", inner, 70, W * 0.022, solid("#FFFFFF"), 7, 4, 0.85));
  if (has("snow") && inner) {
    const veil = createRect({ x: inner.x, y: inner.y, width: inner.width, height: inner.height, name: "Voile de neige", fill: { kind: "linear", angle: 90, stops: [{ offset: 0, color: "#FFFFFFAA" }, { offset: 1, color: "#DCEBF7AA" }] }, cornerRadius: inner.cornerRadius });
    veil.role = "ornament";
    after(inner, veil);
    after(veil, scatter("Flocons", inner, 90, W * 0.012, solid("#FFFFFF"), 13, 6, 0.9));
  }
  if (has("devoid") && art && inner) {
    art.x = inner.x;
    art.y = inner.y;
    art.width = inner.width;
    art.height = inner.height;
    art.cornerRadius = inner.cornerRadius;
    // L'illustration passe sous le cadre, rendu translucide
    layers = layers.filter((l) => l !== art);
    layers.splice(layers.indexOf(inner), 0, art);
    inner.opacity = 0.3;
  }
  if (has("fullart") && art) {
    art.x = 0;
    art.y = 0;
    art.width = W;
    art.height = H;
    art.cornerRadius = 0;
    art.stroke = defaultStroke();
    for (const z of [titleZ, typeZ, textZ]) if (z) z.opacity = 0.86;
  } else {
    if (has("extended") && art) {
      art.x = 0;
      art.width = W;
      art.stroke = defaultStroke();
      art.cornerRadius = 0;
    }
    if (has("tall") && art && titleZ && typeZ) {
      const bottom = typeZ.y - H * 0.008;
      art.y = titleZ.y;
      art.height = bottom - art.y;
      titleZ.opacity = 0.88;
    }
  }
  // Sans texte : seulement pour les mises en page où l'encadré est sous la ligne de type
  if (has("textless") && textZ && typeZ && textZ.y > typeZ.y && (!art || art.y < typeZ.y)) {
    // Plus d'encadré des capacités : la ligne de type descend, l'illustration s'agrandit
    const drop = textZ.y + textZ.height - (typeZ.y + typeZ.height);
    const inTextBox = (l: Layer) => l.type !== "group" ? l.y >= textZ.y - 1 && l.y < textZ.y + textZ.height - 1 : false;
    const removable = new Set(["text", "flavor"]);
    layers = layers.filter((l) => {
      if (l === textZ) return false;
      if (removable.has(l.role)) return false;
      if (l.type === "group" && ["Aventure", "Prototype", "Indication de l'autre face"].includes(l.name)) return false;
      if (l.type === "group" && /^(Palier|Niveau) /.test(l.name)) return false;
      if (l.role === "ornament" && /^Chapitre/.test(l.name)) return false;
      return !(l.role === "" && l.type !== "group" && l.type !== "text" && inTextBox(l));
    });
    const ty0 = typeZ.y, ty1 = typeZ.y + typeZ.height;
    for (const l of layers) {
      if (l.type === "group") continue;
      if (l.y >= ty0 - 1 && l.y < ty1 && (l.role === "type" || l.role === "rarity")) l.y += drop;
    }
    if (art && !has("fullart")) art.height = typeZ.y - H * 0.008 - art.y;
  }
  if (has("miracle") && titleZ) {
    titleZ.fill = { kind: "linear", angle: 0, stops: [{ offset: 0, color: s.accent }, { offset: 0.35, color: s.zone }, { offset: 1, color: s.zone }] };
    titleZ.shadow = { enabled: true, color: s.accent, blur: W * 0.02, offsetX: 0, offsetY: 0, opacity: 0.9 };
  }
  if (has("legendary") && titleZ) {
    const h = titleZ.height * 0.95;
    const crown = createPath({
      name: "Couronne légendaire",
      x: titleZ.x + titleZ.width * 0.04,
      y: titleZ.y - h * 0.62,
      width: titleZ.width * 0.92,
      height: h,
      points: [0, 1, 0.04, 0.5, 0.2, 0.62, 0.35, 0.3, 0.5, 0, 0.65, 0.3, 0.8, 0.62, 0.96, 0.5, 1, 1],
      tension: 0,
      fill: { kind: "linear", angle: 90, stops: [{ offset: 0, color: s.accent }, { offset: 0.5, color: "#FFFFFF" }, { offset: 1, color: s.accent }] },
      stroke: defaultStroke(true, s.zoneStroke, Math.max(1, W * 0.003)),
    });
    crown.closed = true;
    crown.role = "ornament";
    // Derrière la zone du titre : seule la partie haute dépasse
    layers.splice(layers.indexOf(titleZ), 0, crown);
  }
  return layers;
}
