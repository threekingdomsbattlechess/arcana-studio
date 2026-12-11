import { CREATE_PLAN_JSON_SCHEMA, createPlanSchema, createRequestSchema } from "@/lib/ai/protocol";
import { mmToDoc } from "@/lib/geometry/units";
import { handleAi, readBody } from "@/server/ai/http";
import { createSystem } from "@/server/ai/prompts";
import { structured } from "@/server/ai/tasks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Création complète : plan de carte (modèle, textes, couleurs, ornements, prompt d'illustration). */
export function POST(req: Request) {
  return handleAi(req, "create", async () => {
    const body = await readBody(req, createRequestSchema);
    const out = await structured(createPlanSchema, {
      task: "create_plan",
      system: createSystem(Math.round(mmToDoc(body.widthMm)), Math.round(mmToDoc(body.heightMm))),
      messages: [{ role: "user", content: [{ type: "text", text: body.instruction }] }],
      schema: CREATE_PLAN_JSON_SCHEMA,
      effort: "high",
    });
    if (out instanceof Response) return out;
    return Response.json({ plan: out.data, provider: out.provider, model: out.model });
  });
}
