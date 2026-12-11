import "server-only";
import type { z } from "zod";
import { MAX_IMAGE_BYTES } from "@/lib/ai/protocol";
import { formatZodError } from "@/lib/document/schema";
import { RequestError, jsonError } from "./http";
import { getChatProvider, getImageProvider } from "./providers";
import { AiProviderError, type ImageProvider, type StructuredRequest } from "./providers/types";

export class NotConfiguredError extends Error {}

export function notConfigured(message: string): Response {
  return jsonError(503, "not_configured", message);
}

/** Appelle le modèle conversationnel et valide strictement sa réponse. */
export async function structured<T extends z.ZodType>(schema: T, req: StructuredRequest): Promise<{ data: z.infer<T>; provider: string; model: string } | Response> {
  const provider = getChatProvider();
  if ("error" in provider) return notConfigured(provider.error);
  const raw = await provider.generate(req);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AiProviderError(`Réponse du modèle non conforme — ${formatZodError(parsed.error)}`, "invalid_output");
  }
  return { data: parsed.data, provider: provider.name, model: provider.model };
}

export function imageProviderOr503(): ImageProvider | Response {
  const p = getImageProvider();
  if ("error" in p) return notConfigured(p.error);
  return p;
}

const MAGIC: Record<string, (b: Buffer) => boolean> = {
  "image/png": (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/jpeg": (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
};

/** Vérifie la taille et la signature réelle d'une image transmise en base64. */
export function checkImage(data: string, mime: string, what = "Image"): void {
  const buf = Buffer.from(data, "base64");
  if (buf.length === 0) throw new RequestError(`${what} vide.`);
  if (buf.length > MAX_IMAGE_BYTES) throw new RequestError(`${what} trop lourde (12 Mo maximum).`, 413);
  const ok = MAGIC[mime];
  if (!ok || !ok(buf)) throw new RequestError(`${what} : le contenu ne correspond pas au format ${mime}.`);
}
