/** Utilitaires communs aux routes IA : erreurs, limites, code d'accès, débit. */
import "server-only";
import type { z } from "zod";
import type { AiErrorBody } from "@/lib/ai/protocol";
import { formatZodError } from "@/lib/document/schema";
import { accessCode, rateLimitPerMinute } from "./config";
import { AiProviderError } from "./providers/types";

export function jsonError(status: number, code: AiErrorBody["code"], error: string): Response {
  return Response.json({ error, code } satisfies AiErrorBody, { status });
}

const MAX_BODY = 24 * 1024 * 1024;

export class RequestError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

/** Lit et valide le corps JSON, avec une taille maximale. */
export async function readBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_BODY) throw new RequestError("Requête trop volumineuse.", 413);
  const text = await req.text();
  if (text.length > MAX_BODY) throw new RequestError("Requête trop volumineuse.", 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new RequestError("Corps JSON illisible.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new RequestError(`Requête invalide — ${formatZodError(parsed.error)}`);
  return parsed.data;
}

/** Code d'accès facultatif (AI_ACCESS_CODE) pour éviter qu'un serveur public consomme vos crédits. */
export function checkAccess(req: Request): Response | null {
  const code = accessCode();
  if (!code) return null;
  const given = req.headers.get("x-arcana-access") ?? "";
  if (given.length !== code.length || !timingSafeEqual(given, code)) {
    return jsonError(403, "forbidden", "Code d'accès IA manquant ou incorrect (Paramètres → Assistant IA).");
  }
  return null;
}

function timingSafeEqual(a: string, b: string): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* Limitation de débit en mémoire (par adresse IP, fenêtre glissante d'une minute). */
const hits = new Map<string, number[]>();

export function rateLimit(req: Request): Response | null {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  const now = Date.now();
  const limit = rateLimitPerMinute();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= limit) {
    hits.set(ip, list);
    return jsonError(429, "rate_limited", `Trop de requêtes IA (limite : ${limit} par minute). Patientez un instant.`);
  }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= 60_000)) hits.delete(k);
  return null;
}

/** Enveloppe commune : garde-fous, journalisation, traduction des erreurs. */
export async function handleAi(req: Request, task: string, run: () => Promise<Response>): Promise<Response> {
  const denied = checkAccess(req) ?? rateLimit(req);
  if (denied) return denied;
  const t0 = Date.now();
  try {
    const res = await run();
    console.info(`[ia] ${task} → ${res.status} en ${Date.now() - t0} ms`);
    return res;
  } catch (e) {
    console.warn(`[ia] ${task} échec en ${Date.now() - t0} ms : ${e instanceof Error ? e.message : String(e)}`);
    if (e instanceof RequestError) return jsonError(e.status, "invalid_request", e.message);
    if (e instanceof AiProviderError) return jsonError(e.status, e.code, e.message);
    return jsonError(500, "provider_error", "Erreur interne pendant la requête IA.");
  }
}
