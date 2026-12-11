import "server-only";
import { chatConfig, imageConfig } from "../config";
import { AnthropicProvider } from "./anthropic";
import { OpenAIChatProvider } from "./openai-chat";
import { OpenAIImageProvider } from "./openai-images";
import type { ImageProvider, StructuredProvider } from "./types";

/** Renvoie le modèle conversationnel configuré, ou le message expliquant quoi configurer. */
export function getChatProvider(): StructuredProvider | { error: string } {
  const cfg = chatConfig();
  if ("error" in cfg) return cfg;
  return cfg.provider === "anthropic" ? new AnthropicProvider(cfg) : new OpenAIChatProvider(cfg);
}

export function getImageProvider(): ImageProvider | { error: string } {
  const cfg = imageConfig();
  if ("error" in cfg) return cfg;
  return new OpenAIImageProvider(cfg);
}
