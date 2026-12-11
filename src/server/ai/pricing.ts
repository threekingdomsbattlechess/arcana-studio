/**
 * Tarifs publics des modèles (dollars US par million de jetons), utilisés pour
 * estimer le coût de chaque appel à partir des jetons RÉELLEMENT facturés que
 * renvoie l'API du fournisseur. Modèle inconnu → coût null (« tarif inconnu »),
 * jamais une valeur inventée. Tarifs vérifiés le 2026-12-11.
 */

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  /** Jetons d'image en entrée (OpenAI images), déjà exclus de inputTokens */
  imageInputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

interface ChatPrice {
  kind: "chat";
  input: number;
  output: number;
}
interface ImagePrice {
  kind: "image";
  textInput: number;
  imageInput: number;
  output: number;
}

/** Préfixe de l'identifiant de modèle → tarif. Le préfixe le plus long l'emporte. */
const PRICES: Record<string, ChatPrice | ImagePrice> = {
  "claude-fable-5-2": { kind: "chat", input: 8, output: 40 },
  "claude-mythos-5-2": { kind: "chat", input: 8, output: 40 },
  "claude-fable-5-1": { kind: "chat", input: 10, output: 50 },
  "claude-fable-5": { kind: "chat", input: 10, output: 50 },
  "claude-opus-5-5": { kind: "chat", input: 4, output: 20 },
  "claude-opus-5": { kind: "chat", input: 5, output: 25 },
  "claude-opus-4-8": { kind: "chat", input: 5, output: 25 },
  "claude-opus-4-7": { kind: "chat", input: 5, output: 25 },
  "claude-opus-4-6": { kind: "chat", input: 5, output: 25 },
  "claude-sonnet-5-5": { kind: "chat", input: 2, output: 10 },
  "claude-sonnet-5": { kind: "chat", input: 2, output: 10 },
  "claude-sonnet-4-6": { kind: "chat", input: 3, output: 15 },
  "claude-haiku-5-5": { kind: "chat", input: 0.1, output: 0.5 },
  "claude-haiku-4-5": { kind: "chat", input: 1, output: 5 },
  "gpt-image-2.5": { kind: "image", textInput: 5, imageInput: 8, output: 30 },
};

function priceFor(model: string): ChatPrice | ImagePrice | null {
  let best: string | null = null;
  for (const k of Object.keys(PRICES)) {
    // Variante datée (…-20261001) ou nommée (…-sunburst) ; « claude-opus-5-50 » n'est pas « claude-opus-5 ».
    const ok = model === k || (model.startsWith(`${k}-`) && /^(\d{8}|\d{4}-\d{2}-\d{2}|[a-z][a-z0-9.-]*)$/.test(model.slice(k.length + 1)));
    if (ok && (!best || k.length > best.length)) best = k;
  }
  return best ? PRICES[best]! : null;
}

export function hasPrice(model: string): boolean {
  return priceFor(model) !== null;
}

/** Coût estimé en dollars US, ou null si le tarif du modèle n'est pas connu. */
export function estimateCost(model: string, u: TokenUsage): number | null {
  const p = priceFor(model);
  if (!p) return null;
  const M = 1_000_000;
  if (p.kind === "chat") {
    // Lecture de cache : 0,1 × l'entrée ; écriture de cache (5 min) : 1,25 × l'entrée.
    return (u.inputTokens * p.input + (u.cacheReadTokens ?? 0) * p.input * 0.1 + (u.cacheWriteTokens ?? 0) * p.input * 1.25 + u.outputTokens * p.output) / M;
  }
  return (u.inputTokens * p.textInput + (u.imageInputTokens ?? 0) * p.imageInput + u.outputTokens * p.output) / M;
}
