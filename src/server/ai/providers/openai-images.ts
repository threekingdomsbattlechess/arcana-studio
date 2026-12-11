/**
 * Adaptateur images compatible OpenAI (/images/generations et /images/edits).
 * Les images reviennent en base64 ; rien n'est simulé : en cas d'erreur du
 * fournisseur, l'erreur est remontée telle quelle à l'utilisateur.
 */
import "server-only";
import type { ImageConfig } from "../config";
import { recordUsage } from "../usage";
import { AiProviderError, type ImageEditOptions, type ImageGenOptions, type ImageProvider } from "./types";

interface ImagesBody {
  error?: { message?: string };
  data?: { b64_json?: string }[];
  output_format?: string;
  usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { text_tokens?: number; image_tokens?: number } };
}

function toBlob(data: string, mime: string): Blob {
  return new Blob([Buffer.from(data, "base64")], { type: mime });
}

export class OpenAIImageProvider implements ImageProvider {
  readonly name = "openai";
  readonly model: string;
  constructor(private cfg: ImageConfig) {
    this.model = cfg.model;
  }

  private async call(task: string, path: string, init: RequestInit): Promise<{ data: string; mime: string }[]> {
    let res: Response;
    try {
      res = await fetch(`${this.cfg.baseUrl}${path}`, {
        ...init,
        headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${this.cfg.apiKey}` },
        signal: AbortSignal.timeout(300_000),
      });
    } catch (e) {
      throw new AiProviderError(`Générateur d'images injoignable : ${e instanceof Error ? e.message : String(e)}`, "provider_error");
    }
    const body = (await res.json().catch(() => null)) as ImagesBody | null;
    if (!res.ok) {
      const msg = body?.error?.message ?? "réponse invalide";
      throw new AiProviderError(`Erreur du générateur d'images (${res.status}) : ${msg}`, res.status === 400 && /safety|moderation/i.test(msg) ? "refused" : "provider_error", res.status === 429 ? 429 : 502);
    }
    const images0 = body?.data?.length ?? 0;
    if (body?.usage) {
      const d = body.usage.input_tokens_details;
      await recordUsage({
        provider: "openai",
        model: this.model,
        task,
        inputTokens: d ? (d.text_tokens ?? 0) : (body.usage.input_tokens ?? 0),
        imageInputTokens: d?.image_tokens ?? 0,
        outputTokens: body.usage.output_tokens ?? 0,
        images: images0,
      });
    }
    const fmt = body?.output_format ?? "png";
    const images = (body?.data ?? []).map((d) => d.b64_json).filter((d): d is string => typeof d === "string" && d.length > 0);
    if (images.length === 0) throw new AiProviderError("Le générateur n'a renvoyé aucune image.", "invalid_output");
    return images.map((data) => ({ data, mime: `image/${fmt === "jpeg" ? "jpeg" : fmt}` }));
  }

  generate(opts: ImageGenOptions) {
    if (opts.reference) {
      // Image de référence : on passe par l'édition, qui accepte des images d'entrée.
      const form = new FormData();
      form.append("model", this.model);
      form.append("prompt", opts.prompt);
      form.append("n", String(opts.count));
      form.append("size", opts.size);
      form.append("quality", this.cfg.quality);
      form.append("output_format", "png");
      if (opts.transparent) form.append("background", "transparent");
      form.append("image[]", toBlob(opts.reference.data, opts.reference.mime), `reference.${opts.reference.mime.split("/")[1]}`);
      return this.call("image.generate", "/images/edits", { method: "POST", body: form });
    }
    return this.call("image.generate", "/images/generations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        prompt: opts.prompt,
        n: opts.count,
        size: opts.size,
        quality: this.cfg.quality,
        output_format: "png",
        background: opts.transparent ? "transparent" : "auto",
      }),
    });
  }

  edit(opts: ImageEditOptions) {
    const form = new FormData();
    form.append("model", this.model);
    form.append("prompt", opts.prompt);
    form.append("n", "1");
    form.append("size", "auto");
    form.append("quality", this.cfg.quality);
    form.append("output_format", "png");
    if (opts.transparent) form.append("background", "transparent");
    form.append("image[]", toBlob(opts.image.data, opts.image.mime), "image.png");
    if (opts.mask) form.append("mask", toBlob(opts.mask.data, opts.mask.mime), "mask.png");
    return this.call("image.edit", "/images/edits", { method: "POST", body: form });
  }
}
