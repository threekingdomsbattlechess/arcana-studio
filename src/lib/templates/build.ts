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
  if (t.layout === "split" && variant === "front") return buildSplitFace(c);
  if (t.layout === "flip" && variant === "front") return buildFlipFace(c);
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
  if (t.layout === "battle") artH = H * 0.38;
  if (t.layout === "class") {
    artX = inner;
    artW = zw * 0.5 - gap / 2;
    artH = H - artTop - inner - typeH - gap - footerH - gap;
  }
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
  // Marque de face (recto verso) : cercle / croissant ou triangle, à gauche du titre
  let markerW = 0;
  if (t.marker) {
    const ms = titleH * 0.62;
    const mx = inner + mm(1.2), my = titleTop + (titleH - ms) / 2;
    const parts: Layer[] = [];
    if (t.marker === "circle") {
      parts.push(createEllipse({ name: "Marque", x: mx, y: my, width: ms, height: ms, fill: solid(s.accent), stroke: defaultStroke(true, s.zoneStroke, mm(0.15)) }));
      if (variant === "back") parts.push(createEllipse({ name: "Ombre du croissant", x: mx + ms * 0.3, y: my - ms * 0.05, width: ms * 0.85, height: ms * 0.85, fill: solid(s.zone) }));
    } else {
      const tri = createPolygon({ name: "Marque", x: mx, y: my, width: ms, height: ms, sides: 3, fill: solid(s.accent), stroke: defaultStroke(true, s.zoneStroke, mm(0.15)) });
      if (variant === "back") tri.rotation = 180;
      parts.push(tri);
    }
    layers.push(withRole(createGroup(parts, variant === "back" ? "Marque du verso" : "Marque du recto"), "ornament"));
    markerW = ms + mm(1);
  }
  layers.push(text(c, "Titre", "title", titleText, inner + mm(1.5) + markerW, titleTop + titleH * 0.2, zw - mm(3) - markerW - (t.manaCost && variant === "front" ? titleH * 1.6 : 0), titleH * 0.52, { fontFamily: s.titleFont, bold: s.titleBold, italic: s.titleItalic, align: t.layout === "token" || t.layout === "emblem" ? "center" : "left" }));
  if (t.manaCost && variant === "front") layers.push(manaCost(c, inner + zw - mm(1.2), titleTop + titleH / 2, titleH * 0.62));

  // Ligne de type
  const typeTop = t.layout === "saga" || t.layout === "class" ? H - inner - footerH - gap - typeH : artTop + artH + gap;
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
  if (t.layout === "class") {
    textTop = artTop;
    textX = inner + zw * 0.5 + gap / 2;
    textW = zw * 0.5 - gap / 2;
    textH = artH;
  }
  // Aventure : la moitié gauche de l'encadré accueille l'aventure, les capacités passent à droite
  const advW = t.layout === "adventure" ? textW * 0.48 : 0;
  if (t.layout !== "land" || true) {
    layers.push(zone(c, "Zone des capacités", "text", textX, textTop, textW, textH));
    const body = variant === "back" ? "Piétinement\nCette face reste entièrement modifiable." : t.rules;
    const rulesTop = t.layout === "leveler" ? textTop + mm(2) : textTop + mm(2);
    layers.push(text(c, "Texte des capacités", "text", body, textX + mm(2) + advW, rulesTop, textW - mm(4) - advW, H * 0.03, { lineHeight: 1.25 }));
    if (variant === "front") layers.push(...layoutExtras(c, { x: textX, y: textTop, width: textW, height: textH }, footerH));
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
    layers.push(withRole(createPolygon({ name: t.layout === "battle" ? "Zone de défense" : "Zone de loyauté", x: lx, y: ly, width: mm(9), height: mm(7), sides: t.layout === "battle" ? 5 : 6, fill: solid(s.zone), stroke: defaultStroke(true, s.zoneStroke, mm(0.3)) }), "loyalty"));
    layers.push(text(c, t.layout === "battle" ? "Défense" : "Loyauté", "loyalty", t.layout === "battle" ? "5" : "4", lx, ly + mm(1.4), mm(9), mm(4), { align: "center", bold: true }));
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

/** Éléments propres à certaines mises en page, posés dans l'encadré des capacités. */
function layoutExtras(c: Ctx, box: { x: number; y: number; width: number; height: number }, footerH: number): Layer[] {
  const { t, s, mm, H } = c;
  const out: Layer[] = [];
  const band = (name: string, x: number, y: number, w: number, h: number, fill = s.accent) =>
    withRole(createRect({ name, x, y, width: w, height: h, fill: solid(fill), stroke: defaultStroke(s.strokeMm > 0, s.zoneStroke, mm(s.strokeMm)), cornerRadius: mm(s.zoneRadiusMm * 0.6) }), "");
  const small = (name: string, value: string, x: number, y: number, w: number, size: number, opts: Partial<ReturnType<typeof createText>> = {}) =>
    createText({ name, text: value, x, y, width: w, fontSize: size, fontFamily: s.bodyFont, fill: solid(s.text), ...opts });
  const fs = H * 0.024;
  if (t.layout === "adventure") {
    const w = box.width * 0.46, x = box.x + mm(1), y = box.y + mm(1), h = box.height - mm(2);
    const g: Layer[] = [
      band("Encadré de l'aventure", x, y, w, h, s.zone),
      band("Bandeau de l'aventure", x, y, w, fs * 1.6),
      small("Nom de l'aventure", "Nom de l'aventure", x + mm(1), y + fs * 0.3, w - mm(8), fs, { bold: true }),
      small("Coût de l'aventure", "1W", x + w - mm(7), y + fs * 0.3, mm(6), fs, { align: "right", bold: true }),
      small("Type de l'aventure", "Rituel — Aventure", x + mm(1), y + fs * 1.9, w - mm(2), fs * 0.9, { italic: true }),
      small("Texte de l'aventure", "Effet de l'aventure.\n(Puis exilez cette carte. Vous pourrez lancer la créature plus tard depuis l'exil.)", x + mm(1), y + fs * 3.2, w - mm(2), fs * 0.85, { lineHeight: 1.2 }),
    ];
    out.push(withRole(createGroup(g, "Aventure"), ""));
  }
  if (t.layout === "leveler" || t.layout === "class") {
    const rowH = box.height / 3;
    const labels = t.layout === "leveler" ? ["NIVEAU 1-3", "NIVEAU 4+"] : ["Niveau 2 — 2W", "Niveau 3 — 4W"];
    const bodies = t.layout === "leveler" ? ["Vol", "Vol, lien de vie"] : ["Quand cette classe passe au niveau 2, piochez une carte.", "Les créatures que vous contrôlez gagnent +1/+1."];
    labels.forEach((lab, i) => {
      const y = box.y + rowH * (i + 1);
      const g: Layer[] = [band(`Séparation niveau ${i + 2}`, box.x + mm(0.6), y - fs * 0.8, box.width - mm(1.2), fs * 1.6)];
      if (t.layout === "leveler") {
        g.push(small(`Palier ${i + 1}`, lab, box.x + mm(1.5), y - fs * 0.55, box.width * 0.4, fs, { bold: true }));
        g.push(small(`Capacité palier ${i + 1}`, bodies[i]!, box.x + mm(2), y + fs * 1.1, box.width * 0.62, fs));
        g.push(band(`Statistiques palier ${i + 1}`, box.x + box.width - mm(11), y + fs * 1.0, mm(10), fs * 1.6, s.zone));
        g.push(small(`Force / Endurance palier ${i + 1}`, i === 0 ? "2/3" : "4/4", box.x + box.width - mm(11), y + fs * 1.25, mm(10), fs, { align: "center", bold: true }));
      } else {
        g.push(small(`En-tête ${lab}`, lab, box.x + mm(1.5), y - fs * 0.55, box.width - mm(3), fs, { bold: true }));
        g.push(small(`Capacité ${lab}`, bodies[i]!, box.x + mm(2), y + fs * 1.1, box.width - mm(4), fs * 0.92, { lineHeight: 1.2 }));
      }
      out.push(withRole(createGroup(g, t.layout === "leveler" ? `Palier ${i + 1}` : `Niveau ${i + 2}`), ""));
    });
  }
  if (t.layout === "prototype") {
    const w = box.width * 0.42, h = fs * 2.2, x = box.x + mm(1.2), y = box.y + box.height - h - mm(1.2);
    out.push(withRole(createGroup([
      band("Encadré du prototype", x, y, w, h, s.zone),
      small("Prototype", "Prototype 1R", x + mm(1), y + fs * 0.6, w * 0.62, fs, { bold: true }),
      band("Statistiques du prototype", x + w - mm(9), y + h * 0.15, mm(8), h * 0.7),
      small("Force / Endurance du prototype", "2/2", x + w - mm(9), y + h * 0.15 + (h * 0.7 - fs) / 2, mm(8), fs, { align: "center", bold: true }),
    ], "Prototype"), ""));
  }
  if (t.id === "mdfc") {
    const h = fs * 1.5, y = box.y + box.height - h;
    out.push(withRole(createGroup([
      band("Bandeau de l'autre face", box.x, y, box.width * 0.62, h),
      small("Autre face", "▼ Terrain — Ajoute une ressource", box.x + mm(1.2), y + (h - fs * 0.85) / 2, box.width * 0.6 - mm(2), fs * 0.85, { bold: true }),
    ], "Indication de l'autre face"), ""));
  }
  void footerH;
  return out;
}

/** Carte scindée : deux demi-cartes complètes, l'une au-dessus de l'autre. */
function buildSplitFace(c: Ctx): Layer[] {
  const { W, H, s, mm } = c;
  const layers: Layer[] = [];
  const border = s.borderless ? 0 : mm(3);
  const inner = mm(4.2);
  if (!s.borderless && s.outer.kind !== "none") layers.push(withRole(createRect({ name: "Contour extérieur", x: 0, y: 0, width: W, height: H, fill: s.outer }), "outer"));
  if (s.frame.kind !== "none") layers.push(withRole(createRect({ name: "Cadre intérieur", x: border, y: border, width: W - border * 2, height: H - border * 2, fill: s.frame, cornerRadius: mm(1.5) }), "inner"));
  const zw = W - inner * 2;
  const halfH = (H - inner * 2 - mm(2)) / 2;
  [0, 1].forEach((i) => {
    const top = inner + i * (halfH + mm(2));
    const main = i === 0;
    const r = (role: LayerRole) => (main ? role : "");
    const titleH = halfH * 0.13, typeH = halfH * 0.11, gap = mm(0.8);
    const suffix = main ? "" : " (2e moitié)";
    layers.push(zone(c, `Zone du titre${suffix}`, r("title"), inner, top, zw, titleH));
    layers.push(text(c, `Titre${suffix}`, r("title"), main ? "Nom de la carte" : "Seconde moitié", inner + mm(1.5), top + titleH * 0.2, zw - mm(3) - titleH * 1.6, titleH * 0.55, { fontFamily: s.titleFont, bold: s.titleBold }));
    if (main) layers.push(manaCost(c, inner + zw - mm(1.2), top + titleH / 2, titleH * 0.62));
    else layers.push(text(c, "Coût de la seconde moitié", "", "2U", inner + zw - titleH * 1.8, top + titleH * 0.2, titleH * 1.6, titleH * 0.55, { align: "right", bold: true }));
    const artTop = top + titleH + gap, artH = halfH * 0.38;
    layers.push(withRole(createRect({ name: `Zone d'illustration${suffix}`, x: inner, y: artTop, width: zw, height: artH, fill: s.art }), r("art")));
    const typeTop = artTop + artH + gap;
    layers.push(zone(c, `Zone du type${suffix}`, r("type"), inner, typeTop, zw, typeH));
    layers.push(text(c, `Ligne de type${suffix}`, r("type"), main ? "Éphémère" : "Rituel", inner + mm(1.5), typeTop + typeH * 0.2, zw - mm(8), typeH * 0.55));
    if (main) layers.push(withRole(createPolygon({ name: "Symbole de rareté", x: inner + zw - typeH * 0.75, y: typeTop + typeH * 0.2, width: typeH * 0.6, height: typeH * 0.6, sides: 6, fill: solid(s.accent) }), "rarity"));
    const textTop = typeTop + typeH + gap, textH = top + halfH - textTop;
    layers.push(zone(c, `Zone des capacités${suffix}`, r("text"), inner, textTop, zw, textH));
    layers.push(text(c, `Texte des capacités${suffix}`, r("text"), main ? "Infligez 3 blessures à n'importe quelle cible." : "Piochez deux cartes.", inner + mm(2), textTop + mm(1.2), zw - mm(4), H * 0.026, { lineHeight: 1.2 }));
  });
  const footColor = s.text;
  layers.push(text(c, "Numéro de collection", "", "001/250 · R", inner, H - inner + mm(0.2), zw * 0.4, mm(2), { fill: solid(footColor), fontFamily: "Arial" }));
  layers.push(text(c, "Signature de l'artiste", "signature", "Illustration : Votre nom", inner + zw * 0.35, H - inner + mm(0.2), zw * 0.65, mm(2), { fill: solid(footColor), fontFamily: "Arial", italic: true, align: "right" }));
  return layers;
}

/** Carte retournée : la moitié haute se lit normalement, la moitié basse tête-bêche. */
function buildFlipFace(c: Ctx): Layer[] {
  const { W, H, s, mm } = c;
  const layers: Layer[] = [];
  const border = s.borderless ? 0 : mm(3);
  const inner = mm(4.4);
  if (!s.borderless && s.outer.kind !== "none") layers.push(withRole(createRect({ name: "Contour extérieur", x: 0, y: 0, width: W, height: H, fill: s.outer }), "outer"));
  if (s.frame.kind !== "none") layers.push(withRole(createRect({ name: "Cadre intérieur", x: border, y: border, width: W - border * 2, height: H - border * 2, fill: s.frame, cornerRadius: mm(1.5) }), "inner"));
  const zw = W - inner * 2;
  const titleH = H * 0.07, typeH = H * 0.055, textH = H * 0.13, gap = mm(1);
  // Haut
  let y = inner;
  layers.push(zone(c, "Zone du titre", "title", inner, y, zw, titleH));
  layers.push(text(c, "Titre", "title", "Nom de la carte", inner + mm(1.5), y + titleH * 0.2, zw - mm(3) - titleH * 1.6, titleH * 0.52, { fontFamily: s.titleFont, bold: s.titleBold }));
  layers.push(manaCost(c, inner + zw - mm(1.2), y + titleH / 2, titleH * 0.62));
  y += titleH + gap;
  layers.push(zone(c, "Zone des capacités", "text", inner, y, zw, textH));
  layers.push(text(c, "Texte des capacités", "text", "Quand vous avez lancé trois sorts ce tour-ci, retournez cette carte.", inner + mm(2), y + mm(1.2), zw - mm(16), H * 0.026, { lineHeight: 1.2 }));
  layers.push(zone(c, "Zone de statistiques", "stats", inner + zw - mm(12), y + textH - mm(6), mm(11), mm(5)));
  layers.push(text(c, "Force / Endurance", "stats", "1/2", inner + zw - mm(12), y + textH - mm(5.2), mm(11), mm(3.4), { align: "center", bold: true }));
  y += textH + gap;
  layers.push(zone(c, "Zone du type", "type", inner, y, zw, typeH));
  layers.push(text(c, "Ligne de type", "type", "Créature légendaire — Moine", inner + mm(1.5), y + typeH * 0.22, zw - mm(8), typeH * 0.5));
  layers.push(withRole(createPolygon({ name: "Symbole de rareté", x: inner + zw - typeH * 0.75, y: y + typeH * 0.2, width: typeH * 0.6, height: typeH * 0.6, sides: 6, fill: solid(s.accent) }), "rarity"));
  y += typeH + gap;
  // Illustration au centre
  const bottomBlock = titleH + textH + typeH + gap * 2;
  const artH = H - inner - bottomBlock - gap - y - mm(3);
  layers.push(withRole(createRect({ name: "Zone d'illustration", x: inner, y, width: zw, height: artH, fill: s.art }), "art"));
  // Bas, tête-bêche (rotation 180° autour du centre de chaque élément)
  const flip = <T extends Layer>(l: T): T => {
    l.rotation = 180;
    return l;
  };
  let b = H - inner - mm(3);
  const g: Layer[] = [];
  b -= titleH;
  g.push(flip(zone(c, "Zone du titre retourné", "", inner, b, zw, titleH)));
  g.push(flip(text(c, "Titre retourné", "", "Nom de la face retournée", inner + mm(1.5), b + titleH * 0.2, zw - mm(3), titleH * 0.52, { fontFamily: s.titleFont, bold: s.titleBold, autoHeight: false, height: titleH * 0.65 } as never)));
  b -= gap + textH;
  g.push(flip(zone(c, "Zone des capacités retournées", "", inner, b, zw, textH)));
  g.push(flip(text(c, "Capacités retournées", "", "Les sorts que vous lancez coûtent 1 de moins.", inner + mm(2), b + mm(1.2), zw - mm(4), H * 0.026, { autoHeight: false, height: textH - mm(2.4) } as never)));
  b -= gap + typeH;
  g.push(flip(zone(c, "Zone du type retourné", "", inner, b, zw, typeH)));
  g.push(flip(text(c, "Type retourné", "", "Créature légendaire — Esprit", inner + mm(1.5), b + typeH * 0.22, zw - mm(3), typeH * 0.5, { autoHeight: false, height: typeH * 0.6 } as never)));
  layers.push(withRole(createGroup(g, "Moitié retournée"), ""));
  layers.push(text(c, "Signature de l'artiste", "signature", "Illustration : Votre nom", inner, H - inner - mm(2.6), zw, mm(2), { fill: solid(s.text), fontFamily: "Arial", italic: true, align: "center" }));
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
