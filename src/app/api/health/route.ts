import { databaseUrl } from "@/server/community/config";
import { getDb } from "@/server/community/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sonde de santé (Docker, répartiteur de charge) : 200 si l'application et, le cas échéant, la base répondent. */
export async function GET() {
  let db: "ok" | "not_configured" | "error" = "not_configured";
  if (databaseUrl()) {
    try {
      await getDb().query("SELECT 1");
      db = "ok";
    } catch {
      db = "error";
    }
  }
  return Response.json({ status: db === "error" ? "degraded" : "ok", db }, { status: db === "error" ? 503 : 200, headers: { "cache-control": "no-store" } });
}
