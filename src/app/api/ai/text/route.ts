import { TEXT_PLAN_JSON_SCHEMA, textPlanSchema, textRequestSchema } from "@/lib/ai/protocol";
import { handleAi, readBody } from "@/server/ai/http";
import { TEXT_SYSTEM } from "@/server/ai/prompts";
import { structured } from "@/server/ai/tasks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Génération de contenu textuel (noms, capacités, ambiance, équilibrage). */
export function POST(req: Request) {
  return handleAi(req, "text", async () => {
    const body = await readBody(req, textRequestSchema);
    const current = Object.entries(body.current)
      .filter(([, v]) => v.trim())
      .map(([k, v]) => `${k} : ${v}`)
      .join("\n");
    const out = await structured(textPlanSchema, {
      task: "card_text",
      system: TEXT_SYSTEM,
      messages: [{ role: "user", content: [{ type: "text", text: `${body.brief}${current ? `\n\nContenu actuel de la carte :\n${current}` : ""}` }] }],
      schema: TEXT_PLAN_JSON_SCHEMA,
      effort: "medium",
    });
    if (out instanceof Response) return out;
    return Response.json({ text: out.data, provider: out.provider, model: out.model });
  });
}
