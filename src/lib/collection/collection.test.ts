import { describe, expect, it } from "vitest";
import { createCard, createProject, createText, createRect } from "../document/factory";
import { applyOperations } from "../operations/apply";
import { migrateProject } from "../document/serialize";
import type { Card } from "../document/types";
import { batchMetadataOperations, cardColors, collectionStats, colorGroup, duplicateCard, filterCards, renumberOperations, sortCards } from "./collection";

function card(name: string, metadata: Record<string, string> = {}): Card {
  const c = createCard({ name });
  c.metadata = metadata;
  c.faces[0]!.layers = [createRect({ name: "fond" })];
  return c;
}

describe("plusieurs cartes par projet (opérations)", () => {
  it("ajoute, déplace, modifie en série et supprime des cartes, de façon atomique", () => {
    const a = card("A");
    const p = createProject("Collection", a);
    const scope = { cardId: a.id, faceId: a.faces[0]!.id };
    const b = card("B"), c = card("C");
    let q = applyOperations(p, scope, [{ type: "add_card", card: b }, { type: "add_card", card: c, index: 0 }]);
    expect(q.cards.map((x) => x.name)).toEqual(["C", "A", "B"]);
    q = applyOperations(q, scope, [{ type: "move_card", cardId: c.id, index: 2 }]);
    expect(q.cards.map((x) => x.name)).toEqual(["A", "B", "C"]);
    q = applyOperations(q, scope, batchMetadataOperations(q.cards.slice(1), { rarity: "rare" }));
    expect(q.cards.map((x) => x.metadata.rarity)).toEqual([undefined, "rare", "rare"]);
    // Les calques des autres cartes gardent la même référence (rien n'est régénéré)
    expect(q.cards[0]!.faces).toBe(p.cards[0]!.faces);
    q = applyOperations(q, scope, [{ type: "set_background", cardId: b.id, paint: { kind: "solid", color: "#112233" } }]);
    expect(q.cards[1]!.faces[0]!.background).toEqual({ kind: "solid", color: "#112233" });
    q = applyOperations(q, scope, [{ type: "remove_card", cardId: b.id }]);
    expect(q.cards).toHaveLength(2);
    // Tout ou rien : un identifiant en double annule tout le lot
    expect(() => applyOperations(q, scope, [{ type: "add_card", card: card("D") }, { type: "add_card", card: q.cards[0]! }])).toThrow(/déjà utilisé/);
    expect(() => applyOperations(createProject("x", a), scope, [{ type: "remove_card", cardId: a.id }])).toThrow(/dernière carte/);
    expect(() => applyOperations(q, scope, [{ type: "update_card", cardId: a.id, patch: { faces: [] } as never }])).toThrow(/non modifiable/);
  });

  it("enregistre les informations de collection et migre un projet au format 3", () => {
    const a = card("A");
    const p = applyOperations(createProject("P", a), { cardId: a.id, faceId: a.faces[0]!.id }, [{ type: "set_collection", patch: { name: "Arcanes", code: "ARC" } }]);
    expect(p.collection).toEqual({ name: "Arcanes", code: "ARC", description: "" });
    const v3 = { ...structuredClone(p), formatVersion: 3 } as Record<string, unknown>;
    delete v3.collection;
    expect(migrateProject(v3).collection).toEqual({ name: "", code: "", description: "" });
  });
});

describe("collection", () => {
  it("détecte les couleurs (métadonnée prioritaire, sinon coût de mana)", () => {
    const c = card("Dragon");
    const mana = createText({ text: "{2}{R}{G}" });
    mana.role = "mana";
    c.faces[0]!.layers.push(mana);
    expect(cardColors(c)).toBe("RG");
    expect(colorGroup(cardColors(c))).toBe("M");
    c.metadata.colors = "";
    expect(colorGroup(cardColors(c))).toBe("C");
    c.metadata.colors = "u";
    expect(cardColors(c)).toBe("U");
  });

  it("trie par numéro, nom, type, couleur et rareté ; filtre", () => {
    const cards = [card("Zèbre", { number: "010", rarity: "common", cardType: "land", colors: "G" }), card("abeille", { number: "2", rarity: "mythic", cardType: "creature", colors: "W" }), card("Mage", { number: "001", rarity: "rare", cardType: "instant", colors: "UR" })];
    expect(sortCards(cards, "number").map((c) => c.name)).toEqual(["Mage", "abeille", "Zèbre"]);
    expect(sortCards(cards, "name").map((c) => c.name)).toEqual(["abeille", "Mage", "Zèbre"]);
    expect(sortCards(cards, "rarity").map((c) => c.metadata.rarity)).toEqual(["common", "rare", "mythic"]);
    expect(sortCards(cards, "rarity", "desc")[0]!.metadata.rarity).toBe("mythic");
    expect(sortCards(cards, "color").map((c) => c.name)).toEqual(["abeille", "Zèbre", "Mage"]);
    expect(sortCards(cards, "type")[0]!.metadata.cardType).toBe("creature");
    expect(filterCards(cards, { color: "M" }).map((c) => c.name)).toEqual(["Mage"]);
    expect(filterCards(cards, { q: "zè" })).toHaveLength(1);
    expect(collectionStats(cards).byRarity).toEqual({ common: 1, mythic: 1, rare: 1 });
  });

  it("numérote dans l'ordre affiché et duplique en variante", () => {
    const cards = [card("A"), card("B"), card("C")];
    const ops = renumberOperations(cards);
    expect(ops.map((o) => (o as { patch: { metadata: Record<string, string> } }).patch.metadata.number)).toEqual(["001", "002", "003"]);
    const v = duplicateCard({ ...cards[0]!, metadata: { number: "001", rarity: "rare" } }, { variant: true });
    expect(v.id).not.toBe(cards[0]!.id);
    expect(v.faces[0]!.id).not.toBe(cards[0]!.faces[0]!.id);
    expect(v.faces[0]!.layers[0]!.id).not.toBe(cards[0]!.faces[0]!.layers[0]!.id);
    expect(v.metadata).toEqual({ rarity: "rare", variantOf: cards[0]!.id });
    expect(v.name).toBe("A (variante)");
  });
});
