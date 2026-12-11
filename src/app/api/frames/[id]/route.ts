import { getFrameSummary } from "@/server/community/frames";
import { handle, ok } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "cadre", async ({ db, me }) => ok({ frame: await getFrameSummary(db, me, (await params).id) }));
}
