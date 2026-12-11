import "server-only";

export type ContentPart = { type: "text"; text: string } | { type: "image"; mime: string; data: string };

export interface StructuredRequest {
  /** Nom court de la tâche (journalisation, nom du schéma) */
  task: string;
  system: string;
  messages: { role: "user" | "assistant"; content: ContentPart[] }[];
  /** Schéma JSON de la sortie attendue */
  schema: Record<string, unknown>;
  effort: "low" | "medium" | "high";
  maxTokens?: number;
}

/** Modèle conversationnel capable de produire une sortie JSON structurée. */
export interface StructuredProvider {
  readonly name: string;
  readonly model: string;
  generate(req: StructuredRequest): Promise<unknown>;
}

export interface ImageGenOptions {
  prompt: string;
  size: string;
  count: number;
  transparent: boolean;
  /** Image de référence (PNG/JPEG/WebP base64) */
  reference?: { data: string; mime: string } | null;
}

export interface ImageEditOptions {
  prompt: string;
  image: { data: string; mime: string };
  /** PNG de même taille ; zones transparentes = zones à modifier */
  mask?: { data: string; mime: string } | null;
  transparent: boolean;
}

export interface ImageProvider {
  readonly name: string;
  readonly model: string;
  generate(opts: ImageGenOptions): Promise<{ data: string; mime: string }[]>;
  edit(opts: ImageEditOptions): Promise<{ data: string; mime: string }[]>;
}

export type ProviderErrorCode = "provider_error" | "refused" | "invalid_output";

export class AiProviderError extends Error {
  constructor(
    message: string,
    public readonly code: ProviderErrorCode,
    public readonly status = 502,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}
