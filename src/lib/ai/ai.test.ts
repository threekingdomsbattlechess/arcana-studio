import { describe, expect, it } from "vitest";
import { buildTemplate } from "../templates/build";
import { createCard, createProject, createRect, createImage } from "../document/factory";
import { flattenLayers } from "../document/tree";
import type { Project } from "../document/types";
import { buildFaceContext, serializeFaceContext } from "./context";
import { AiProposalError, completeLayer, diffFaces, dryRun, toOperations } from "./convert";
import { analysisToLayers, buildCardFromPlan, coverCrop, manaTokens, textPlanOperations } from "./build";
import { analysisSchema, createPlanSchema, editPlanSchema, type AiOperation } from "./protocol";

function templateProject(): Project {
  const t = buildTemplate("creature", "fantasy", 63, 88);
  const card = createCard({ background: t.background });
  card.faces[0]!.layers = t.front;
  return createProject("Test", card);
}
const scopeOf = (p: Project) => ({ cardId: p.cards[0]!.id, faceId: p.cards[0]!.faces[0]!.id });
const face = (p: Project) => p.cards[0]!.faces[0]!;
const op = (o: Partial<AiOperation>): AiOperation => ({ action: "update", targetId: null, patchJson: null, layerJson: null, parentId: null, index: null, position: null, ...o });

describe("contexte transmis au modèle", () => {
  it("expose ids, rôles, couleurs et sélection", () => {
    const p = templateProject();
    const outer = flattenLayers(face(p).layers).find((l) => l.role === "outer")!;
    const ctx = buildFaceContext(p.cards[0]!, face(p), [outer.id]);
    const json = serializeFaceContext(ctx);
    const parsed = JSON.parse(json);
    expect(parsed.card.widthPx).toBe(744);
    const o = parsed.layers.find((l: { id: string }) => l.id === outer.id);
    expect(o.role).toBe("outer");
    expect(o.selected).toBe(true);
    expect(o.fill).toBeDefined();
  });
});

describe("système A : propositions de l'IA", () => {
  it("ne modifie que le calque ciblé (tests 13 et 14)", () => {
    const p = templateProject();
    const outer = flattenLayers(face(p).layers).find((l) => l.role === "outer")!;
    const ops = toOperations([op({ targetId: outer.id, patchJson: JSON.stringify({ fill: { kind: "solid", color: "#F4C2D7" } }) })], p, scopeOf(p));
    const after = dryRun(p, scopeOf(p), ops);
    const d = diffFaces(face(p), face(after));
    expect(d.modified.map((l) => l.id)).toEqual([outer.id]);
    expect(d.added).toHaveLength(0);
    expect(d.removed).toHaveLength(0);
    // Tous les autres calques gardent exactement la même référence
    const before = new Map(flattenLayers(face(p).layers).map((l) => [l.id, l]));
    for (const l of flattenLayers(face(after).layers)) if (l.id !== outer.id && l.type !== "group") expect(l).toBe(before.get(l.id));
  });

  it("refuse une propriété inconnue, un JSON illisible ou une cible absente", () => {
    const p = templateProject();
    const outer = flattenLayers(face(p).layers).find((l) => l.role === "outer")!;
    expect(() => dryRun(p, scopeOf(p), toOperations([op({ targetId: outer.id, patchJson: '{"nope":1}' })], p, scopeOf(p)))).toThrow(AiProposalError);
    expect(() => toOperations([op({ targetId: outer.id, patchJson: "{pas du json" })], p, scopeOf(p))).toThrow(/JSON illisible/);
    expect(() => dryRun(p, scopeOf(p), toOperations([op({ targetId: "inconnu", patchJson: '{"x":1}' })], p, scopeOf(p)))).toThrow(/introuvable/);
    expect(() => dryRun(p, scopeOf(p), toOperations([op({ targetId: outer.id, patchJson: '{"fill":{"kind":"solid","color":"rose"}}' })], p, scopeOf(p)))).toThrow(/Couleur/);
  });

  it("complète un calque partiel et attribue un nouvel identifiant", () => {
    const l = completeLayer({ type: "star", id: "pirate", name: "Étoile", x: 10, y: 20, width: 50, height: 50, fill: { kind: "solid", color: "#FFD700" }, stroke: { enabled: true }, inconnu: 3 });
    expect(l.id).not.toBe("pirate");
    expect(l.type).toBe("star");
    if (l.type === "star") {
      expect(l.stroke.enabled).toBe(true);
      expect(l.stroke.width).toBeGreaterThan(0);
      expect(l.points).toBe(5);
    }
    expect("inconnu" in l).toBe(false);
    expect(() => completeLayer({ type: "image" })).toThrow(/génération/);
    expect(() => completeLayer({ type: "path", points: [0, 0] })).toThrow(/points/);
  });

  it("ajout, réordonnancement, fond : appliqués atomiquement", () => {
    const p = templateProject();
    const title = flattenLayers(face(p).layers).find((l) => l.role === "title" && l.type === "text")!;
    const ops = toOperations(
      [
        op({ action: "add", layerJson: JSON.stringify({ type: "ellipse", name: "Lune", x: 1, y: 1, width: 20, height: 20 }) }),
        op({ action: "reorder", targetId: title.id, position: "front" }),
        op({ action: "set_background", patchJson: JSON.stringify({ kind: "solid", color: "#000000" }) }),
      ],
      p,
      scopeOf(p),
    );
    const after = dryRun(p, scopeOf(p), ops);
    const top = face(after).layers;
    expect(top[top.length - 1]!.id).toBe(title.id);
    expect(top.some((l) => l.name === "Lune")).toBe(true);
    expect(face(after).background).toEqual({ kind: "solid", color: "#000000" });
    // Une opération invalide annule tout le lot
    const bad = toOperations([op({ action: "remove", targetId: title.id }), op({ action: "remove", targetId: "absent" })], p, scopeOf(p));
    expect(() => dryRun(p, scopeOf(p), bad)).toThrow();
    expect(flattenLayers(face(p).layers).some((l) => l.id === title.id)).toBe(true);
  });

  it("le schéma de réponse refuse une action inconnue", () => {
    expect(editPlanSchema.safeParse({ reply: "", operations: [{ ...op({}), action: "explode" }], imageTasks: [] }).success).toBe(false);
  });
});

describe("création, textes et analyse", () => {
  const plan = createPlanSchema.parse({
    reply: "ok",
    typeId: "creature",
    styleId: "pastel",
    title: "Dragon des cerisiers",
    manaCost: "3✦",
    typeLine: "Créature — Dragon",
    rules: "Vol",
    flavor: "",
    stats: "4/4",
    colorOverrides: [{ role: "outer", color: "#9DB4F0" }, { role: "background", color: "#101010" }],
    extraLayersJson: [JSON.stringify({ type: "star", name: "Fleur", x: 1, y: 1, width: 40, height: 40 }), "{cassé"],
    illustrationPrompt: "dragon",
  });

  it("construit une carte éditable à partir d'un plan", () => {
    const { card } = buildCardFromPlan(plan, 63, 88);
    const all = flattenLayers(card.faces[0]!.layers);
    const text = (role: string) => {
      const l = all.find((x) => x.type === "text" && x.role === role);
      return l?.type === "text" ? l.text : undefined;
    };
    expect(text("title")).toBe("Dragon des cerisiers");
    expect(text("stats")).toBe("4/4");
    const outer = all.find((l) => l.role === "outer")!;
    expect(outer.type !== "group" && outer.type !== "image" && outer.type !== "text" && outer.fill).toEqual({ kind: "solid", color: "#9DB4F0" });
    expect(card.faces[0]!.background).toEqual({ kind: "solid", color: "#101010" });
    expect(all.some((l) => l.name === "Fleur")).toBe(true); // l'ornement invalide est ignoré, le valide gardé
    expect(card.metadata.illustrationPrompt).toBe("dragon");
    const manaTexts = all.filter((l) => l.type === "text" && /^Valeur/.test(l.name)).map((l) => (l.type === "text" ? l.text : ""));
    expect(manaTexts.sort()).toEqual(["3", "✦"].sort());
  });

  it("découpe un coût de mana", () => {
    expect(manaTokens("10✦✦")).toEqual(["10", "✦", "✦"]);
    expect(manaTokens("")).toEqual([]);
  });

  it("écrit les textes générés dans les calques par rôle", () => {
    const p = templateProject();
    const { ops, missing } = textPlanOperations(face(p), { name: "A", typeLine: "B", rules: "C", flavor: "D", stats: "1/1", loyalty: "3", balanceNotes: "", collectionThemes: [] }, ["name", "rules", "loyalty"]);
    expect(ops).toHaveLength(2);
    expect(missing).toEqual(["loyauté"]);
    const after = dryRun(p, scopeOf(p), ops);
    const title = flattenLayers(face(after).layers).find((l) => l.type === "text" && l.role === "title");
    expect(title?.type === "text" && title.text).toBe("A");
  });

  it("recrée une mise en page analysée en calques", () => {
    const a = analysisSchema.parse({
      summary: "",
      background: "#000000",
      palette: [],
      elements: [
        { role: "art", shape: "rect", name: "Illustration", x: 0.1, y: 0.2, width: 0.8, height: 0.5, fill: "#123456", stroke: "", strokeWidth: 0, cornerRadius: 0, text: "", fontSize: 0, align: "left" },
        { role: "title", shape: "text", name: "Titre", x: 0.1, y: 0.05, width: 0.8, height: 0.05, fill: "zzz", stroke: "", strokeWidth: 0, cornerRadius: 0, text: "Nom", fontSize: 0.04, align: "center" },
        { role: "", shape: "ellipse", name: "Rond", x: 2, y: -1, width: 0.1, height: 0.1, fill: "#FFFFFF", stroke: "#000000", strokeWidth: 0.01, cornerRadius: 0, text: "", fontSize: 0, align: "left" },
      ],
    });
    const layers = analysisToLayers(a, 63, 88);
    expect(layers).toHaveLength(3);
    expect(layers[0]!.x).toBeCloseTo(74.4, 0);
    expect(layers[0]!.role).toBe("art");
    expect(layers[1]!.type).toBe("text");
    expect(layers[2]!.x).toBeCloseTo(744, 0); // coordonnées bornées à la carte
  });

  it("recadrage « couvrir » centré", () => {
    expect(coverCrop(1000, 1000, 200, 100)).toEqual({ x: 0, y: 0.25, width: 1, height: 0.5 });
    const c = coverCrop(2000, 1000, 100, 100);
    expect(c.width).toBeCloseTo(0.5);
    expect(c.x).toBeCloseTo(0.25);
  });

  it("les versions d'image sont conservées dans le calque", () => {
    const img = createImage({ assetId: "a_1" });
    expect(img.versions).toEqual([]);
    void createRect;
  });
});
