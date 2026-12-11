import { dismissReport } from "@/server/community/frames";
import { handle, ok } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "classement d'un signalement", async ({ db, requireMe }) => {
    await dismissReport(db, requireMe(), (await params).id);
    return ok({ ok: true });
  });
}
