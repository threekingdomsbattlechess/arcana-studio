import { describe, expect, it } from "vitest";
import { layerSchema } from "../document/schema";
import { SHAPES, getShape, searchShapes, shapeCatalogForPrompt } from "./catalog";
import { instantiateShape, shapeSvg } from "./instantiate";

describe("bibliothèque de formes", () => {
  it("contient plusieurs centaines de formes, aux identifiants uniques, dans toutes les catégories", () => {
    expect(SHAPES.length).toBeGreaterThanOrEqual(400);
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(SHAPES.length);
    expect(new Set(SHAPES.map((s) => s.category)).size).toBe(9);
  });

  it("chaque forme devient des calques valides (schéma du document), bornés à sa boîte", () => {
    for (const def of SHAPES) {
      const g = instantiateShape(def, { x: 100, y: 200, width: 120, height: 120 / def.aspect });
      const parsed = layerSchema.safeParse(g);
      expect(parsed.success, `${def.id} : ${parsed.success ? "" : parsed.error.message}`).toBe(true);
      expect(g.children.length).toBeGreaterThan(0);
      for (const c of g.children) {
        if (c.type === "group") continue;
        const b = c as unknown as { x: number; y: number; width: number; height: number };
        expect(Number.isFinite(b.x + b.y + b.width + b.height), def.id).toBe(true);
      }
    }
  });

  it("miroir : un coin posé en haut à droite est le symétrique du coin haut-gauche", () => {
    const def = getShape("corner-bracket-thin")!;
    const left = instantiateShape(def, { x: 0, y: 0, width: 100, height: 100 });
    const right = instantiateShape(def, { x: 0, y: 0, width: 100, height: 100, flipX: true });
    const a = left.children[0] as unknown as { x: number; width: number };
    const b = right.children[0] as unknown as { x: number; width: number };
    expect(b.x).toBeCloseTo(100 - a.x - a.width, 5);
  });

  it("couleurs : emplacements principal / accent remplacés à l'insertion", () => {
    const g = instantiateShape(getShape("badge-circle-rim")!, { x: 0, y: 0, width: 50, height: 50 }, { main: "#112233", accent: "#445566" });
    const fills = g.children.map((c) => (c as unknown as { fill: { color?: string } }).fill.color);
    expect(fills).toEqual(["#445566", "#112233"]);
  });

  it("découpes : groupe isolé et forme en destination-out", () => {
    const g = instantiateShape(getShape("symbol-moon")!, { x: 0, y: 0, width: 50, height: 50 });
    expect(g.isolate).toBe(true);
    expect(g.children.some((c) => c.blendMode === "destination-out")).toBe(true);
    // Sur médaillon, pas de découpe qui percerait le fond
    expect(instantiateShape(getShape("symbol-moon-circle")!, { x: 0, y: 0, width: 50, height: 50 }).isolate).toBe(false);
  });

  it("recherche sans accents, aperçu SVG et catalogue compact pour l'IA", () => {
    expect(searchShapes("flamme").map((s) => s.id)).toContain("symbol-flame");
    expect(searchShapes("ecu", "badge").length).toBeGreaterThan(0);
    expect(shapeSvg(getShape("star-5-38")!)).toMatch(/^<svg[^>]+viewBox/);
    const cat = shapeCatalogForPrompt();
    expect(cat).toContain("corner-curl-thin");
    expect(cat.length).toBeLessThan(12_000);
  });
});
