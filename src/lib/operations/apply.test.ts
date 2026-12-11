import { describe, expect, it } from "vitest";
import { createEllipse, createProject, createRect, createText } from "../document/factory";
import { getLayer } from "../document/tree";
import type { GroupLayer, Project, RectLayer } from "../document/types";
import { applyOperations } from "./apply";
import { OperationError } from "./types";

function setup() {
  const project = createProject("Test");
  const card = project.cards[0]!;
  const scope = { cardId: card.id, faceId: card.faces[0]!.id };
  const outer = createRect({ name: "Contour extérieur", x: 0, y: 0, width: 744, height: 1039 });
  const title = createText({ name: "Titre", x: 50, y: 50 });
  const art = createEllipse({ name: "Illustration", x: 100, y: 200 });
  const p = applyOperations(project, scope, [
    { type: "add_layer", layer: outer },
    { type: "add_layer", layer: title },
    { type: "add_layer", layer: art },
  ]);
  return { p, scope, outer, title, art };
}

const layers = (p: Project) => p.cards[0]!.faces[0]!.layers;

describe("applyOperations", () => {
  it("ajoute des calques dans l'ordre d'empilement", () => {
    const { p } = setup();
    expect(layers(p).map((l) => l.name)).toEqual(["Contour extérieur", "Titre", "Illustration"]);
  });

  it("ne modifie que le calque ciblé (set_property)", () => {
    const { p, scope, outer, title, art } = setup();
    const next = applyOperations(p, scope, [
      { type: "set_property", targetId: outer.id, property: "fill", value: { kind: "solid", color: "#D9C5F0" } },
    ]);
    expect((getLayer(layers(next), outer.id) as RectLayer).fill).toEqual({ kind: "solid", color: "#D9C5F0" });
    // Les autres calques sont strictement identiques (même référence grâce au partage structurel)
    expect(getLayer(layers(next), title.id)).toBe(getLayer(layers(p), title.id));
    expect(getLayer(layers(next), art.id)).toBe(getLayer(layers(p), art.id));
    // L'état d'origine n'est pas muté
    expect((getLayer(layers(p), outer.id) as RectLayer).fill).not.toEqual({ kind: "solid", color: "#D9C5F0" });
  });

  it("gère les chemins imbriqués", () => {
    const { p, scope, outer } = setup();
    const next = applyOperations(p, scope, [{ type: "set_property", targetId: outer.id, property: "shadow.blur", value: 25 }]);
    expect(getLayer(layers(next), outer.id)!.shadow.blur).toBe(25);
  });

  it("rejette une valeur invalide sans rien modifier (atomicité)", () => {
    const { p, scope, outer, title } = setup();
    expect(() =>
      applyOperations(p, scope, [
        { type: "set_property", targetId: title.id, property: "opacity", value: 0.5 },
        { type: "set_property", targetId: outer.id, property: "fill", value: { kind: "solid", color: "rose" } },
      ]),
    ).toThrow(OperationError);
    expect(getLayer(layers(p), title.id)!.opacity).toBe(1);
  });

  it("refuse les propriétés protégées et inconnues", () => {
    const { p, scope, outer } = setup();
    expect(() => applyOperations(p, scope, [{ type: "set_property", targetId: outer.id, property: "id", value: "x" }])).toThrow(/ne peut pas/);
    expect(() => applyOperations(p, scope, [{ type: "set_property", targetId: outer.id, property: "couleur", value: 1 }])).toThrow(/inconnue/);
    expect(() => applyOperations(p, scope, [{ type: "set_property", targetId: outer.id, property: "__proto__.x", value: 1 }])).toThrow();
    expect(() => applyOperations(p, scope, [{ type: "set_property", targetId: "absent", property: "x", value: 1 }])).toThrow(/introuvable/);
  });

  it("refuse une opacité hors limites", () => {
    const { p, scope, outer } = setup();
    expect(() => applyOperations(p, scope, [{ type: "set_property", targetId: outer.id, property: "opacity", value: 2 }])).toThrow();
  });

  it("supprime et réordonne", () => {
    const { p, scope, outer, art } = setup();
    let next = applyOperations(p, scope, [{ type: "move_layer", targetId: art.id, parentId: null, index: 0 }]);
    expect(layers(next).map((l) => l.name)).toEqual(["Illustration", "Contour extérieur", "Titre"]);
    next = applyOperations(next, scope, [{ type: "remove_layer", targetId: outer.id }]);
    expect(layers(next).map((l) => l.name)).toEqual(["Illustration", "Titre"]);
  });

  it("regroupe puis dissocie en conservant les positions", () => {
    const { p, scope, title, art } = setup();
    let next = applyOperations(p, scope, [{ type: "group_layers", targetIds: [title.id, art.id], groupId: "g_1", name: "Bloc" }]);
    expect(layers(next).map((l) => l.name)).toEqual(["Contour extérieur", "Bloc"]);
    const g = layers(next)[1] as GroupLayer;
    expect(g.children.map((c) => c.name)).toEqual(["Titre", "Illustration"]);

    next = applyOperations(next, scope, [{ type: "update_layer", targetId: "g_1", patch: { x: 10, y: 20 } }]);
    next = applyOperations(next, scope, [{ type: "ungroup", targetId: "g_1" }]);
    const t = getLayer(layers(next), title.id)!;
    expect(t.x).toBeCloseTo(60);
    expect(t.y).toBeCloseTo(70);
    expect(layers(next).map((l) => l.name)).toEqual(["Contour extérieur", "Titre", "Illustration"]);
  });

  it("intègre rotation et échelle du groupe lors de la dissociation", () => {
    const { p, scope, art } = setup(); // ellipse 250×250 en (100,200)
    let next = applyOperations(p, scope, [{ type: "group_layers", targetIds: [art.id], groupId: "g_2" }]);
    next = applyOperations(next, scope, [{ type: "update_layer", targetId: "g_2", patch: { rotation: 90, scaleX: 2, scaleY: 2 } }]);
    next = applyOperations(next, scope, [{ type: "ungroup", targetId: "g_2" }]);
    const e = getLayer(layers(next), art.id)!;
    if (e.type === "group") throw new Error("inattendu");
    // centre (225, 325) → échelle ×2 → (450, 650) → rotation 90° → (-650, 450)
    expect(e.x + e.width / 2).toBeCloseTo(-650);
    expect(e.y + e.height / 2).toBeCloseTo(450);
    expect(e.width).toBeCloseTo(500);
    expect(e.rotation).toBeCloseTo(90);
  });

  it("interdit de placer un groupe dans lui-même", () => {
    const { p, scope, title } = setup();
    const next = applyOperations(p, scope, [{ type: "group_layers", targetIds: [title.id], groupId: "g_3" }]);
    expect(() => applyOperations(next, scope, [{ type: "move_layer", targetId: "g_3", parentId: "g_3", index: 0 }])).toThrow();
  });

  it("refuse les identifiants dupliqués", () => {
    const { p, scope, outer } = setup();
    expect(() => applyOperations(p, scope, [{ type: "add_layer", layer: outer }])).toThrow(/déjà utilisé/);
  });

  it("valide les dimensions de carte", () => {
    const { p, scope } = setup();
    expect(() => applyOperations(p, scope, [{ type: "update_card", patch: { widthMm: -3 } }])).toThrow();
    const next = applyOperations(p, scope, [{ type: "update_card", patch: { widthMm: 70 } }]);
    expect(next.cards[0]!.widthMm).toBe(70);
  });
});
