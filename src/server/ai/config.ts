/**
 * Configuration IA lue côté serveur uniquement (variables d'environnement).
 * Aucune clé n'est jamais transmise au navigateur : seules les capacités
 * (disponible ou non, fournisseur, modèle) le sont.
 */
import "server-only";
import type { AiCapability, AiStatus } from "@/lib/ai/protocol";

export type ChatProviderId = "anthropic" | "openai";
export type ImageProviderId = "openai";

export const DEFAULTS = {
  anthropicModel: "claude-opus-5-5",
  openaiBaseUrl: "https://api.openai.com/v1",
  openaiImageModel: "gpt-image-2.5-sunburst",
  openaiImageQuality: "medium",
  rateLimitPerMinute: 20,
} as const;

const env = (k: string): string | undefined => {
  const v = process.env[k];
  return v && v.trim() ? v.trim() : undefined;
};

export interface ChatConfig {
  provider: ChatProviderId;
  model: string;
  apiKey: string | undefined;
  baseUrl: string | undefined;
  /** Repli côté serveur en cas de refus (Anthropic) : "default" ou "off" */
  fallbacks: "default" | "off";
  /** Workspace Anthropic (en-tête anthropic-workspace-id), requis pour une clé rattachée à l'organisation */
  workspaceId?: string;
}

export interface ImageConfig {
  provider: ImageProviderId;
  model: string;
  apiKey: string;
  baseUrl: string;
  quality: string;
}

export function chatConfig(): ChatConfig | { error: string } {
  const wanted = env("AI_CHAT_PROVIDER")?.toLowerCase();
  if (wanted && wanted !== "anthropic" && wanted !== "openai") {
    return { error: `AI_CHAT_PROVIDER="${wanted}" n'est pas pris en charge (valeurs : anthropic, openai).` };
  }
  const anthropicKey = env("ANTHROPIC_API_KEY") ?? env("ANTHROPIC_AUTH_TOKEN");
  if (wanted === "anthropic" || (!wanted && anthropicKey)) {
    // Avec AI_CHAT_PROVIDER=anthropic explicite, le SDK peut aussi utiliser un profil `ant auth login`.
    return {
      provider: "anthropic",
      model: env("ANTHROPIC_MODEL") ?? DEFAULTS.anthropicModel,
      apiKey: anthropicKey,
      baseUrl: env("ANTHROPIC_BASE_URL"),
      fallbacks: env("ANTHROPIC_FALLBACKS") === "off" ? "off" : "default",
      workspaceId: env("ANTHROPIC_WORKSPACE_ID"),
    };
  }
  const openaiKey = env("OPENAI_API_KEY");
  const openaiChatModel = env("OPENAI_CHAT_MODEL");
  if (wanted === "openai" || (!wanted && openaiKey && openaiChatModel)) {
    if (!openaiKey) return { error: "AI_CHAT_PROVIDER=openai mais OPENAI_API_KEY est vide." };
    if (!openaiChatModel) return { error: "AI_CHAT_PROVIDER=openai : indiquez le modèle dans OPENAI_CHAT_MODEL." };
    return { provider: "openai", model: openaiChatModel, apiKey: openaiKey, baseUrl: env("OPENAI_BASE_URL") ?? DEFAULTS.openaiBaseUrl, fallbacks: "off" };
  }
  return { error: "Aucun modèle conversationnel configuré : définissez ANTHROPIC_API_KEY (ou AI_CHAT_PROVIDER=openai avec OPENAI_API_KEY et OPENAI_CHAT_MODEL) dans .env.local." };
}

export function imageConfig(): ImageConfig | { error: string } {
  const wanted = env("AI_IMAGE_PROVIDER")?.toLowerCase();
  if (wanted === "none") return { error: "La génération d'images est désactivée (AI_IMAGE_PROVIDER=none)." };
  if (wanted && wanted !== "openai") return { error: `AI_IMAGE_PROVIDER="${wanted}" n'est pas pris en charge (valeur : openai).` };
  const key = env("OPENAI_API_KEY");
  if (!key) return { error: "Aucun générateur d'images configuré : définissez OPENAI_API_KEY dans .env.local." };
  return {
    provider: "openai",
    model: env("OPENAI_IMAGE_MODEL") ?? DEFAULTS.openaiImageModel,
    apiKey: key,
    baseUrl: env("OPENAI_BASE_URL") ?? DEFAULTS.openaiBaseUrl,
    quality: env("OPENAI_IMAGE_QUALITY") ?? DEFAULTS.openaiImageQuality,
  };
}

export function accessCode(): string | undefined {
  return env("AI_ACCESS_CODE");
}

export function rateLimitPerMinute(): number {
  const n = Number(env("AI_RATE_LIMIT_PER_MINUTE"));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULTS.rateLimitPerMinute;
}

const cap = (c: { provider: string; model: string } | { error: string }): AiCapability =>
  "error" in c
    ? { available: false, provider: null, model: null, reason: c.error }
    : { available: true, provider: c.provider, model: c.model, reason: null };

export function aiStatus(): AiStatus {
  const chat = cap(chatConfig());
  const image = cap(imageConfig());
  return {
    chat,
    vision: chat,
    imageGeneration: image,
    imageEdit: image,
    accessCodeRequired: !!accessCode(),
  };
}
