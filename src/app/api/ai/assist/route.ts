import { EDIT_PLAN_JSON_SCHEMA, assistRequestSchema, editPlanSchema } from "@/lib/ai/protocol";
import { handleAi, readBody } from "@/server/ai/http";
import { EDIT_SYSTEM } from "@/server/ai/prompts";
import { structured } from "@/server/ai/tasks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Système A : la demande devient une liste d'opérations structurées (non appliquées). */
export function POST(req: Request) {
  return handleAi(req, "assist", async () => {
    const body = await readBody(req, assistRequestSchema);
    const messages = [
      ...body.history.map((t) => ({ role: t.role, content: [{ type: "text" as const, text: t.text }] })),
      {
        role: "user" as const,
        content: [
          { type: "text" as const, text: `Structure actuelle de la face (JSON) :\n${body.context}` },
          { type: "text" as const, text: `Calques sélectionnés : ${body.selection.length ? body.selection.join(", ") : "aucun"}` },
          { type: "text" as const, text: `Demande : ${body.instruction}` },
        ],
      },
    ];
    const out = await structured(editPlanSchema, { task: "edit_plan", system: EDIT_SYSTEM, messages, schema: EDIT_PLAN_JSON_SCHEMA, effort: "medium" });
    if (out instanceof Response) return out;
    return Response.json({ plan: out.data, provider: out.provider, model: out.model });
  });
}
