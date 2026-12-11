import { handle, ok } from "@/server/community/http";
import { getProfile } from "@/server/community/users";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: Promise<{ username: string }> }) {
  return handle(req, "profil public", async ({ db, me }) => ok(await getProfile(db, me, decodeURIComponent((await params).username))));
}
