import { useFrame } from "@/server/community/frames";
import { handle, ok } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** « Utiliser ce cadre » : renvoie une copie éditable et compte l'utilisation (une par compte). */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "utilisation", async ({ db, requireMe }) => ok(await useFrame(db, requireMe(), (await params).id)), { rate: "action" });
}
