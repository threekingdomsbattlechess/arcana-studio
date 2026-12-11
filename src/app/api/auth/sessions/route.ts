import { countSessions } from "@/server/community/account";
import { handle, ok } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(req, "sessions", async ({ db, requireMe }) => ok({ count: await countSessions(db, requireMe()) }));
}
