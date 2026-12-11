import { describe, expect, it } from "vitest";
import { createRect, createText, solid } from "../document/factory";
import type { FramePayload } from "../library/types";
import {
  canonicalFrame,
  colorFamily,
  dominantColors,
  earnedBadges,
  fingerprintSimilarity,
  frameFingerprint,
  milestonesReached,
  publicFrameName,
  usernameError,
  voteProgress,
} from "./rules";

const frame = (layers: FramePayload["layers"] = [createRect({ x: 0, y: 0, width: 744, height: 1039, fill: solid("#111111") }), createRect({ x: 40, y: 120, width: 660, height: 420, fill: solid("#F5A3C7") })]): FramePayload => ({
  widthMm: 63,
  heightMm: 88,
  cornerRadiusMm: 3,
  layers,
  assets: {},
  assetData: {},
});

describe("noms publics des cadres validés", () => {
  it("suit exactement la règle Pseudo, Pseudo+01, Pseudo+02…", () => {
    const names = Array.from({ length: 11 }, (_, i) => publicFrameName("Sakura", i));
    expect(names).toEqual(["Sakura", "Sakura+01", "Sakura+02", "Sakura+03", "Sakura+04", "Sakura+05", "Sakura+06", "Sakura+07", "Sakura+08", "Sakura+09", "Sakura+10"]);
    expect(publicFrameName("Sakura", 100)).toBe("Sakura+100");
    expect(() => publicFrameName("Sakura", -1)).toThrow();
  });
  it("interdit le « + » dans les pseudonymes (aucune collision possible avec un nom numéroté)", () => {
    expect(usernameError("Sakura+01")).not.toBeNull();
    expect(usernameError("ab")).not.toBeNull();
    expect(usernameError("Éloïse_42")).toBeNull();
  });
});

describe("progression des votes", () => {
  it("affiche la progression vers 20 votes positifs", () => {
    expect(voteProgress(15)).toMatchObject({ percent: 75, remaining: 5, reached: false, message: "Encore 5 votes positifs pour atteindre la validation." });
    expect(voteProgress(19)).toMatchObject({ remaining: 1, reached: false, message: "Encore 1 vote positif pour atteindre la validation." });
    expect(voteProgress(20)).toMatchObject({ percent: 100, remaining: 0, reached: true });
    expect(voteProgress(23).percent).toBe(100);
  });
  it("liste les paliers de notification atteints", () => {
    expect(milestonesReached(4)).toEqual([]);
    expect(milestonesReached(19)).toEqual([5, 10, 15, 19]);
    expect(milestonesReached(20)).toEqual([5, 10, 15, 19, 20]);
  });
  it("attribue les distinctions", () => {
    expect(earnedBadges(0)).toEqual([]);
    expect(earnedBadges(6).map((b) => b.label)).toEqual(["Premier cadre validé", "5 cadres validés"]);
  });
});

describe("similarité et contenu canonique", () => {
  it("deux copies identiques ont le même contenu canonique, même avec d'autres identifiants", () => {
    const a = frame();
    const b = structuredClone(a);
    b.layers = b.layers.map((l) => ({ ...l, id: `${l.id}-copie`, name: "renommé" }));
    expect(canonicalFrame(a)).toBe(canonicalFrame(b));
    expect(fingerprintSimilarity(frameFingerprint(a), frameFingerprint(b))).toBe(1);
  });
  it("une modification significative fait baisser la similarité", () => {
    const a = frame();
    const b = frame([...a.layers.map((l) => ({ ...l })), createText({ x: 40, y: 40, width: 300, height: 60, text: "Ornements" })]);
    (b.layers[1] as { fill: unknown }).fill = solid("#2266FF");
    const sim = fingerprintSimilarity(frameFingerprint(a), frameFingerprint(b));
    expect(sim).toBeLessThan(0.9);
    expect(canonicalFrame(a)).not.toBe(canonicalFrame(b));
  });
  it("détecte les couleurs dominantes et leurs familles", () => {
    expect(colorFamily("#111111")).toBe("noir");
    expect(colorFamily("#F5A3C7")).toBe("rose");
    expect(colorFamily("#2266FF")).toBe("bleu");
    const d = dominantColors(frame());
    expect(d.colors[0]).toBe("#111111");
    expect(d.families).toContain("noir");
    expect(d.families).toContain("rose");
  });
});
