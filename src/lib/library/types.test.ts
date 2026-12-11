import { describe, expect, it } from "vitest";
import { createRect } from "../document/factory";
import { matchesQuery, parseItemFile, serializeItem, type LibraryItem } from "./types";

function frameItem(): LibraryItem {
  return {
    id: "lib_1", name: "Cadre Sakura", folder: "Japon", tags: ["pastel", "fleurs"], favorite: false,
    createdAt: "", updatedAt: "", formatVersion: 4, history: [],
    payload: { kind: "frame", data: { widthMm: 63, heightMm: 88, cornerRadiusMm: 3, layers: [createRect({ name: "Contour" })], assets: {}, assetData: {} } },
  };
}

describe("bibliothèque", () => {
  it("exporte puis réimporte un cadre", () => {
    const item = frameItem();
    const back = parseItemFile(serializeItem(item));
    expect(back.name).toBe("Cadre Sakura");
    expect(back.payload).toEqual(item.payload);
  });
  it("migre un cadre au format 1", () => {
    const item = frameItem();
    const f = JSON.parse(serializeItem(item));
    f.formatVersion = 1;
    delete f.payload.data.layers[0].role;
    const back = parseItemFile(JSON.stringify(f));
    expect(back.payload.kind === "frame" && back.payload.data.layers[0]!.role).toBe("");
  });
  it("refuse les fichiers invalides", () => {
    expect(() => parseItemFile("{")).toThrow();
    expect(() => parseItemFile(JSON.stringify({ kind: "autre" }))).toThrow(/pas une ressource/);
    const f = JSON.parse(serializeItem(frameItem()));
    f.payload.data.layers[0].opacity = 5;
    expect(() => parseItemFile(JSON.stringify(f))).toThrow(/invalide/);
  });
  it("recherche par nom, étiquette ou dossier, sans accents", () => {
    const i = frameItem();
    expect(matchesQuery(i, "sakura")).toBe(true);
    expect(matchesQuery(i, "fleur")).toBe(true);
    expect(matchesQuery(i, "japon")).toBe(true);
    expect(matchesQuery({ ...i, name: "Été" }, "ete")).toBe(true);
    expect(matchesQuery(i, "gothique")).toBe(false);
  });
});
