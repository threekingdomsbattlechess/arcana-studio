import { imageEditRequestSchema, type ImageResponse } from "@/lib/ai/protocol";
import { RequestError, handleAi, readBody } from "@/server/ai/http";
import { editPrompt } from "@/server/ai/prompts";
import { checkImage, imageProviderOr503 } from "@/server/ai/tasks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Système B : retouche (zone sélectionnée = masque), suppression du fond, netteté, style. */
export function POST(req: Request) {
  return handleAi(req, "image.edit", async () => {
    const body = await readBody(req, imageEditRequestSchema);
    checkImage(body.image, "image/png");
    if (body.mask) checkImage(body.mask, "image/png", "Masque");
    if ((body.mode === "edit" || body.mode === "style") && !body.instruction.trim()) {
      throw new RequestError("Décrivez la retouche souhaitée.");
    }
    const provider = imageProviderOr503();
    if (provider instanceof Response) return provider;
    const { prompt, transparent } = editPrompt(body.mode, body.instruction.trim());
    const images = await provider.edit({
      prompt,
      transparent,
      image: { data: body.image, mime: "image/png" },
      mask: body.mask ? { data: body.mask, mime: "image/png" } : null,
    });
    return Response.json({ images, provider: provider.name, model: provider.model, prompt } satisfies ImageResponse);
  });
}
