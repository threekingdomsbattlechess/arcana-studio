import { withdrawFrame } from "@/server/community/frames";
import { handle, ok } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "retrait", async ({ db, requireMe }) => ok({ frame: await withdrawFrame(db, requireMe(), (await params).id) }), { rate: "action" });
}
