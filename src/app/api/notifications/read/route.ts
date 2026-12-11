import { z } from "zod";
import { handle, ok, readJson } from "@/server/community/http";
import { markRead } from "@/server/community/notifications";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ ids: z.union([z.literal("all"), z.array(z.string().uuid()).max(200)]) });

export function POST(req: Request) {
  return handle(req, "notifications lues", async ({ db, requireMe }) => {
    const { ids } = await readJson(req, schema);
    await markRead(db, requireMe().id, ids);
    return ok({ ok: true });
  });
}
