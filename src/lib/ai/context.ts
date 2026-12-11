/**
 * Résumé compact d'une face de carte transmis au modèle : il « voit » la
 * structure réelle (identifiants, rôles, positions, couleurs, textes) et peut
 * donc cibler précisément les calques concernés.
 */
import type { Card, CardFace, Layer, Paint } from "../document/types";
import { mmToDoc } from "../geometry/units";
import { MAX_CONTEXT_CHARS } from "./protocol";

const r = (v: number) => Math.round(v * 10) / 10;

function paint(p: Paint): unknown {
  return p;
}

function summarizeLayer(l: Layer, selected: Set<string>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: l.id,
    type: l.type,
    name: l.name,
  };
  if (l.role) out.role = l.role;
  if (selected.has(l.id)) out.selected = true;
  out.x = r(l.x);
  out.y = r(l.y);
  if (l.rotation) out.rotation = r(l.rotation);
  if (l.opacity !== 1) out.opacity = r(l.opacity);
  if (!l.visible) out.visible = false;
  if (l.locked) out.locked = true;
  if (l.blendMode !== "source-over") out.blendMode = l.blendMode;
  if (l.shadow.enabled) out.shadow = l.shadow;
  if (l.type === "group") {
    if (l.scaleX !== 1) out.scaleX = r(l.scaleX);
    if (l.scaleY !== 1) out.scaleY = r(l.scaleY);
    if (l.isolate) out.isolate = true;
    out.children = l.children.map((c) => summarizeLayer(c, selected));
    return out;
  }
  out.width = r(l.width);
  out.height = r(l.height);
  if (l.flipX) out.flipX = true;
  if (l.flipY) out.flipY = true;
  switch (l.type) {
    case "rect":
      out.fill = paint(l.fill);
      out.stroke = l.stroke;
      out.cornerRadius = r(l.cornerRadius);
      break;
    case "ellipse":
      out.fill = paint(l.fill);
      out.stroke = l.stroke;
      break;
    case "polygon":
      out.fill = paint(l.fill);
      out.stroke = l.stroke;
      out.sides = l.sides;
      break;
    case "star":
      out.fill = paint(l.fill);
      out.stroke = l.stroke;
      out.points = l.points;
      out.innerRatio = l.innerRatio;
      break;
    case "path":
      out.fill = paint(l.fill);
      out.stroke = l.stroke;
      out.closed = l.closed;
      out.pointCount = l.points.length / 2;
      break;
    case "text":
      out.text = l.text.length > 400 ? `${l.text.slice(0, 400)}…` : l.text;
      out.fontFamily = l.fontFamily;
      out.fontSize = r(l.fontSize);
      out.bold = l.bold;
      out.italic = l.italic;
      out.align = l.align;
      out.fill = paint(l.fill);
      if (l.stroke.enabled) out.stroke = l.stroke;
      break;
    case "image":
      out.cornerRadius = r(l.cornerRadius);
      out.crop = l.crop;
      out.versionCount = l.versions.length;
      break;
  }
  return out;
}

export interface FaceContext {
  card: { name: string; widthMm: number; heightMm: number; widthPx: number; heightPx: number; cornerRadiusMm: number };
  face: { label: string; background: Paint };
  /** Ordre d'affichage : indice 0 = tout en bas */
  layers: Record<string, unknown>[];
}

export function buildFaceContext(card: Card, face: CardFace, selection: string[]): FaceContext {
  const selected = new Set(selection);
  return {
    card: {
      name: card.name,
      widthMm: card.widthMm,
      heightMm: card.heightMm,
      widthPx: Math.round(mmToDoc(card.widthMm)),
      heightPx: Math.round(mmToDoc(card.heightMm)),
      cornerRadiusMm: card.cornerRadiusMm,
    },
    face: { label: face.label, background: face.background },
    layers: face.layers.map((l) => summarizeLayer(l, selected)),
  };
}

/** Sérialise le contexte ; échoue proprement si la carte est trop lourde. */
export function serializeFaceContext(ctx: FaceContext): string {
  const json = JSON.stringify(ctx);
  if (json.length > MAX_CONTEXT_CHARS) {
    throw new Error("La carte contient trop de calques pour être transmise à l'assistant (limite atteinte). Sélectionnez moins d'éléments ou regroupez-les.");
  }
  return json;
}
