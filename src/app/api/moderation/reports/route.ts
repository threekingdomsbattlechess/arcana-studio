import { listReports } from "@/server/community/frames";
import { handle, ok } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(req, "signalements", async ({ db, requireMe }) => ok({ reports: await listReports(db, requireMe()) }));
}
