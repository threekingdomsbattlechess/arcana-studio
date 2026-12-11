import { imageGenerateRequestSchema, type ImageResponse } from "@/lib/ai/protocol";
import { handleAi, readBody } from "@/server/ai/http";
import { imagePrompt } from "@/server/ai/prompts";
import { checkImage, imageProviderOr503 } from "@/server/ai/tasks";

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
    const prompt = imagePrompt(body);
    const images = await provider.generate({
      prompt,
      size: body.size,
      count: body.count,
      transparent: body.transparent,
      reference: body.reference ? { data: body.reference.image, mime: body.reference.mime } : null,
    });
    return Response.json({ images, provider: provider.name, model: provider.model, prompt } satisfies ImageResponse);
  });
}
