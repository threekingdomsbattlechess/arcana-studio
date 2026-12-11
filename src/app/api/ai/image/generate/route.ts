import { IMAGE_PROMPT_JSON_SCHEMA, imageGenerateRequestSchema, imagePromptPlanSchema, type ImageResponse } from "@/lib/ai/protocol";
import { handleAi, readBody } from "@/server/ai/http";
import { IMAGE_PROMPT_SYSTEM, imagePrompt } from "@/server/ai/prompts";
import { getChatProvider } from "@/server/ai/providers";
import { checkImage, imageProviderOr503, structured } from "@/server/ai/tasks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Système B : génération d'illustrations, ornements, textures, fonds. */
export function POST(req: Request) {
  return handleAi(req, "image.generate", async () => {
    const body = await readBody(req, imageGenerateRequestSchema);
    if (body.reference) checkImage(body.reference.image, body.reference.mime, "Image de référence");
    const provider = imageProviderOr503();
    if (provider instanceof Response) return provider;
    let prompt = imagePrompt(body);
    let promptModel: string | null = null;
    // Orchestration : si demandé et disponible, Claude rédige le prompt final, OpenAI dessine.
    if (body.refine && !("error" in getChatProvider())) {
      const r = await structured(imagePromptPlanSchema, {
        task: "image_prompt",
        system: IMAGE_PROMPT_SYSTEM,
        messages: [{ role: "user", content: [{ type: "text", text: `Demande et réglages : ${prompt}` }] }],
        schema: IMAGE_PROMPT_JSON_SCHEMA,
        effort: "low",
        maxTokens: 4000,
      });
      if (!(r instanceof Response)) {
        prompt = r.data.refinedPrompt;
        promptModel = r.model;
      }
    }
    const images = await provider.generate({
      prompt,
      size: body.size,
      count: body.count,
      transparent: body.transparent,
      reference: body.reference ? { data: body.reference.image, mime: body.reference.mime } : null,
    });
    return Response.json({ images, provider: provider.name, model: provider.model, prompt, promptModel } satisfies ImageResponse);
  });
}
