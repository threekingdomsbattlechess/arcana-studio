import { FRAME_PLAN_JSON_SCHEMA, framePlanSchema, frameRequestSchema } from "@/lib/ai/protocol";
import { mmToDoc } from "@/lib/geometry/units";
import { handleAi, readBody } from "@/server/ai/http";
import { frameSystem } from "@/server/ai/prompts";
import { structured } from "@/server/ai/tasks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Génération de cadres vectoriels éditables (plusieurs propositions). */
export function POST(req: Request) {
  return handleAi(req, "frame", async () => {
    const body = await readBody(req, frameRequestSchema);
    const out = await structured(framePlanSchema, {
      task: "frame_plan",
      system: frameSystem(Math.round(mmToDoc(body.widthMm)), Math.round(mmToDoc(body.heightMm)), body.count),
      messages: [{ role: "user", content: [{ type: "text", text: body.instruction }] }],
      schema: FRAME_PLAN_JSON_SCHEMA,
      effort: "high",
      maxTokens: 32000,
    });
    if (out instanceof Response) return out;
    return Response.json({ plan: out.data, provider: out.provider, model: out.model });
  });
}
