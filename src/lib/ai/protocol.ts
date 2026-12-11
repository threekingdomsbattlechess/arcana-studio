/**
 * Protocole IA partagé entre le navigateur et le serveur.
 *
 * - Les schémas zod valident les requêtes reçues par le serveur ET les
 *   réponses des fournisseurs (on ne fait jamais confiance à la sortie brute
 *   d'un modèle).
 * - Les schémas JSON (`*_JSON_SCHEMA`) sont envoyés au fournisseur comme
 *   format de sortie structurée. Ils restent volontairement simples (pas de
 *   bornes numériques, tous les champs requis, objets fermés) pour être
 *   compatibles avec les sorties strictes ; les contraintes fines sont
 *   vérifiées ensuite par zod puis par le moteur d'opérations.
 */
import { z } from "zod";
import { CARD_TYPES } from "../templates/cardTypes";
import { STYLES } from "../templates/styles";
import { LAYER_ROLES } from "../document/types";

export const MAX_INSTRUCTION = 4000;
export const MAX_CONTEXT_CHARS = 120_000;
/** Taille max d'une image transmise (base64 décodé). */
export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }] });
const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const str = { type: "string" };
const strArr = { type: "array", items: str };

/* ------------------------------------------------------------------ */
/* Capacités                                                           */
/* ------------------------------------------------------------------ */

export interface AiCapability {
  available: boolean;
  provider: string | null;
  model: string | null;
  /** Pourquoi la fonction est indisponible (variables à configurer). */
  reason: string | null;
}

export interface AiStatus {
  /** Modèle conversationnel + interprétation des modifications (système A). */
  chat: AiCapability;
  /** Analyse d'images de référence (modèle avec vision). */
  vision: AiCapability;
  /** Génération d'images (système B). */
  imageGeneration: AiCapability;
  /** Retouche d'images (système B). */
  imageEdit: AiCapability;
  /** Un code d'accès est exigé par le serveur (AI_ACCESS_CODE). */
  accessCodeRequired: boolean;
}

/* ------------------------------------------------------------------ */
/* Système A : modification structurelle                               */
/* ------------------------------------------------------------------ */

export const AI_ACTIONS = ["update", "remove", "add", "reorder", "set_background"] as const;
export const REORDER_POSITIONS = ["front", "back", "forward", "backward"] as const;

export const aiOperationSchema = z.object({
  action: z.enum(AI_ACTIONS),
  targetId: z.string().max(100).nullable(),
  /** Objet JSON encodé : { "chemin.de.propriété": valeur } ou une peinture pour set_background. */
  patchJson: z.string().max(20_000).nullable(),
  /** Calque complet ou partiel encodé en JSON (action add). */
  layerJson: z.string().max(60_000).nullable(),
  parentId: z.string().max(100).nullable(),
  index: z.number().int().min(0).max(10_000).nullable(),
  position: z.enum(REORDER_POSITIONS).nullable(),
});
export type AiOperation = z.infer<typeof aiOperationSchema>;

export const IMAGE_TASK_KINDS = ["edit", "remove_background", "generate"] as const;
export const aiImageTaskSchema = z.object({
  kind: z.enum(IMAGE_TASK_KINDS),
  targetId: z.string().max(100).nullable(),
  prompt: z.string().max(MAX_INSTRUCTION),
});
export type AiImageTask = z.infer<typeof aiImageTaskSchema>;

export const editPlanSchema = z.object({
  reply: z.string().max(4000),
  operations: z.array(aiOperationSchema).max(200),
  imageTasks: z.array(aiImageTaskSchema).max(10),
});
export type EditPlan = z.infer<typeof editPlanSchema>;

const AI_OPERATION_JSON = obj({
  action: { type: "string", enum: [...AI_ACTIONS] },
  targetId: nullable(str),
  patchJson: nullable(str),
  layerJson: nullable(str),
  parentId: nullable(str),
  index: nullable({ type: "integer" }),
  position: nullable({ type: "string", enum: [...REORDER_POSITIONS] }),
});

export const EDIT_PLAN_JSON_SCHEMA = obj({
  reply: str,
  operations: { type: "array", items: AI_OPERATION_JSON },
  imageTasks: {
    type: "array",
    items: obj({ kind: { type: "string", enum: [...IMAGE_TASK_KINDS] }, targetId: nullable(str), prompt: str }),
  },
});

const chatTurnSchema = z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(MAX_INSTRUCTION * 2) });

export const assistRequestSchema = z.object({
  instruction: z.string().trim().min(1).max(MAX_INSTRUCTION),
  history: z.array(chatTurnSchema).max(20).default([]),
  selection: z.array(z.string().max(100)).max(200).default([]),
  /** Résumé JSON de la face courante (voir context.ts). */
  context: z.string().max(MAX_CONTEXT_CHARS),
});
export type AssistRequest = z.infer<typeof assistRequestSchema>;

/* ------------------------------------------------------------------ */
/* Création complète d'une carte                                       */
/* ------------------------------------------------------------------ */

export const CARD_TYPE_IDS = CARD_TYPES.map((t) => t.id) as [string, ...string[]];
export const STYLE_IDS = STYLES.map((s) => s.id) as [string, ...string[]];
const ROLE_IDS = LAYER_ROLES.filter((r) => r !== "") as unknown as [string, ...string[]];

export const createPlanSchema = z.object({
  reply: z.string().max(4000),
  typeId: z.enum(CARD_TYPE_IDS),
  styleId: z.enum(STYLE_IDS),
  title: z.string().max(120),
  manaCost: z.string().max(20),
  typeLine: z.string().max(160),
  rules: z.string().max(1200),
  flavor: z.string().max(400),
  stats: z.string().max(20),
  colorOverrides: z
    .array(z.object({ role: z.enum(ROLE_IDS), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) }))
    .max(20),
  /** Calques vectoriels supplémentaires (ornements…), chacun encodé en JSON. */
  extraLayersJson: z.array(z.string().max(30_000)).max(30),
  /** Formes du catalogue (identifiants), en coordonnées relatives à la carte */
  ornaments: z
    .array(
      z.object({
        shapeId: z.string().max(80),
        x: z.number(),
        y: z.number(),
        width: z.number(),
        height: z.number(),
        rotation: z.number(),
        mirror: z.enum(["none", "x", "y", "xy"]),
        color: z.string().max(9),
        accent: z.string().max(9),
      }),
    )
    .max(24)
    .default([]),
  illustrationPrompt: z.string().max(2000),
  /** Prompt (anglais) du fond de carte, généré par le modèle d'images si demandé ; "" = aucun */
  backgroundPrompt: z.string().max(2000).default(""),
});
export type CreatePlan = z.infer<typeof createPlanSchema>;

export const CREATE_PLAN_JSON_SCHEMA = obj({
  reply: str,
  typeId: { type: "string", enum: CARD_TYPE_IDS },
  styleId: { type: "string", enum: STYLE_IDS },
  title: str,
  manaCost: str,
  typeLine: str,
  rules: str,
  flavor: str,
  stats: str,
  colorOverrides: { type: "array", items: obj({ role: { type: "string", enum: ROLE_IDS }, color: str }) },
  extraLayersJson: strArr,
  ornaments: {
    type: "array",
    items: obj({ shapeId: str, x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" }, rotation: { type: "number" }, mirror: { type: "string", enum: ["none", "x", "y", "xy"] }, color: str, accent: str }),
  },
  illustrationPrompt: str,
  backgroundPrompt: str,
});

export const createRequestSchema = z.object({
  instruction: z.string().trim().min(1).max(MAX_INSTRUCTION),
  widthMm: z.number().min(20).max(400),
  heightMm: z.number().min(20).max(400),
});

/* ------------------------------------------------------------------ */
/* Génération de cadres                                                */
/* ------------------------------------------------------------------ */

export const framePlanSchema = z.object({
  reply: z.string().max(4000),
  proposals: z
    .array(z.object({ name: z.string().max(120), description: z.string().max(600), layersJson: z.string().max(150_000) }))
    .min(1)
    .max(4),
});
export type FramePlan = z.infer<typeof framePlanSchema>;

export const FRAME_PLAN_JSON_SCHEMA = obj({
  reply: str,
  proposals: { type: "array", items: obj({ name: str, description: str, layersJson: str }) },
});

export const frameRequestSchema = z.object({
  instruction: z.string().trim().min(1).max(MAX_INSTRUCTION),
  count: z.number().int().min(1).max(3),
  widthMm: z.number().min(20).max(400),
  heightMm: z.number().min(20).max(400),
});

/* Cadres en image : Claude rédige le brief, OpenAI dessine. */

/** Rectangle relatif (0..1) à la carte */
export const relBoxSchema = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
export type RelBox = z.infer<typeof relBoxSchema>;

export const frameArtBriefSchema = z.object({
  reply: z.string().max(4000),
  proposals: z
    .array(
      z.object({
        name: z.string().max(120),
        description: z.string().max(600),
        /** Prompt détaillé (anglais) envoyé au générateur d'images */
        imagePrompt: z.string().min(1).max(3000),
        /** Fenêtre d'illustration, découpée en transparence après génération */
        artWindow: relBoxSchema,
      }),
    )
    .min(1)
    .max(3),
});
export type FrameArtBrief = z.infer<typeof frameArtBriefSchema>;

const num = { type: "number" };
const relBox = obj({ x: num, y: num, width: num, height: num });
export const FRAME_ART_BRIEF_JSON_SCHEMA = obj({
  reply: str,
  proposals: { type: "array", items: obj({ name: str, description: str, imagePrompt: str, artWindow: relBox }) },
});

export const frameImageRequestSchema = frameRequestSchema.extend({
  /** Découper la fenêtre d'illustration en transparence (défaut : oui) */
  cutArtWindow: z.boolean().default(true),
});

export interface FrameImageProposal {
  name: string;
  description: string;
  imagePrompt: string;
  artWindow: RelBox;
  image: GeneratedImage | null;
  error: string | null;
}
export interface FrameImageResponse {
  reply: string;
  proposals: FrameImageProposal[];
  /** Qui a fait quoi : brief (Claude) et dessin (OpenAI) */
  briefModel: string;
  imageModel: string;
}

/* Prompt d'illustration rédigé par le modèle conversationnel */
export const imagePromptPlanSchema = z.object({ refinedPrompt: z.string().min(1).max(3000) });
export const IMAGE_PROMPT_JSON_SCHEMA = obj({ refinedPrompt: str });

/* ------------------------------------------------------------------ */
/* Analyse d'une carte de référence                                    */
/* ------------------------------------------------------------------ */

export const ANALYSIS_SHAPES = ["rect", "ellipse", "text"] as const;
export const analysisElementSchema = z.object({
  role: z.enum(["", ...ROLE_IDS] as [string, ...string[]]),
  shape: z.enum(ANALYSIS_SHAPES),
  name: z.string().max(80),
  /** Coordonnées relatives (0..1) à la carte */
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  fill: z.string().max(9),
  stroke: z.string().max(9),
  strokeWidth: z.number(),
  cornerRadius: z.number(),
  text: z.string().max(600),
  fontSize: z.number(),
  align: z.enum(["left", "center", "right"]),
});
export type AnalysisElement = z.infer<typeof analysisElementSchema>;

export const analysisSchema = z.object({
  summary: z.string().max(3000),
  background: z.string().max(9),
  elements: z.array(analysisElementSchema).max(80),
  palette: z.array(z.string().max(9)).max(12),
});
export type AnalysisResult = z.infer<typeof analysisSchema>;

export const ANALYSIS_JSON_SCHEMA = obj({
  summary: str,
  background: str,
  elements: {
    type: "array",
    items: obj({
      role: { type: "string", enum: ["", ...ROLE_IDS] },
      shape: { type: "string", enum: [...ANALYSIS_SHAPES] },
      name: str,
      x: { type: "number" },
      y: { type: "number" },
      width: { type: "number" },
      height: { type: "number" },
      fill: str,
      stroke: str,
      strokeWidth: { type: "number" },
      cornerRadius: { type: "number" },
      text: str,
      fontSize: { type: "number" },
      align: { type: "string", enum: ["left", "center", "right"] },
    }),
  },
  palette: strArr,
});

const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;
const base64Image = z
  .string()
  .max(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 16)
  .regex(/^[A-Za-z0-9+/=]+$/, "Image base64 invalide");

export const analyzeRequestSchema = z.object({
  image: base64Image,
  mime: z.enum(IMAGE_MIMES),
  note: z.string().max(MAX_INSTRUCTION).default(""),
});

/* ------------------------------------------------------------------ */
/* Contenu textuel                                                     */
/* ------------------------------------------------------------------ */

export const textPlanSchema = z.object({
  name: z.string().max(120),
  typeLine: z.string().max(160),
  rules: z.string().max(1200),
  flavor: z.string().max(400),
  stats: z.string().max(20),
  loyalty: z.string().max(10),
  balanceNotes: z.string().max(1500),
  collectionThemes: z.array(z.string().max(200)).max(10),
});
export type TextPlan = z.infer<typeof textPlanSchema>;

export const TEXT_PLAN_JSON_SCHEMA = obj({
  name: str,
  typeLine: str,
  rules: str,
  flavor: str,
  stats: str,
  loyalty: str,
  balanceNotes: str,
  collectionThemes: strArr,
});

export const textRequestSchema = z.object({
  brief: z.string().trim().min(1).max(MAX_INSTRUCTION),
  current: z.record(z.string().max(40), z.string().max(1500)).default({}),
});

/* ------------------------------------------------------------------ */
/* Système B : images                                                  */
/* ------------------------------------------------------------------ */

export const IMAGE_SIZES = ["1024x1024", "1024x1536", "1536x1024"] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];

export const imageGenerateRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(MAX_INSTRUCTION),
  style: z.string().max(80).default(""),
  framing: z.string().max(80).default(""),
  colors: z.string().max(200).default(""),
  size: z.enum(IMAGE_SIZES).default("1024x1536"),
  count: z.number().int().min(1).max(4).default(1),
  transparent: z.boolean().default(false),
  reference: z.object({ image: base64Image, mime: z.enum(IMAGE_MIMES) }).nullable().default(null),
  /** Faire rédiger le prompt final par le modèle conversationnel (Claude) avant le dessin */
  refine: z.boolean().default(false),
});
export type ImageGenerateRequest = z.infer<typeof imageGenerateRequestSchema>;

export const IMAGE_EDIT_MODES = ["edit", "remove_background", "sharpen", "style"] as const;
export const imageEditRequestSchema = z.object({
  /** PNG de l'image à retoucher */
  image: base64Image,
  /** PNG de même taille : zones transparentes = zones à modifier ; null = image entière */
  mask: base64Image.nullable().default(null),
  instruction: z.string().max(MAX_INSTRUCTION).default(""),
  mode: z.enum(IMAGE_EDIT_MODES).default("edit"),
});
export type ImageEditRequest = z.infer<typeof imageEditRequestSchema>;

export interface GeneratedImage {
  /** PNG/WebP encodé en base64 */
  data: string;
  mime: string;
}

export interface ImageResponse {
  images: GeneratedImage[];
  provider: string;
  model: string;
  prompt: string;
  /** Modèle qui a rédigé le prompt (si refine) */
  promptModel?: string | null;
}

/** Réponse d'erreur uniforme des routes IA. */
export interface AiErrorBody {
  error: string;
  code: "not_configured" | "invalid_request" | "provider_error" | "invalid_output" | "rate_limited" | "forbidden" | "refused";
}
