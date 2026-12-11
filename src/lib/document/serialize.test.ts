import { describe, expect, it } from "vitest";
import { createImage, createProject, createStarterLayers } from "./factory";
import { parseProjectFile, serializeProjectFile } from "./serialize";
import { createGroup } from "./factory";

describe("fichier de projet", () => {
  it("fait un aller-retour complet (calques, groupes, images)", () => {
    const p = createProject("Aller-retour");
    const face = p.cards[0]!.faces[0]!;
    const starter = createStarterLayers(63, 88);
    face.layers = [createGroup(starter.slice(0, 3), "Cadre"), ...starter.slice(3), createImage({ assetId: "a_1" })];
    p.assets["a_1"] = { id: "a_1", name: "x.png", mime: "image/png", width: 1, height: 1, bytes: 10 };
    const text = serializeProjectFile(p, { a_1: "data:image/png;base64,iVBORw0KGgo=", inutilise: "data:image/png;base64,AA==" });
    const { project, assetData } = parseProjectFile(text);
    expect(project).toEqual(p);
    expect(Object.keys(assetData)).toEqual(["a_1"]);
  });

  it("rejette les fichiers étrangers ou corrompus", () => {
    expect(() => parseProjectFile("pas du json")).toThrow(/JSON/);
    expect(() => parseProjectFile(JSON.stringify({ kind: "autre" }))).toThrow(/pas un projet/);
    const p = createProject();
    const bad = JSON.parse(serializeProjectFile(p, {}));
    bad.project.cards[0].faces[0].layers.push({ type: "rect", id: "x" });
    expect(() => parseProjectFile(JSON.stringify(bad))).toThrow(/invalide/);
  });

  it("refuse un format plus récent", () => {
    const p = createProject();
    const f = JSON.parse(serializeProjectFile(p, {}));
    f.project.formatVersion = 99;
    expect(() => parseProjectFile(JSON.stringify(f))).toThrow(/plus récente/);
  });

  it("ignore les données d'image non sûres", () => {
    const p = createProject();
    const f = JSON.parse(serializeProjectFile(p, {}));
    f.assetData = { a: "javascript:alert(1)", b: "data:text/html;base64,AA==" };
    expect(parseProjectFile(JSON.stringify(f)).assetData).toEqual({});
  });
});

describe("migrations", () => {
  it("migre un projet au format 1 vers le format courant", () => {
    const v1 = {
      formatVersion: 1, id: "p_x", title: "Ancien", createdAt: "", updatedAt: "", assets: {},
      cards: [{ id: "c", name: "Carte", widthMm: 63, heightMm: 88, cornerRadiusMm: 3, bleedMm: 3, safeMarginMm: 3, metadata: {},
        faces: [{ id: "f", label: "Recto", background: { kind: "none" }, guides: [], layers: [
          { id: "g", name: "G", type: "group", x: 0, y: 0, rotation: 0, opacity: 1, visible: true, locked: false, blendMode: "source-over",
            shadow: { enabled: false, color: "#000000", blur: 0, offsetX: 0, offsetY: 0, opacity: 1 }, scaleX: 1, scaleY: 1, expanded: true,
            children: [{ id: "r", name: "R", type: "rect", x: 0, y: 0, width: 10, height: 10, rotation: 0, opacity: 1, visible: true, locked: false, blendMode: "source-over", flipX: false, flipY: false,
              shadow: { enabled: false, color: "#000000", blur: 0, offsetX: 0, offsetY: 0, opacity: 1 }, fill: { kind: "none" }, stroke: { enabled: false, color: "#000000", width: 1, dash: [] }, cornerRadius: 0 }] },
        ] }] }],
    };
    const file = { kind: "arcana-studio-project", formatVersion: 1, savedAt: "", project: v1, assetData: {} };
    const { project } = parseProjectFile(JSON.stringify(file));
    expect(project.formatVersion).toBe(4);
    expect(project.collection).toEqual({ name: "", code: "", description: "" });
    expect(project.kind).toBe("card");
    const g = project.cards[0]!.faces[0]!.layers[0]!;
    expect(g.type === "group" && g.isolate).toBe(false);
    expect(g.role).toBe("");
    expect(g.type === "group" && g.children[0]!.role).toBe("");
  });

  it("migre une image du format 2 : historique de versions vide", () => {
    const shadow = { enabled: false, color: "#000000", blur: 0, offsetX: 0, offsetY: 0, opacity: 1 };
    const v2 = {
      formatVersion: 2, kind: "card", id: "p_y", title: "Images", createdAt: "", updatedAt: "",
      assets: { a1: { id: "a1", name: "i.png", mime: "image/png", width: 1, height: 1, bytes: 1 } },
      cards: [{ id: "c", name: "Carte", widthMm: 63, heightMm: 88, cornerRadiusMm: 3, bleedMm: 3, safeMarginMm: 3, metadata: {},
        faces: [{ id: "f", label: "Recto", background: { kind: "none" }, guides: [], layers: [
          { id: "i", name: "I", role: "art", type: "image", assetId: "a1", x: 0, y: 0, width: 10, height: 10, rotation: 0, opacity: 1, visible: true, locked: false,
            blendMode: "source-over", flipX: false, flipY: false, shadow, crop: { x: 0, y: 0, width: 1, height: 1 }, cornerRadius: 0, stroke: { enabled: false, color: "#000000", width: 1, dash: [] } },
        ] }] }],
    };
    const file = { kind: "arcana-studio-project", formatVersion: 2, savedAt: "", project: v2, assetData: {} };
    const { project } = parseProjectFile(JSON.stringify(file));
    const img = project.cards[0]!.faces[0]!.layers[0]!;
    expect(img.type === "image" && img.versions).toEqual([]);
  });
});
