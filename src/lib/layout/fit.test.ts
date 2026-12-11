import { describe, expect, it } from "vitest";
import { buildCardFromPlan } from "../ai/build";
import { createPlanSchema } from "../ai/protocol";
import { flattenLayers } from "../document/tree";
import type { Layer, TextLayer } from "../document/types";
import { mmToDoc } from "../geometry/units";
import { approxMeasure, fixFaceLayout } from "./fit";

const W = mmToDoc(63), H = mmToDoc(88);
// Le plan du premier test réel en production (titre et textes trop longs, ornements mal placés).
const plan = createPlanSchema.parse({
  reply: "",
  typeId: "creature",
  styleId: "fantasy",
  title: "Golem d'Essai Prismatique",
  manaCost: "3✦",
  typeLine: "Créature — Golem Artificier",
  rules: "Vol, vigilance, piétinement\nQuand le Golem d'Essai Prismatique arrive en jeu, piochez une carte.\n1✦ : Ajoutez un mana d'une couleur de votre choix.\nAu début de votre étape de fin, le Golem d'Essai Prismatique gagne +1/+1 jusqu'à la fin du tour.",
  flavor: "« Chaque rouage a été testé deux fois. C'est le troisième qui nous inquiète. » — Carnet de l'atelier d'essai",
  stats: "4/4",
  colorOverrides: [],
  extraLayersJson: [
    JSON.stringify({ type: "text", name: "Tampon PROTOTYPE", text: "PROTOTYPE", x: W * 0.62, y: H * 0.13, width: W * 0.5, fontSize: 70, rotation: -8 }),
    JSON.stringify({ type: "polygon", name: "Pastille", sides: 6, x: W * 0.12, y: H * 0.9, width: 60, height: 60 }),
  ],
  ornaments: [
    { shapeId: "corner-curl-thin", x: -0.03, y: -0.02, width: 0.12, height: 0.09, rotation: 0, mirror: "none", color: "", accent: "" },
    { shapeId: "corner-curl-thin", x: 0.9, y: 0.02, width: 0.08, height: 0.06, rotation: 0, mirror: "x", color: "", accent: "" },
    { shapeId: "inexistant-42", x: 0.5, y: 0.5, width: 0.1, height: 0.1, rotation: 0, mirror: "none", color: "", accent: "" },
  ],
  illustrationPrompt: "",
});

const textsOf = (layers: Layer[]) => flattenLayers(layers).filter((l): l is TextLayer => l.type === "text");
const byRole = (layers: Layer[], role: string) => textsOf(layers).find((t) => t.role === role)!;
const zone = (layers: Layer[], role: string) => flattenLayers(layers).find((l) => l.role === role && l.type !== "text" && l.type !== "group") as unknown as { x: number; y: number; width: number; height: number };

describe("vérification de la mise en page", () => {
  const built = buildCardFromPlan(plan, 63, 88);
  const before = built.card.faces[0]!.layers;
  const r = fixFaceLayout(before, W, H, approxMeasure);

  it("les identifiants de formes inconnus sont signalés, les autres deviennent des calques", () => {
    expect(built.unknownShapes).toEqual(["inexistant-42"]);
    expect(before.find((l) => l.name === "Ornements du catalogue")?.type).toBe("group");
  });

  it("le titre long tient sur une ligne dans son bandeau", () => {
    const t0 = byRole(before, "title");
    const t = byRole(r.layers, "title");
    expect(approxMeasure(t0)).toBeGreaterThan(t0.fontSize * t0.lineHeight * 1.5); // débordait
    expect(approxMeasure(t)).toBeLessThanOrEqual(t.fontSize * t.lineHeight * 1.08 + t.padding * 2);
    const z = zone(r.layers, "title");
    expect(t.y + approxMeasure(t)).toBeLessThanOrEqual(z.y + z.height);
    expect(r.fixes.join(" ")).toMatch(/titre réduit/);
  });

  it("capacités et ambiance tiennent dans la zone de texte, sans chevauchement ni sous la zone de statistiques", () => {
    const rules = byRole(r.layers, "text");
    const flavor = byRole(r.layers, "flavor");
    const tz = zone(r.layers, "text");
    const sz = zone(r.layers, "stats");
    expect(rules.y + approxMeasure(rules)).toBeLessThanOrEqual(flavor.y + 0.5);
    expect(flavor.y + approxMeasure(flavor)).toBeLessThanOrEqual(Math.min(tz.y + tz.height, sz.y) + 0.5);
    expect(rules.fontSize).toBeLessThan(byRole(before, "text").fontSize);
  });

  it("les ornements sortent des bords ou masquent un texte : ramenés dans les marges ou retirés", () => {
    const names = (layers: Layer[], group: string) => ((layers.find((l) => l.name === group) as { children?: Layer[] })?.children ?? []).map((c) => c.name);
    expect(names(before, "Ornements IA")).toContain("Pastille");
    expect(names(r.layers, "Ornements IA")).not.toContain("Pastille"); // cachait le numéro de collection
    for (const l of flattenLayers(r.layers.filter((g) => g.name === "Ornements du catalogue"))) {
      if (l.type === "group") continue;
      const b = l as unknown as { x: number; y: number; width: number };
      expect(b.x).toBeGreaterThanOrEqual(W * 0.025 - 0.5);
      expect(b.y).toBeGreaterThanOrEqual(W * 0.025 - 0.5);
      expect(b.x + b.width).toBeLessThanOrEqual(W - W * 0.025 + 0.5);
    }
    expect(r.fixes.join(" ")).toMatch(/retiré : il masquait/);
  });

  it("le texte décoratif ajouté est ramené dans la carte", () => {
    const stamp = textsOf(r.layers).find((t) => t.name === "Tampon PROTOTYPE")!;
    expect(stamp.x + stamp.width).toBeLessThanOrEqual(W);
  });

  it("une carte déjà correcte n'est pas modifiée", () => {
    const again = fixFaceLayout(r.layers, W, H, approxMeasure);
    expect(again.fixes).toEqual([]);
    expect(again.layers).toEqual(r.layers);
  });

  it("le document d'origine n'est pas modifié (copie)", () => {
    expect(byRole(before, "title").fontSize).toBeGreaterThan(byRole(r.layers, "title").fontSize);
  });
});
