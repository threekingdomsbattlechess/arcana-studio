/**
 * Adaptateur conversationnel compatible OpenAI (Chat Completions + json_schema).
 * Le modèle n'a pas de valeur par défaut : OPENAI_CHAT_MODEL doit être défini.
 */
import "server-only";
import type { ChatConfig } from "../config";
import { recordUsage } from "../usage";
import { AiProviderError, type StructuredProvider, type StructuredRequest } from "./types";

export class OpenAIChatProvider implements StructuredProvider {
  readonly name = "openai";
  readonly model: string;
  constructor(private cfg: ChatConfig) {
    this.model = cfg.model;
  }

  async generate(req: StructuredRequest): Promise<unknown> {
    const messages = [
      { role: "system", content: req.system },
      ...req.messages.map((m) => ({
        role: m.role,
        content: m.content.map((p) =>
          p.type === "text" ? { type: "text", text: p.text } : { type: "image_url", image_url: { url: `data:${p.mime};base64,${p.data}` } },
        ),
      })),
    ];
    let res: Response;
    try {
      res = await fetch(`${this.cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.cfg.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          messages,
          response_format: { type: "json_schema", json_schema: { name: req.task, strict: true, schema: req.schema } },
        }),
        signal: AbortSignal.timeout(180_000),
      });
    } catch (e) {
      throw new AiProviderError(`Fournisseur injoignable : ${e instanceof Error ? e.message : String(e)}`, "provider_error");
    }
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string };
      model?: string;
      usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
      choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[];
    } | null;
    if (!res.ok) throw new AiProviderError(`Erreur du fournisseur (${res.status}) : ${body?.error?.message ?? "réponse invalide"}`, "provider_error", res.status === 429 ? 429 : 502);
    if (body?.usage) {
      const cached = body.usage.prompt_tokens_details?.cached_tokens ?? 0;
      await recordUsage({
        provider: "openai",
        model: body.model || this.model,
        task: req.task,
        inputTokens: (body.usage.prompt_tokens ?? 0) - cached,
        cacheReadTokens: cached,
        outputTokens: body.usage.completion_tokens ?? 0,
      });
    }
    const choice = body?.choices?.[0];
    if (choice?.message?.refusal) throw new AiProviderError("Le modèle a refusé cette demande.", "refused", 422);
    if (choice?.finish_reason === "length") throw new AiProviderError("Réponse trop longue, interrompue par le fournisseur.", "invalid_output");
    try {
      return JSON.parse(choice?.message?.content ?? "");
    } catch {
      throw new AiProviderError("Réponse du modèle illisible (JSON attendu).", "invalid_output");
    }
  }
}
