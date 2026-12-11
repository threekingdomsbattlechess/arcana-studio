import { reportSchema } from "@/lib/community/types";
import { reportFrame } from "@/server/community/frames";
import { handle, ok, readJson } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "signalement", async ({ db, requireMe }) => {
    const me = requireMe();
    const body = await readJson(req, reportSchema);
    await reportFrame(db, me, (await params).id, body.reason, body.details);
    return ok({ ok: true }, { status: 201 });
  }, { rate: "action" });
}
