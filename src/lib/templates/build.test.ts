import { describe, expect, it } from "vitest";
import { buildTemplate, buildCardBack } from "./build";
import { CARD_TYPES } from "./cardTypes";
import { STYLES } from "./styles";
import { layerSchema } from "../document/schema";
import { flattenLayers } from "../document/tree";

describe("modèles", () => {
  it("propose 14 familles et 20 styles", () => {
    expect(CARD_TYPES).toHaveLength(14);
    expect(STYLES).toHaveLength(20);
    expect(new Set(STYLES.map((s) => s.id)).size).toBe(20);
  });

  it("chaque combinaison produit des calques valides, éditables et aux identifiants uniques", () => {
    for (const t of CARD_TYPES) {
      for (const s of STYLES) {
        const built = buildTemplate(t.id, s.id, 63, 88);
        const all = [...built.front, ...(built.back ?? [])];
        for (const l of all) {
          const r = layerSchema.safeParse(l);
          if (!r.success) throw new Error(`${t.id}/${s.id} : ${l.name} — ${r.error.message}`);
        }
        const ids = flattenLayers(all).map((l) => l.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(flattenLayers(built.front).some((l) => l.type === "text")).toBe(true);
      }
    }
  });

  it("champs selon la famille", () => {
    const names = (id: string) => flattenLayers(buildTemplate(id, "fantasy", 63, 88).front).map((l) => l.name);
    expect(names("creature")).toContain("Force / Endurance");
    expect(names("planeswalker")).toContain("Loyauté");
    expect(names("land")).not.toContain("Coût de mana");
    expect(names("saga")).toContain("Chapitre III");
    expect(buildTemplate("dfc", "manga", 63, 88).back).toBeDefined();
    expect(buildTemplate("creature", "manga", 63, 88).back).toBeUndefined();
  });

  it("les zones portent des rôles", () => {
    const roles = new Set(flattenLayers(buildTemplate("creature", "pastel", 63, 88).front).map((l) => l.role));
    for (const r of ["outer", "art", "title", "type", "text", "stats", "mana"]) expect(roles.has(r as never)).toBe(true);
  });

  it("dos de carte valide", () => {
    for (const l of buildCardBack("japon", 63, 88)) expect(layerSchema.safeParse(l).success).toBe(true);
  });
});
