import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { sameSize, sheetSlots } from "./pdf";
import { uniqueNames, zipFiles } from "./zip";
import { collectionCsv } from "../collection/collection";
import { createCard } from "../document/factory";

describe("export de plusieurs cartes", () => {
  it("répartit les exemplaires de plusieurs cartes sur les feuilles", () => {
    expect(sheetSlots([2, 3], 4)).toEqual([[0, 0, 1, 1], [1]]);
    expect(sheetSlots([9], 9)).toEqual([[0, 0, 0, 0, 0, 0, 0, 0, 0]]);
    expect(sheetSlots([0, 1], 9)).toEqual([[1]]);
    expect(sheetSlots([3], 0)).toEqual([]);
  });

  it("exige un format unique pour une planche", () => {
    expect(sameSize([{ widthMm: 63, heightMm: 88 }, { widthMm: 63, heightMm: 88 }])).toBe(true);
    expect(sameSize([{ widthMm: 63, heightMm: 88 }, { widthMm: 70, heightMm: 120 }])).toBe(false);
    expect(sameSize([])).toBe(true);
  });

  it("crée une archive ZIP lisible avec des noms uniques", () => {
    expect(uniqueNames(["a.png", "b.png", "A.png", "a.png"])).toEqual(["a.png", "b.png", "A-2.png", "a-3.png"]);
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const zip = zipFiles([{ name: "001-dragon.png", data: png }, { name: "001-dragon.png", data: png }, { name: "liste.csv", data: "a;b\r\n" }]);
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(["001-dragon-2.png", "001-dragon.png", "liste.csv"]);
    expect([...files["001-dragon.png"]!]).toEqual([...png]);
    expect(strFromU8(files["liste.csv"]!)).toBe("a;b\r\n");
  });

  it("produit une liste CSV sûre pour les tableurs", () => {
    const a = createCard({ name: "Dragon; rouge" });
    a.metadata = { number: "001", rarity: "rare", cardType: "creature", colors: "R" };
    const b = createCard({ name: "=HYPERLINK(\"x\")" });
    const csv = collectionCsv([a, b]);
    const lines = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
    expect(lines[0]).toBe("numero;nom;type;rarete;couleurs;variante;faces;largeur_mm;hauteur_mm");
    expect(lines[1]).toContain('001;"Dragon; rouge";');
    expect(lines[1]).toContain(";Rare;R;");
    // Une formule n'est jamais exécutée à l'ouverture
    expect(lines[2]).toMatch(/^;"'=HYPERLINK\(""x""\)"/);
  });
});
