import { getFrameData } from "@/server/community/frames";
import { handle, ok } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "données du cadre", async ({ db, me }) => ok(await getFrameData(db, me, (await params).id)));
}
