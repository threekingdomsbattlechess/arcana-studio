/**
 * Génère un modèle de carte entièrement en calques éditables, à partir
 * d'une famille de carte et d'un style. Chaque calque reçoit un rôle de zone.
 */
import { createEllipse, createGroup, createPath, createPolygon, createRect, createStar, createText, defaultStroke, solid } from "../document/factory";
import type { Layer, LayerRole, Paint } from "../document/types";
import { mmToDoc } from "../geometry/units";
import { getCardType, type CardTypeDef } from "./cardTypes";
import { getStyle, type StylePreset } from "./styles";

export interface BuiltTemplate {
  background: Paint;
  front: Layer[];
  back?: Layer[];
}

function withRole<T extends Layer>(l: T, role: LayerRole): T {
  l.role = role;
  return l;
}

interface Ctx {
  W: number;
  H: number;
  s: StylePreset;
  t: CardTypeDef;
  mm: (v: number) => number;
}

function zone(c: Ctx, name: string, role: LayerRole, x: number, y: number, w: number, h: number, fill?: Paint): Layer {
  const { s, mm } = c;
  const r = createRect({
    name,
    x,
    y,
    width: w,
    height: h,
    fill: fill ?? solid(s.zone),
    stroke: { ...defaultStroke(s.strokeMm > 0, s.zoneStroke, mm(s.strokeMm)), dash: s.dashed ? [mm(1.2), mm(0.6)] : [] },
    cornerRadius: mm(s.zoneRadiusMm),
  });
  r.opacity = s.zoneOpacity === 0 ? 1 : 1;
  if (s.zoneOpacity === 0) r.fill = { kind: "none" };
  return withRole(r, role);
}

function text(c: Ctx, name: string, role: LayerRole, value: string, x: number, y: number, w: number, size: number, opts: Partial<ReturnType<typeof createText>> = {}): Layer {
  const { s } = c;
  return withRole(
    createText({ name, text: value, x, y, width: w, fontSize: size, fontFamily: s.bodyFont, fill: solid(s.text), ...opts }),
    role,
  );
}

function manaCost(c: Ctx, right: number, cy: number, size: number): Layer {
  const { s } = c;
  const d = size;
  const coin = (i: number, label: string, color: string) => {
    const cx = right - d * (i + 1) - i * d * 0.15;
    const e = createEllipse({ name: `Symbole ${i + 1}`, x: cx, y: cy - d / 2, width: d, height: d, fill: solid(color), stroke: defaultStroke(true, s.zoneStroke, Math.max(1, d * 0.06)) });
    const t = createText({ name: `Valeur ${i + 1}`, text: label, x: cx, y: cy - d * 0.42, width: d, fontSize: d * 0.7, align: "center", bold: true, fontFamily: "Arial", fill: solid("#1A1A1A") });
    return [e, t];
  };
  const g = createGroup([...coin(1, "2", "#D9D4CC"), ...coin(0, "✦", s.accent)], "Coût de mana");
  return withRole(g, "mana");
}

function ornaments(c: Ctx): Layer | null {
  const { s, W, H, mm } = c;
  if (s.ornament === "none") return null;
  const m = mm(2.2);
  const sz = mm(3.2);
  const corners: [number, number][] = [[m, m], [W - m - sz, m], [m, H - m - sz], [W - m - sz, H - m - sz]];
  const color = solid(s.accent);
  const items: Layer[] = [];
  corners.forEach(([x, y], i) => {
    const box = { x, y, width: sz, height: sz, name: `Ornement ${i + 1}` };
    switch (s.ornament) {
      case "diamonds": items.push(createPolygon({ ...box, sides: 4, fill: color })); break;
      case "circles": items.push(createEllipse({ ...box, fill: color, stroke: defaultStroke(true, s.zoneStroke, mm(0.2)) })); break;
      case "stars": items.push(createStar({ ...box, points: 4, innerRatio: 0.35, fill: color })); break;
      case "petals": items.push(createStar({ ...box, points: 5, innerRatio: 0.6, fill: color })); break;
      case "gears": {
        items.push(createStar({ ...box, points: 10, innerRatio: 0.78, fill: color }));
        items.push(createEllipse({ x: x + sz * 0.33, y: y + sz * 0.33, width: sz * 0.34, height: sz * 0.34, name: `Axe ${i + 1}`, fill: solid(s.zoneStroke) }));
        break;
      }
      case "lines": items.push(createRect({ ...box, height: mm(0.6), y: y + sz / 2, fill: color })); break;
      case "brackets": items.push(createPath({ ...box, points: i % 2 === 0 ? [1, 0, 0, 0, 0, 1] : [0, 0, 1, 0, 1, 1], tension: 0, stroke: defaultStroke(true, s.accent, mm(0.4)) })); break;
      case "waves": items.push(createPath({ ...box, height: sz / 2, y: y + sz / 4, points: [0, 0.5, 0.25, 0, 0.5, 0.5, 0.75, 1, 1, 0.5], tension: 0.5, stroke: defaultStroke(true, s.accent, mm(0.35)) })); break;
      case "clouds": items.push(createEllipse({ ...box, height: sz * 0.6, y: y + sz * 0.2, fill: color, opacity: 0.85 } as never)); break;
    }
  });
  const g = createGroup(items.map((l) => withRole(l, "ornament")), "Ornements");
  return withRole(g, "ornament");
}

function buildFace(c: Ctx, variant: "front" | "back"): Layer[] {
  const { W, H, s, t, mm } = c;
  const layers: Layer[] = [];
  const border = s.borderless ? 0 : mm(3);
  const inner = s.borderless ? mm(3) : mm(4.6);
  const zw = W - inner * 2;
  const gap = mm(1.2);
  const titleH = H * 0.075;
  const typeH = H * 0.062;
  const footerH = mm(3.4);

  if (!s.borderless && s.outer.kind !== "none") {
    layers.push(withRole(createRect({ name: "Contour extérieur", x: 0, y: 0, width: W, height: H, fill: s.outer }), "outer"));
  }
  if (s.frame.kind !== "none" && !s.fullArt) {
    layers.push(withRole(createRect({ name: "Cadre intérieur", x: border, y: border, width: W - border * 2, height: H - border * 2, fill: s.frame, cornerRadius: mm(1.5) }), "inner"));
  }

  // Illustration
  const titleTop = inner;
  let artTop = titleTop + titleH + gap;
  let artH = H * 0.44;
  let artX = inner;
  let artW = zw;
  if (t.layout === "token") artH = H * 0.5;
  if (t.layout === "emblem") artH = H * 0.3;
  if (t.layout === "land") artH = H * 0.5;
  if (t.layout === "saga") {
    artX = inner + zw * 0.5 + gap / 2;
    artW = zw * 0.5 - gap / 2;
    artH = H - artTop - inner - typeH - gap - footerH - gap;
  }
  if (s.fullArt) {
    artTop = 0;
    artX = 0;
    artW = W;
    artH = H;
  } else if (s.borderless) {
    artX = 0;
    artW = W;
  }
  layers.push(withRole(createRect({ name: "Zone d'illustration", x: artX, y: artTop, width: artW, height: artH, fill: s.art, stroke: s.fullArt || s.borderless ? defaultStroke() : { ...defaultStroke(s.strokeMm > 0, s.zoneStroke, mm(s.strokeMm)), dash: s.dashed ? [mm(1.2), mm(0.6)] : [] } }), "art"));

  // Titre
  layers.push(zone(c, "Zone du titre", "title", inner, titleTop, zw, titleH));
  const titleText = variant === "back" ? "Face transformée" : t.layout === "emblem" ? "Emblème" : t.layout === "token" ? "Jeton Esprit" : "Nom de la carte";
  layers.push(text(c, "Titre", "title", titleText, inner + mm(1.5), titleTop + titleH * 0.2, zw - mm(3) - (t.manaCost && variant === "front" ? titleH * 1.6 : 0), titleH * 0.52, { fontFamily: s.titleFont, bold: s.titleBold, italic: s.titleItalic, align: t.layout === "token" || t.layout === "emblem" ? "center" : "left" }));
  if (t.manaCost && variant === "front") layers.push(manaCost(c, inner + zw - mm(1.2), titleTop + titleH / 2, titleH * 0.62));

  // Ligne de type
  const typeTop = t.layout === "saga" ? H - inner - footerH - gap - typeH : artTop + artH + gap;
  const typeTopFull = s.fullArt ? H * 0.56 : typeTop;
  layers.push(zone(c, "Zone du type", "type", inner, typeTopFull, zw, typeH));
  layers.push(text(c, "Ligne de type", "type", variant === "back" ? "Créature — Bête" : t.typeLine, inner + mm(1.5), typeTopFull + typeH * 0.22, zw - mm(8), typeH * 0.5));
  layers.push(withRole(createPolygon({ name: "Symbole de rareté", x: inner + zw - typeH * 0.75, y: typeTopFull + typeH * 0.2, width: typeH * 0.6, height: typeH * 0.6, sides: 6, fill: solid(s.accent), stroke: defaultStroke(true, s.zoneStroke, mm(0.15)) }), "rarity"));

  // Capacités
  let textTop = typeTopFull + typeH + gap;
  let textX = inner;
  let textW = zw;
  let textH = H - textTop - inner - footerH;
  if (t.layout === "saga") {
    textTop = artTop;
    textW = zw * 0.5 - gap / 2;
    textH = artH;
  }
  if (t.layout !== "land" || true) {
    layers.push(zone(c, "Zone des capacités", "text", textX, textTop, textW, textH));
    const body = variant === "back" ? "Piétinement\nCette face reste entièrement modifiable." : t.rules;
    layers.push(text(c, "Texte des capacités", "text", body, textX + mm(2), textTop + mm(2), textW - mm(4), H * 0.03, { lineHeight: 1.25 }));
    if (t.flavor && variant === "front") {
      layers.push(text(c, "Texte d'ambiance", "flavor", "« Une phrase d'ambiance originale. »", textX + mm(2), textTop + textH - mm(2) - H * 0.03 * 2.6, textW - mm(4), H * 0.026, { italic: true, lineHeight: 1.2 }));
    }
  }
  if (t.layout === "saga") {
    ["I", "II", "III"].forEach((n, i) => {
      layers.push(withRole(createPolygon({ name: `Chapitre ${n}`, x: textX - mm(1.4), y: textTop + mm(2) + i * H * 0.0375, width: mm(3), height: mm(3), sides: 6, fill: solid(s.zoneStroke) }), "ornament"));
    });
  }
  textX += 0;

  // Statistiques
  const statsW = mm(12), statsH = mm(5.2);
  const sx = inner + zw - statsW + mm(1), sy = H - inner - footerH - statsH * 0.55;
  if (t.stats === "pt") {
    layers.push(zone(c, "Zone de statistiques", "stats", sx, sy, statsW, statsH));
    layers.push(text(c, "Force / Endurance", "stats", variant === "back" ? "4/4" : "2/3", sx, sy + statsH * 0.14, statsW, statsH * 0.7, { align: "center", bold: true }));
  } else if (t.stats === "loyalty") {
    const lx = inner + zw - mm(8), ly = H - inner - footerH - mm(5);
    layers.push(withRole(createPolygon({ name: "Zone de loyauté", x: lx, y: ly, width: mm(9), height: mm(7), sides: 6, fill: solid(s.zone), stroke: defaultStroke(true, s.zoneStroke, mm(0.3)) }), "loyalty"));
    layers.push(text(c, "Loyauté", "loyalty", "4", lx, ly + mm(1.4), mm(9), mm(4), { align: "center", bold: true }));
  }

  // Pied de carte
  const footY = H - inner - footerH + mm(0.8);
  const footColor = s.fullArt || s.outer.kind === "solid" && ["#1", "#0", "#2", "#5", "#7"].some((p) => (s.outer as { color: string }).color.startsWith(p)) ? "#FFFFFFCC" : s.text;
  layers.push(text(c, "Numéro de collection", "", "001/250 · R", inner, footY + mm(0.4), zw * 0.4, mm(2.2), { fill: solid(footColor), fontFamily: "Arial" }));
  layers.push(text(c, "Signature de l'artiste", "signature", "Illustration : Votre nom", inner + zw * 0.35, footY + mm(0.4), zw * 0.65 - (t.stats !== "none" ? statsW : 0), mm(2.2), { fill: solid(footColor), fontFamily: "Arial", italic: true, align: "right" }));

  const orn = ornaments(c);
  if (orn) layers.push(orn);
  return layers;
}

export function buildTemplate(typeId: string, styleId: string, widthMm: number, heightMm: number): BuiltTemplate {
  const s = getStyle(styleId);
  const t = getCardType(typeId);
  // Les mesures en mm sont mises à l'échelle si la carte n'est pas au format standard
  const k = Math.min(widthMm / 63, heightMm / 88);
  const c: Ctx = { W: mmToDoc(widthMm), H: mmToDoc(heightMm), s, t, mm: (v) => mmToDoc(v * k) };
  return {
    background: s.borderless || s.fullArt ? s.art : s.outer.kind === "none" ? solid("#FFFFFF") : s.outer,
    front: buildFace(c, "front"),
    back: t.doubleFaced ? buildFace(c, "back") : undefined,
  };
}

/** Dos de carte générique original (pour un verso vierge stylé). */
export function buildCardBack(styleId: string, widthMm: number, heightMm: number): Layer[] {
  const s = getStyle(styleId);
  const W = mmToDoc(widthMm), H = mmToDoc(heightMm);
  const m = mmToDoc(3);
  return [
    withRole(createRect({ name: "Fond du dos", x: 0, y: 0, width: W, height: H, fill: s.outer.kind === "none" ? s.art : s.outer }), "background"),
    withRole(createRect({ name: "Cadre du dos", x: m, y: m, width: W - 2 * m, height: H - 2 * m, fill: s.art, cornerRadius: mmToDoc(2), stroke: defaultStroke(true, s.accent, mmToDoc(0.5)) }), "inner"),
    withRole(createStar({ name: "Emblème central", x: W * 0.3, y: H / 2 - W * 0.2, width: W * 0.4, height: W * 0.4, points: 8, innerRatio: 0.45, fill: solid(s.accent) }), "ornament"),
  ];
}
