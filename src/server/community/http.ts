/** Enveloppe commune des routes communautaires : sécurité, limites, erreurs JSON. */
import "server-only";
import type { z } from "zod";
import type { Me } from "@/lib/community/types";
import { formatZodError } from "@/lib/document/schema";
import { userFromToken, readCookie, SESSION_COOKIE } from "./auth";
import { actionRateLimitPerMinute, authRateLimitPerMinute } from "./config";
import { getDb, type Db } from "./db";
import { CommunityError, invalid, unauthorized } from "./errors";

export function jsonError(status: number, code: string, error: string, details?: Record<string, unknown>): Response {
  return Response.json({ ...details, error, code }, { status, headers: { "cache-control": "no-store" } });
}

export function ok(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("cache-control", "no-store");
  return Response.json(body, { ...init, headers });
}

/** Lit et valide un corps JSON (taille maximale). */
export async function readJson<T extends z.ZodType>(req: Request, schema: T, maxBytes = 64 * 1024): Promise<z.infer<T>> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new CommunityError(413, "too_large", "Requête trop volumineuse.");
  const text = await req.text();
  if (text.length > maxBytes) throw new CommunityError(413, "too_large", "Requête trop volumineuse.");
  let raw: unknown;
  try {
    raw = JSON.parse(text || "{}");
  } catch {
    throw invalid("Corps JSON illisible.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw invalid(`Requête invalide — ${formatZodError(parsed.error)}`);
  return parsed.data;
}

/* Limitation de débit en mémoire, par adresse IP et par catégorie (fenêtre glissante d'une minute). */
const buckets = new Map<string, number[]>();
export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}
function limited(key: string, limit: number): boolean {
  const now = Date.now();
  const list = (buckets.get(key) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= limit) {
    buckets.set(key, list);
    return true;
  }
  list.push(now);
  buckets.set(key, list);
  if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.every((t) => now - t >= 60_000)) buckets.delete(k);
  return false;
}

/**
 * Protection CSRF : toute requête qui modifie des données doit porter l'en-tête
 * `x-arcana-request: 1` (impossible à envoyer depuis un autre site sans autorisation CORS)
 * et, si le navigateur l'indique, provenir de la même origine.
 */
function checkCsrf(req: Request): Response | null {
  if (req.method === "GET" || req.method === "HEAD") return null;
  if (req.headers.get("x-arcana-request") !== "1") return jsonError(403, "csrf", "Requête refusée (en-tête de sécurité manquant).");
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    try {
      if (host && new URL(origin).host !== host) return jsonError(403, "csrf", "Requête refusée (origine différente).");
    } catch {
      return jsonError(403, "csrf", "Requête refusée (origine invalide).");
    }
  }
  return null;
}

export interface Ctx {
  db: Db;
  me: Me | null;
  requireMe: () => Me;
}

export async function handle(req: Request, name: string, run: (ctx: Ctx) => Promise<Response>, opts: { rate?: "auth" | "action" } = {}): Promise<Response> {
  const csrf = checkCsrf(req);
  if (csrf) return csrf;
  if (opts.rate) {
    const limit = opts.rate === "auth" ? authRateLimitPerMinute() : actionRateLimitPerMinute();
    if (limited(`${opts.rate}:${clientIp(req)}`, limit)) return jsonError(429, "rate_limited", `Trop de requêtes (limite : ${limit} par minute). Patientez un instant.`);
  }
  try {
    const db = getDb();
    const me = await userFromToken(db, readCookie(req, SESSION_COOKIE));
    return await run({
      db,
      me,
      requireMe: () => {
        if (!me) throw unauthorized();
        return me;
      },
    });
  } catch (e) {
    if (e instanceof CommunityError) return jsonError(e.status, e.code, e.message, e.details);
    console.error(`[communauté] ${name} : ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
    return jsonError(500, "server_error", "Erreur interne du serveur communautaire.");
  }
}
