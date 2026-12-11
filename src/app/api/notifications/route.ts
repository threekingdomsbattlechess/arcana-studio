import { handle, ok } from "@/server/community/http";
import { listNotifications } from "@/server/community/notifications";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(req, "notifications", async ({ db, requireMe }) => ok(await listNotifications(db, requireMe().id)));
}
