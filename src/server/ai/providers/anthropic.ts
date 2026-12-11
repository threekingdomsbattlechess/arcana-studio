/**
 * Adaptateur Claude (Anthropic) : sortie structurée via `output_config.format`.
 * Clé lue par le serveur uniquement (ANTHROPIC_API_KEY), jamais exposée.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ChatConfig } from "../config";
import { recordUsage } from "../usage";
import { AiProviderError, type StructuredProvider, type StructuredRequest } from "./types";

type ImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export class AnthropicProvider implements StructuredProvider {
  readonly name = "anthropic";
  readonly model: string;
  private client: Anthropic;
  private fallbacks: "default" | "off";

  constructor(cfg: ChatConfig) {
    this.model = cfg.model;
    this.fallbacks = cfg.fallbacks;
    this.client = new Anthropic({
      ...(cfg.apiKey ? { apiKey: cfg.apiKey } : {}),
      ...(cfg.baseUrl ? { baseURL: cfg.baseUrl } : {}),
      // Clé rattachée à l'organisation : chaque requête doit nommer son workspace.
      ...(cfg.workspaceId ? { defaultHeaders: { "anthropic-workspace-id": cfg.workspaceId } } : {}),
      maxRetries: 2,
      timeout: 180_000,
    });
  }

  async generate(req: StructuredRequest): Promise<unknown> {
    const messages: Anthropic.Beta.BetaMessageParam[] = req.messages.map((m) => ({
      role: m.role,
      content: m.content.map((p) =>
        p.type === "text"
          ? { type: "text" as const, text: p.text }
          : { type: "image" as const, source: { type: "base64" as const, media_type: p.mime as ImageMime, data: p.data } },
      ),
    }));
    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: req.maxTokens ?? 16000,
        system: req.system,
        messages,
        output_config: { effort: req.effort, format: { type: "json_schema", schema: req.schema } },
        ...(this.fallbacks === "default" ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new AiProviderError("Clé Anthropic refusée (ANTHROPIC_API_KEY).", "provider_error", 502);
      if (e instanceof Anthropic.RateLimitError) throw new AiProviderError("Limite de requêtes du fournisseur atteinte, réessayez dans un instant.", "provider_error", 429);
      if (e instanceof Anthropic.BadRequestError && /anthropic-workspace-id|scoped to a workspace/i.test(e.message)) {
        throw new AiProviderError(
          "Votre clé Anthropic est rattachée à l'organisation et non à un workspace : renseignez ANTHROPIC_WORKSPACE_ID (identifiant wrkspc_… visible dans la console Claude, Paramètres → Workspaces) ou utilisez une clé créée dans un workspace.",
          "provider_error",
          502,
        );
      }
      if (e instanceof Anthropic.BadRequestError) throw new AiProviderError(`Requête refusée par le fournisseur : ${e.message}`, "provider_error", 502);
      if (e instanceof Anthropic.APIError) throw new AiProviderError(`Erreur du fournisseur (${e.status ?? "réseau"}) : ${e.message}`, "provider_error", 502);
      throw new AiProviderError(`Fournisseur injoignable : ${e instanceof Error ? e.message : String(e)}`, "provider_error", 502);
    }
    // Jetons réellement facturés (y compris si la réponse est ensuite rejetée).
    await recordUsage({
      provider: "anthropic",
      model: response.model || this.model,
      task: req.task,
      inputTokens: response.usage?.input_tokens ?? 0,
      outputTokens: response.usage?.output_tokens ?? 0,
      cacheReadTokens: response.usage?.cache_read_input_tokens ?? 0,
      cacheWriteTokens: response.usage?.cache_creation_input_tokens ?? 0,
    });
    if (response.stop_reason === "refusal") {
      throw new AiProviderError("Le modèle a refusé cette demande.", "refused", 422);
    }
    if (response.stop_reason === "max_tokens") {
      throw new AiProviderError("Réponse trop longue, interrompue par le fournisseur. Simplifiez la demande.", "invalid_output", 502);
    }
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    try {
      return JSON.parse(text);
    } catch {
      throw new AiProviderError("Réponse du modèle illisible (JSON attendu).", "invalid_output", 502);
    }
  }
}
