/** Bibliothèque personnelle : ressources privées, stockées localement. */
import { z } from "zod";
import { assetMetaSchema, cardFaceSchema, formatZodError, layerSchema, paintSchema } from "../document/schema";
import { migrateLayers } from "../document/serialize";
import { FORMAT_VERSION, type AssetMeta, type CardFace, type Id, type Layer, type Paint } from "../document/types";

export const LIBRARY_KINDS = ["frame", "template", "element", "image", "palette"] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];

export const KIND_LABELS: Record<LibraryKind, string> = {
  frame: "Cadres",
  template: "Modèles",
  element: "Éléments",
  image: "Images",
  palette: "Palettes",
};

/** Cadre indépendant de toute carte : calques + dimensions de référence. */
export interface FramePayload {
  widthMm: number;
  heightMm: number;
  cornerRadiusMm: number;
  layers: Layer[];
  assets: Record<Id, AssetMeta>;
  assetData: Record<Id, string>;
  /** Cadre d'origine si c'est une variante */
  originId?: string;
  originName?: string;
  /** Cadre communautaire d'origine (création dérivée) */
  communityOriginId?: string;
  communityOriginName?: string;
}

/** Modèle personnel : une carte complète (faces, fonds, format). */
export interface TemplatePayload {
  widthMm: number;
  heightMm: number;
  cornerRadiusMm: number;
  faces: CardFace[];
  assets: Record<Id, AssetMeta>;
  assetData: Record<Id, string>;
}

export interface ElementPayload {
  layers: Layer[];
  assets: Record<Id, AssetMeta>;
  assetData: Record<Id, string>;
}

export interface ImagePayload {
  dataUrl: string;
  meta: AssetMeta;
}

export interface PalettePayload {
  colors: string[];
}

export type LibraryPayload =
  | { kind: "frame"; data: FramePayload }
  | { kind: "template"; data: TemplatePayload }
  | { kind: "element"; data: ElementPayload }
  | { kind: "image"; data: ImagePayload }
  | { kind: "palette"; data: PalettePayload };

export interface LibraryItem {
  id: Id;
  name: string;
  folder: string;
  tags: string[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
  thumbnail?: string;
  formatVersion: number;
  payload: LibraryPayload;
  /** Versions précédentes (restaurables), la plus récente en premier */
  history: { savedAt: string; payload: LibraryPayload; thumbnail?: string }[];
}

export const MAX_ITEM_VERSIONS = 10;

const dataUrl = z.string().regex(/^data:image\/(png|jpeg|webp|svg\+xml|gif);base64,/, "Image intégrée invalide");
const assets = z.record(z.string(), assetMetaSchema);
const assetData = z.record(z.string(), dataUrl);
const mm = z.number().finite().min(1).max(1000);

export const payloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("frame"), data: z.object({ widthMm: mm, heightMm: mm, cornerRadiusMm: z.number().min(0).max(500), layers: z.array(layerSchema), assets, assetData, originId: z.string().optional(), originName: z.string().optional(), communityOriginId: z.string().max(64).optional(), communityOriginName: z.string().max(200).optional() }) }),
  z.object({ kind: z.literal("template"), data: z.object({ widthMm: mm, heightMm: mm, cornerRadiusMm: z.number().min(0).max(500), faces: z.array(cardFaceSchema).min(1).max(2), assets, assetData }) }),
  z.object({ kind: z.literal("element"), data: z.object({ layers: z.array(layerSchema).min(1), assets, assetData }) }),
  z.object({ kind: z.literal("image"), data: z.object({ dataUrl, meta: assetMetaSchema }) }),
  z.object({ kind: z.literal("palette"), data: z.object({ colors: z.array(z.string().regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/)).min(1).max(64) }) }),
]);

export const ITEM_FILE_KIND = "arcana-studio-library-item";

export interface ItemFile {
  kind: typeof ITEM_FILE_KIND;
  formatVersion: number;
  name: string;
  tags: string[];
  payload: LibraryPayload;
}

export function serializeItem(item: LibraryItem): string {
  const f: ItemFile = { kind: ITEM_FILE_KIND, formatVersion: FORMAT_VERSION, name: item.name, tags: item.tags, payload: item.payload };
  return JSON.stringify(f);
}

/** Lit un fichier de ressource (.arcana-frame.json, etc.), migre et valide. */
export function parseItemFile(text: string): { name: string; tags: string[]; payload: LibraryPayload } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Fichier illisible (JSON invalide)");
  }
  const f = raw as Partial<ItemFile>;
  if (!f || f.kind !== ITEM_FILE_KIND) throw new Error("Ce fichier n'est pas une ressource Arcana Studio");
  const v = typeof f.formatVersion === "number" ? f.formatVersion : 1;
  if (v > FORMAT_VERSION) throw new Error("Ressource créée avec une version plus récente de l'application");
  const p = structuredClone(f.payload) as { kind?: string; data?: Record<string, unknown> } | undefined;
  if (p?.data && v < FORMAT_VERSION) {
    if (Array.isArray(p.data.layers)) p.data.layers = migrateLayers(p.data.layers, v);
    if (Array.isArray(p.data.faces)) {
      p.data.faces = (p.data.faces as Record<string, unknown>[]).map((face) => ({ ...face, layers: migrateLayers((face.layers as unknown[]) ?? [], v) }));
    }
  }
  const res = payloadSchema.safeParse(p);
  if (!res.success) throw new Error(`Ressource invalide : ${formatZodError(res.error)}`);
  const name = typeof f.name === "string" && f.name.trim() ? f.name.trim().slice(0, 200) : "Ressource importée";
  const tags = Array.isArray(f.tags) ? f.tags.filter((t): t is string => typeof t === "string").map((t) => t.slice(0, 40)).slice(0, 30) : [];
  return { name, tags, payload: res.data as LibraryPayload };
}

export function matchesQuery(item: Pick<LibraryItem, "name" | "tags" | "folder">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const nq = norm(q);
  return norm(item.name).includes(nq) || item.tags.some((t) => norm(t).includes(nq)) || norm(item.folder).includes(nq);
}

export type { Paint };
export { paintSchema };
