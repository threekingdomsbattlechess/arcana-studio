import { mmToDoc } from "../geometry/units";
import { newId } from "./ids";
import {
  FORMAT_VERSION,
  type Card,
  type CardFace,
  type EllipseLayer,
  type GroupLayer,
  type ImageLayer,
  type Layer,
  type Paint,
  type PathLayer,
  type PolygonLayer,
  type Project,
  type RectLayer,
  type Shadow,
  type StarLayer,
  type Stroke,
  type TextLayer,
} from "./types";

export const DEFAULT_CARD_WIDTH_MM = 63;
export const DEFAULT_CARD_HEIGHT_MM = 88;

export const defaultShadow = (): Shadow => ({
  enabled: false,
  color: "#000000",
  blur: 10,
  offsetX: 4,
  offsetY: 4,
  opacity: 0.5,
});

export const defaultStroke = (enabled = false, color = "#000000", width = 4): Stroke => ({
  enabled,
  color,
  width,
  dash: [],
});

export const solid = (color: string): Paint => ({ kind: "solid", color });

function base(name: string, x: number, y: number) {
  return {
    id: newId(),
    name,
    role: "" as const,
    x,
    y,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    blendMode: "source-over" as const,
    shadow: defaultShadow(),
  };
}

function box(name: string, x: number, y: number, width: number, height: number) {
  return { ...base(name, x, y), width, height, flipX: false, flipY: false };
}

export interface BoxInit {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
}

export function createRect(init: BoxInit & Partial<RectLayer> = {}): RectLayer {
  return {
    ...box(init.name ?? "Rectangle", init.x ?? 100, init.y ?? 100, init.width ?? 300, init.height ?? 200),
    type: "rect",
    fill: solid("#7C5CFF"),
    stroke: defaultStroke(),
    cornerRadius: 0,
    ...stripBox(init),
  };
}

export function createEllipse(init: BoxInit & Partial<EllipseLayer> = {}): EllipseLayer {
  return {
    ...box(init.name ?? "Ellipse", init.x ?? 100, init.y ?? 100, init.width ?? 250, init.height ?? 250),
    type: "ellipse",
    fill: solid("#2EC4B6"),
    stroke: defaultStroke(),
    ...stripBox(init),
  };
}

export function createPolygon(init: BoxInit & Partial<PolygonLayer> = {}): PolygonLayer {
  return {
    ...box(init.name ?? "Polygone", init.x ?? 100, init.y ?? 100, init.width ?? 250, init.height ?? 250),
    type: "polygon",
    fill: solid("#F4A261"),
    stroke: defaultStroke(),
    sides: 6,
    ...stripBox(init),
  };
}

export function createStar(init: BoxInit & Partial<StarLayer> = {}): StarLayer {
  return {
    ...box(init.name ?? "Étoile", init.x ?? 100, init.y ?? 100, init.width ?? 250, init.height ?? 250),
    type: "star",
    fill: solid("#E9C46A"),
    stroke: defaultStroke(),
    points: 5,
    innerRatio: 0.45,
    ...stripBox(init),
  };
}

export function createPath(init: BoxInit & Partial<PathLayer> & { points: number[] }): PathLayer {
  return {
    ...box(init.name ?? "Tracé", init.x ?? 0, init.y ?? 0, init.width ?? 100, init.height ?? 100),
    type: "path",
    fill: { kind: "none" },
    stroke: defaultStroke(true, "#1A1A1A", 6),
    closed: false,
    tension: 0.4,
    ...stripBox(init),
  };
}

export function createText(init: BoxInit & Partial<TextLayer> = {}): TextLayer {
  return {
    ...box(init.name ?? "Texte", init.x ?? 100, init.y ?? 100, init.width ?? 500, init.height ?? 80),
    type: "text",
    text: "Nouveau texte",
    fontFamily: "Georgia",
    fontSize: 56,
    bold: false,
    italic: false,
    underline: false,
    align: "left",
    verticalAlign: "top",
    lineHeight: 1.2,
    letterSpacing: 0,
    padding: 0,
    fill: solid("#111111"),
    stroke: defaultStroke(false, "#FFFFFF", 2),
    autoHeight: true,
    ...stripBox(init),
  };
}

export function createImage(init: BoxInit & Partial<ImageLayer> & { assetId: string }): ImageLayer {
  return {
    ...box(init.name ?? "Image", init.x ?? 0, init.y ?? 0, init.width ?? 300, init.height ?? 300),
    type: "image",
    crop: { x: 0, y: 0, width: 1, height: 1 },
    versions: [],
    cornerRadius: 0,
    stroke: defaultStroke(),
    ...stripBox(init),
  };
}

export function createGroup(children: Layer[], name = "Groupe"): GroupLayer {
  return { ...base(name, 0, 0), type: "group", scaleX: 1, scaleY: 1, expanded: true, isolate: false, children };
}

/** Retire les clés BoxInit déjà consommées pour ne garder que les surcharges explicites. */
function stripBox<T extends BoxInit>(init: T): Omit<T, never> {
  const rest = { ...init } as Record<string, unknown>;
  for (const k of ["x", "y", "width", "height", "name"]) {
    if (rest[k] === undefined) delete rest[k];
  }
  return rest as T;
}

export function createFace(label = "Recto", background: Paint = solid("#FFFFFF")): CardFace {
  return { id: newId("f"), label, background, layers: [], guides: [] };
}

export interface NewCardOptions {
  name?: string;
  widthMm?: number;
  heightMm?: number;
  cornerRadiusMm?: number;
  background?: Paint;
}

export function createCard(opts: NewCardOptions = {}): Card {
  return {
    id: newId("c"),
    name: opts.name ?? "Carte 1",
    widthMm: opts.widthMm ?? DEFAULT_CARD_WIDTH_MM,
    heightMm: opts.heightMm ?? DEFAULT_CARD_HEIGHT_MM,
    cornerRadiusMm: opts.cornerRadiusMm ?? 3,
    bleedMm: 3,
    safeMarginMm: 3,
    faces: [createFace("Recto", opts.background ?? solid("#FFFFFF"))],
    metadata: {},
  };
}

export function createProject(title = "Projet sans titre", card?: Card, kind: Project["kind"] = "card"): Project {
  const now = new Date().toISOString();
  return {
    formatVersion: FORMAT_VERSION,
    kind,
    id: newId("p"),
    title,
    createdAt: now,
    updatedAt: now,
    cards: [card ?? createCard()],
    assets: {},
    collection: { name: "", code: "", description: "" },
  };
}

/**
 * Point de départ original : un cadre simple entièrement construit en calques
 * éditables (aucune image, aucun élément sous droits).
 */
export function createStarterLayers(widthMm: number, heightMm: number): Layer[] {
  const W = mmToDoc(widthMm);
  const H = mmToDoc(heightMm);
  const m = mmToDoc(3);
  const inner = mmToDoc(5);
  const titleH = H * 0.075;
  const artTop = inner + titleH + mmToDoc(1.5);
  const artH = H * 0.43;
  const typeTop = artTop + artH + mmToDoc(1.5);
  const typeH = H * 0.065;
  const textTop = typeTop + typeH + mmToDoc(1.5);
  const textH = H - textTop - inner - mmToDoc(2);
  const zw = W - inner * 2;

  const outer = createRect({
    name: "Contour extérieur",
    x: 0,
    y: 0,
    width: W,
    height: H,
    fill: solid("#1B1B22"),
    cornerRadius: mmToDoc(3),
  });
  const frame = createRect({
    name: "Cadre intérieur",
    x: m,
    y: m,
    width: W - m * 2,
    height: H - m * 2,
    fill: { kind: "linear", angle: 90, stops: [{ offset: 0, color: "#C9B8E8" }, { offset: 1, color: "#8E7CC3" }] },
    cornerRadius: mmToDoc(1.5),
  });
  const titleZone = createRect({
    name: "Zone du titre",
    x: inner,
    y: inner,
    width: zw,
    height: titleH,
    fill: solid("#F3EEFA"),
    stroke: defaultStroke(true, "#2B2140", 3),
    cornerRadius: mmToDoc(1),
  });
  const title = createText({
    name: "Titre",
    x: inner + mmToDoc(1.5),
    y: inner + titleH * 0.18,
    width: zw - mmToDoc(3),
    text: "Nom de la carte",
    fontSize: titleH * 0.55,
    bold: true,
  });
  const art = createRect({
    name: "Zone d'illustration",
    x: inner,
    y: artTop,
    width: zw,
    height: artH,
    fill: { kind: "linear", angle: 135, stops: [{ offset: 0, color: "#3A2F5B" }, { offset: 1, color: "#6D5BA8" }] },
    stroke: defaultStroke(true, "#2B2140", 3),
  });
  const typeZone = createRect({
    name: "Zone du type",
    x: inner,
    y: typeTop,
    width: zw,
    height: typeH,
    fill: solid("#F3EEFA"),
    stroke: defaultStroke(true, "#2B2140", 3),
    cornerRadius: mmToDoc(1),
  });
  const typeText = createText({
    name: "Ligne de type",
    x: inner + mmToDoc(1.5),
    y: typeTop + typeH * 0.2,
    width: zw - mmToDoc(3),
    text: "Créature — Esprit",
    fontSize: typeH * 0.5,
  });
  const textZone = createRect({
    name: "Zone des capacités",
    x: inner,
    y: textTop,
    width: zw,
    height: textH,
    fill: solid("#FBF8FF"),
    stroke: defaultStroke(true, "#2B2140", 3),
  });
  const abilities = createText({
    name: "Texte des capacités",
    x: inner + mmToDoc(2),
    y: textTop + mmToDoc(2),
    width: zw - mmToDoc(4),
    text: "Vol\nQuand cette créature arrive, piochez une carte.",
    fontSize: H * 0.028,
  });
  return [outer, frame, titleZone, title, art, typeZone, typeText, textZone, abilities];
}
