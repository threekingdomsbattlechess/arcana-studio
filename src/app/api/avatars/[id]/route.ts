import { handle, jsonError } from "@/server/community/http";
import { getAvatar } from "@/server/community/users";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "avatar", async ({ db }) => {
    const a = await getAvatar(db, (await params).id);
    if (!a) return jsonError(404, "not_found", "Aucun avatar.");
    return new Response(new Uint8Array(a.data), { headers: { "content-type": a.mime, "cache-control": "private, max-age=60", "x-content-type-options": "nosniff" } });
  });
}
