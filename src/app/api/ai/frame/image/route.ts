import { FRAME_ART_BRIEF_JSON_SCHEMA, frameArtBriefSchema, frameImageRequestSchema, type FrameImageProposal, type FrameImageResponse } from "@/lib/ai/protocol";
import { handleAi, readBody } from "@/server/ai/http";
import { frameArtBriefSystem } from "@/server/ai/prompts";
import { imageProviderOr503, structured } from "@/server/ai/tasks";
import { cutWindow, sanitizeWindow } from "@/server/ai/frame-image";
import { AiProviderError } from "@/server/ai/providers/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Cadres en image : le modèle conversationnel (Claude) conçoit la mise en page et
 * rédige un brief par proposition, puis le générateur d'images (OpenAI) dessine
 * chaque cadre. La fenêtre d'illustration est ensuite découpée en transparence.
 */
export function POST(req: Request) {
  return handleAi(req, "frame.image", async () => {
    const body = await readBody(req, frameImageRequestSchema);
    const images = imageProviderOr503();
    if (images instanceof Response) return images;
    const brief = await structured(frameArtBriefSchema, {
      task: "frame_brief",
      system: frameArtBriefSystem(body.widthMm, body.heightMm, body.count),
      messages: [{ role: "user", content: [{ type: "text", text: body.instruction }] }],
      schema: FRAME_ART_BRIEF_JSON_SCHEMA,
      effort: "medium",
    });
    if (brief instanceof Response) return brief;
    const proposals = brief.data.proposals.slice(0, body.count);
    const size = body.widthMm / body.heightMm > 1.2 ? "1536x1024" : body.widthMm / body.heightMm < 0.85 ? "1024x1536" : "1024x1024";
    // Les dessins sont lancés en parallèle ; un échec n'annule pas les autres propositions.
    const results = await Promise.allSettled(proposals.map((p) => images.generate({ prompt: p.imagePrompt, size, count: 1, transparent: true, reference: null })));
    const out: FrameImageProposal[] = proposals.map((p, i) => {
      const r = results[i]!;
      if (r.status === "rejected") return { ...p, image: null, error: r.reason instanceof Error ? r.reason.message : String(r.reason) };
      let img = r.value[0]!;
      const win = sanitizeWindow(p.artWindow);
      if (body.cutArtWindow && win && img.mime === "image/png") img = { ...img, data: cutWindow(img.data, win) };
      return { ...p, artWindow: win ?? p.artWindow, image: img, error: null };
    });
    if (out.every((p) => !p.image)) {
      const first = results.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;
      if (first instanceof AiProviderError) throw first;
      throw new AiProviderError(out[0]?.error ?? "Aucun cadre n'a pu être dessiné.", "provider_error");
    }
    return Response.json({ reply: brief.data.reply, proposals: out, briefModel: brief.model, imageModel: images.model } satisfies FrameImageResponse);
  });
}
