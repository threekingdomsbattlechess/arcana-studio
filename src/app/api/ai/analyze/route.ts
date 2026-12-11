import { ANALYSIS_JSON_SCHEMA, analysisSchema, analyzeRequestSchema } from "@/lib/ai/protocol";
import { handleAi, readBody } from "@/server/ai/http";
import { ANALYZE_SYSTEM } from "@/server/ai/prompts";
import { checkImage, structured } from "@/server/ai/tasks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Analyse d'une carte de référence (vision) → mise en page en coordonnées relatives. */
export function POST(req: Request) {
  return handleAi(req, "analyze", async () => {
    const body = await readBody(req, analyzeRequestSchema);
    checkImage(body.image, body.mime);
    const out = await structured(analysisSchema, {
      task: "card_analysis",
      system: ANALYZE_SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", mime: body.mime, data: body.image },
            { type: "text", text: body.note ? `Analyse cette carte. Précision de l'utilisateur : ${body.note}` : "Analyse cette carte." },
          ],
        },
      ],
      schema: ANALYSIS_JSON_SCHEMA,
      effort: "high",
    });
    if (out instanceof Response) return out;
    return Response.json({ analysis: out.data, provider: out.provider, model: out.model });
  });
}
