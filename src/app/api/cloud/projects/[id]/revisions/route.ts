import { handle, ok } from "@/server/community/http";
import { listCloudRevisions } from "@/server/cloud/projects";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "révisions en ligne", async ({ db, requireMe }) => ok({ revisions: await listCloudRevisions(db, requireMe(), (await params).id) }));
}
