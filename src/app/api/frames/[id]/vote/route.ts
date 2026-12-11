import { voteSchema } from "@/lib/community/types";
import { vote } from "@/server/community/frames";
import { handle, ok, readJson } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "vote", async ({ db, requireMe }) => {
    const me = requireMe();
    const { value } = await readJson(req, voteSchema);
    return ok({ frame: await vote(db, me, (await params).id, value) });
  }, { rate: "action" });
}
