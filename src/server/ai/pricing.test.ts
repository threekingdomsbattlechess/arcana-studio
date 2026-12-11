import { describe, expect, it } from "vitest";
import { estimateCost, hasPrice } from "./pricing";

describe("tarifs IA", () => {
  it("Claude Opus 5.5 : 4 $ / 20 $ par million, cache lu à 0,1×, écrit à 1,25×", () => {
    expect(estimateCost("claude-opus-5-5", { inputTokens: 1_000_000, outputTokens: 0 })).toBeCloseTo(4);
    expect(estimateCost("claude-opus-5-5", { inputTokens: 0, outputTokens: 1_000_000 })).toBeCloseTo(20);
    expect(estimateCost("claude-opus-5-5", { inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000 })).toBeCloseTo(0.4 + 5);
    expect(estimateCost("claude-opus-5-5", { inputTokens: 3000, outputTokens: 1500 })).toBeCloseTo(0.042);
  });
  it("préfixe le plus long : opus-5-5 n'est pas confondu avec opus-5, sonnet-5-5 avec sonnet-5", () => {
    expect(estimateCost("claude-opus-5", { inputTokens: 1_000_000, outputTokens: 0 })).toBeCloseTo(5);
    expect(estimateCost("claude-sonnet-5-5", { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBeCloseTo(12);
    expect(estimateCost("claude-opus-5-50", { inputTokens: 1, outputTokens: 1 })).toBeNull();
  });
  it("gpt-image-2.5 : texte 5 $, image en entrée 8 $, image en sortie 30 $ par million", () => {
    // 1024² qualité moyenne ≈ 1056 jetons de sortie → ≈ 0,032 $ ; texte du prompt négligeable
    expect(estimateCost("gpt-image-2.5", { inputTokens: 1_000_000, imageInputTokens: 1_000_000, outputTokens: 1_000_000 })).toBeCloseTo(43);
    expect(estimateCost("gpt-image-2.5-2026-10-01", { inputTokens: 0, outputTokens: 1_000_000 })).toBeCloseTo(30);
  });
  it("modèle inconnu : coût null, jamais inventé", () => {
    expect(estimateCost("gpt-4o", { inputTokens: 100, outputTokens: 100 })).toBeNull();
    expect(hasPrice("modele-maison")).toBe(false);
  });
});
