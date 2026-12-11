import { moderationSchema } from "@/lib/community/types";
import { moderate } from "@/server/community/frames";
import { handle, ok, readJson } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "modération", async ({ db, requireMe }) => {
    const me = requireMe();
    const { action, note } = await readJson(req, moderationSchema);
    return ok({ frame: await moderate(db, me, (await params).id, action, note) });
  });
}
