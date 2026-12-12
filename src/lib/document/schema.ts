/**
 * Schémas de validation (zod). Ils servent :
 * - à valider les fichiers de projet importés ;
 * - à valider chaque calque après une opération (système A des futures fonctions IA).
 */
import { z } from "zod";
import { BLEND_MODES, FORMAT_VERSION, LAYER_ROLES, type Layer } from "./types";

const finite = z.number().finite();
const color = z
  .string()
  .regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Couleur attendue au format #RRGGBB ou #RRGGBBAA");

export const gradientStopSchema = z.object({
  offset: finite.min(0).max(1),
  color,
});

export const paintSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("solid"), color }),
  z.object({ kind: z.literal("linear"), angle: finite, stops: z.array(gradientStopSchema).min(2).max(16) }),
  z.object({ kind: z.literal("radial"), stops: z.array(gradientStopSchema).min(2).max(16) }),
]);

export const strokeSchema = z.object({
  enabled: z.boolean(),
  color,
  width: finite.min(0).max(500),
  dash: z.array(finite.min(0)).max(8),
});

export const shadowSchema = z.object({
  enabled: z.boolean(),
  color,
  blur: finite.min(0).max(500),
  offsetX: finite,
  offsetY: finite,
  opacity: finite.min(0).max(1),
});

const base = {
  id: z.string().min(1).max(64),
  name: z.string().max(200),
  role: z.enum(LAYER_ROLES),
  x: finite,
  y: finite,
  rotation: finite,
  opacity: finite.min(0).max(1),
  visible: z.boolean(),
  locked: z.boolean(),
  blendMode: z.enum(BLEND_MODES),
  shadow: shadowSchema,
};

const box = {
  ...base,
  width: finite.min(0.5).max(100000),
  height: finite.min(0.5).max(100000),
  flipX: z.boolean(),
  flipY: z.boolean(),
};

const rectSchema = z.object({
  ...box,
  type: z.literal("rect"),
  fill: paintSchema,
  stroke: strokeSchema,
  cornerRadius: finite.min(0),
});
const ellipseSchema = z.object({ ...box, type: z.literal("ellipse"), fill: paintSchema, stroke: strokeSchema });
const polygonSchema = z.object({
  ...box,
  type: z.literal("polygon"),
  fill: paintSchema,
  stroke: strokeSchema,
  sides: z.number().int().min(3).max(64),
});
const starSchema = z.object({
  ...box,
  type: z.literal("star"),
  fill: paintSchema,
  stroke: strokeSchema,
  points: z.number().int().min(3).max(64),
  innerRatio: finite.min(0.05).max(0.95),
});
const pathSchema = z.object({
  ...box,
  type: z.literal("path"),
  fill: paintSchema,
  stroke: strokeSchema,
  points: z.array(finite).min(4).max(20000).refine((p) => p.length % 2 === 0, "Nombre de coordonnées pair attendu"),
  closed: z.boolean(),
  tension: finite.min(0).max(1),
});
const textSchema = z.object({
  ...box,
  type: z.literal("text"),
  text: z.string().max(20000),
  fontFamily: z.string().min(1).max(200),
  fontSize: finite.min(1).max(2000),
  bold: z.boolean(),
  italic: z.boolean(),
  underline: z.boolean(),
  align: z.enum(["left", "center", "right", "justify"]),
  verticalAlign: z.enum(["top", "middle", "bottom"]),
  lineHeight: finite.min(0.3).max(5),
  letterSpacing: finite.min(-50).max(200),
  padding: finite.min(0).max(1000),
  fill: paintSchema,
  stroke: strokeSchema,
  autoHeight: z.boolean(),
  symbols: z.record(z.string().min(1).max(16), z.string().min(1).max(200)).optional(),
  symbolScale: finite.min(0.4).max(2).optional(),
  symbolOffsetY: finite.min(-1).max(1).optional(),
});
const imageSchema = z.object({
  ...box,
  type: z.literal("image"),
  assetId: z.string().min(1),
  versions: z.array(z.object({ assetId: z.string().min(1), label: z.string().max(200), createdAt: z.string().max(40) })).max(50),
  crop: z.object({
    x: finite.min(0).max(1),
    y: finite.min(0).max(1),
    width: finite.min(0.001).max(1),
    height: finite.min(0.001).max(1),
  }),
  cornerRadius: finite.min(0),
  stroke: strokeSchema,
});

export const layerSchema: z.ZodType<Layer> = z.lazy(() =>
  z.discriminatedUnion("type", [
    rectSchema,
    ellipseSchema,
    polygonSchema,
    starSchema,
    pathSchema,
    textSchema,
    imageSchema,
    z.object({
      ...base,
      type: z.literal("group"),
      scaleX: finite.refine((v) => v !== 0, "Échelle nulle interdite"),
      scaleY: finite.refine((v) => v !== 0, "Échelle nulle interdite"),
      expanded: z.boolean(),
      isolate: z.boolean(),
      children: z.array(layerSchema),
    }),
  ]),
) as z.ZodType<Layer>;

export const guideSchema = z.object({
  id: z.string().min(1),
  orientation: z.enum(["horizontal", "vertical"]),
  position: finite,
});

export const cardFaceSchema = z.object({
  id: z.string().min(1),
  label: z.string().max(100),
  background: paintSchema,
  layers: z.array(layerSchema),
  guides: z.array(guideSchema),
});

export const cardSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(200),
  widthMm: finite.min(5).max(1000),
  heightMm: finite.min(5).max(1000),
  cornerRadiusMm: finite.min(0).max(500),
  bleedMm: finite.min(0).max(50),
  safeMarginMm: finite.min(0).max(100),
  faces: z.array(cardFaceSchema).min(1),
  metadata: z.record(z.string(), z.string()),
});

export const collectionSchema = z.object({
  name: z.string().max(200),
  code: z.string().max(12),
  description: z.string().max(2000),
});

export const assetMetaSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(300),
  mime: z.string().max(100),
  width: finite.min(0),
  height: finite.min(0),
  bytes: finite.min(0),
});

export const projectSchema = z.object({
  formatVersion: z.literal(FORMAT_VERSION),
  kind: z.enum(["card", "frame"]),
  id: z.string().min(1),
  title: z.string().max(200),
  createdAt: z.string(),
  updatedAt: z.string(),
  cards: z.array(cardSchema).min(1).max(500),
  assets: z.record(z.string(), assetMetaSchema),
  collection: collectionSchema,
});

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`)
    .join(" ; ");
}
