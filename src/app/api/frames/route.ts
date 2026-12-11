import { MAX_FRAME_JSON_BYTES } from "@/lib/community/types";
import { listFrames, listQuerySchema, submitFrame, submitSchema } from "@/server/community/frames";
import { handle, ok, readJson } from "@/server/community/http";
import { invalid } from "@/server/community/errors";
import { formatZodError } from "@/lib/document/schema";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(req, "liste des cadres", async ({ db, me }) => {
    const q = listQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!q.success) throw invalid(`Filtres invalides — ${formatZodError(q.error)}`);
    return ok(await listFrames(db, me, q.data));
  });
}

/** « Proposer mon cadre à la communauté » */
export function POST(req: Request) {
  return handle(req, "proposition", async ({ db, requireMe }) => {
    const me = requireMe();
    const body = await readJson(req, submitSchema, MAX_FRAME_JSON_BYTES);
    return ok({ frame: await submitFrame(db, me, body) }, { status: 201 });
  }, { rate: "action" });
}
