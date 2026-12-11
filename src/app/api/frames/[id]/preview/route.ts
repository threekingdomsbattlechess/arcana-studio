import { getPreview } from "@/server/community/frames";
import { handle } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "miniature", async ({ db, me }) => {
    const p = await getPreview(db, me, (await params).id);
    // La miniature d'une proposition est figée : elle peut être mise en cache.
    return new Response(new Uint8Array(p.data), { headers: { "content-type": p.mime, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
  });
}
