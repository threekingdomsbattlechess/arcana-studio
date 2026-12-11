import { describe, expect, it } from "vitest";
import { buildCardFromFrame } from "./fromFrame";
import { createImage, createRect, solid } from "../document/factory";
import { cardSchema } from "../document/schema";
import { flattenLayers } from "../document/tree";
import type { GroupLayer, Layer, TextLayer } from "../document/types";
import { findArtZone } from "../ai/build";

const role = <T extends Layer>(l: T, r: Layer["role"]): T => ({ ...l, role: r });

describe("carte depuis un cadre", () => {
  it("cadre vectoriel : fenêtre transparente, zone d'illustration dessous, textes dans les zones", () => {
    const layers: Layer[] = [
      role(createRect({ x: 0, y: 0, width: 744, height: 1039, fill: solid("#222222") }), "outer"),
      role(createRect({ x: 50, y: 60, width: 644, height: 70, fill: solid("#F0E6D0") }), "title"),
      role(createRect({ x: 50, y: 140, width: 644, height: 450, fill: solid("#888888") }), "art"),
      role(createRect({ x: 50, y: 600, width: 644, height: 60, fill: solid("#F0E6D0") }), "type"),
      role(createRect({ x: 50, y: 670, width: 644, height: 300, fill: solid("#202020") }), "text"),
    ];
    const card = buildCardFromFrame({ widthMm: 63, heightMm: 88, cornerRadiusMm: 3, layers }, "Mon cadre");
    expect(cardSchema.safeParse(card).success).toBe(true);
    const top = card.faces[0]!.layers;
    expect(top[0]!.name).toBe("Zone d'illustration");
    expect(top[1]!.type).toBe("group");
    expect(top[1]!.name).toBe("Cadre : Mon cadre");
    // La zone d'illustration de premier niveau est celle sous le cadre, à l'emplacement de la fenêtre
    const zone = findArtZone(top)!;
    expect(zone.id).toBe(top[0]!.id);
    expect([zone.x, zone.y, zone.width, zone.height]).toEqual([50, 140, 644, 450]);
    // La fenêtre du cadre ne cache plus l'illustration
    const inner = (top[1] as GroupLayer).children.find((l) => l.role === "art") as { fill: { kind: string } };
    expect(inner.fill.kind).toBe("none");
    // Nouveaux identifiants (le cadre source n'est pas modifié)
    expect(flattenLayers(top).some((l) => layers.some((s) => s.id === l.id))).toBe(false);
    expect(layers[2]!.type === "rect" && layers[2]!.fill.kind).toBe("solid");
    const texts = top.filter((l): l is TextLayer => l.type === "text");
    const title = texts.find((t) => t.role === "title")!;
    expect(title.y).toBeGreaterThanOrEqual(60);
    expect(title.y + title.fontSize * 1.2).toBeLessThanOrEqual(130);
    expect(title.fill).toEqual(solid("#1A1A1A")); // fond clair → texte foncé
    const rules = texts.find((t) => t.role === "text")!;
    expect(rules.y).toBeGreaterThanOrEqual(670);
    expect(rules.fill).toEqual(solid("#FFFFFF")); // fond sombre → texte clair
    expect(texts.some((t) => t.role === "stats")).toBe(false); // pas de zone de statistiques dans ce cadre
    expect(card.metadata.fromFrame).toBe("1");
  });

  it("cadre en image : textes clairs cernés autour de la fenêtre", () => {
    const layers: Layer[] = [
      role(createRect({ x: 80, y: 120, width: 584, height: 420, fill: { kind: "none" } }), "art"),
      role({ ...createImage({ assetId: "a_cadre", x: 0, y: 0, width: 744, height: 1039 }), locked: true }, "outer"),
    ];
    const card = buildCardFromFrame({ widthMm: 63, heightMm: 88, cornerRadiusMm: 3, layers }, "Cadre doré");
    expect(cardSchema.safeParse(card).success).toBe(true);
    const top = card.faces[0]!.layers;
    const z = findArtZone(top)!;
    expect(z.id).toBe(top[0]!.id);
    expect([z.x, z.y, z.width, z.height]).toEqual([80, 120, 584, 420]);
    const texts = top.filter((l): l is TextLayer => l.type === "text");
    expect(texts.map((t) => t.role).sort()).toEqual(["stats", "text", "title", "type"]);
    for (const t of texts) {
      expect(t.fill).toEqual(solid("#FFFFFF"));
      expect(t.stroke.enabled).toBe(true);
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x + t.width).toBeLessThanOrEqual(744);
    }
    const title = texts.find((t) => t.role === "title")!;
    expect(title.y + title.fontSize).toBeLessThanOrEqual(120);
    const type = texts.find((t) => t.role === "type")!;
    expect(type.y).toBeGreaterThanOrEqual(540);
  });
});
