import { aiStatus } from "@/server/ai/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Capacités IA disponibles (sans jamais exposer de clé). */
export function GET() {
  return Response.json(aiStatus(), { headers: { "cache-control": "no-store" } });
}
