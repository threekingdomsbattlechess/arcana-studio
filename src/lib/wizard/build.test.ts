import { describe, expect, it } from "vitest";
import { createRect, createText, solid } from "../document/factory";
import { walkLayers } from "../document/tree";
import type { Layer, TextLayer } from "../document/types";
import { mmToDoc } from "../geometry/units";
import { projectSchema } from "../document/schema";
import { createProject } from "../document/factory";
import { artCrop, buildWizardCard, defaultWizardState, parseManaCost, textsForType, type WizardState } from "./build";

const texts = (ls: Layer[]) => ls.filter((l): l is TextLayer => l.type === "text");
const byRole = (ls: Layer[], role: string) => ls.filter((l) => l.role === role);
const meta = (id: string, w = 1000, h = 800) => ({ id, name: "art.png", mime: "image/png", width: w, height: h, bytes: 10 });

describe("coût de mana", () => {
  it("lit les notations courtes et entre accolades", () => {
    expect(parseManaCost("2WU").map((t) => t.label)).toEqual(["2", "W", "U"]);
    expect(parseManaCost("{10}{G}{W/U}").map((t) => t.label)).toEqual(["10", "G", "W/U"]);
    expect(parseManaCost("12 x").map((t) => t.label)).toEqual(["12", "X"]);
    expect(parseManaCost("{W/U}")[0]!.colors).toHaveLength(2);
    expect(parseManaCost("")).toEqual([]);
  });
});

describe("recadrage de l'illustration", () => {
  it("couvre la fenêtre puis applique zoom et décalage", () => {
    const c = artCrop(2000, 1000, 100, 100, 1, 0, 0);
    expect(c.width).toBeCloseTo(0.5);
    expect(c.x).toBeCloseTo(0.25);
    const left = artCrop(2000, 1000, 100, 100, 1, -1, 0);
    expect(left.x).toBeCloseTo(0);
    const z = artCrop(1000, 1000, 100, 100, 2, 1, 1);
    expect(z.width).toBeCloseTo(0.5);
    expect(z.x).toBeCloseTo(0.5);
    expect(z.y).toBeCloseTo(0.5);
  });
});

describe("carte construite à partir d'un modèle", () => {
  it("place les textes des cinq étapes dans les zones du modèle", () => {
    const s = defaultWizardState();
    s.texts = { mana: "{3}{R}{R}", title: "Dragon des braises", type: "Créature — Dragon", rules: "Vol", flavor: "Le ciel brûle.", stats: "5/5", signature: "Illustration : Alix" };
    s.art.image = { assetId: "a_art", dataUrl: "data:image/png;base64,AAAA", meta: meta("a_art") };
    s.collector = { ...s.collector, number: "042", total: "300", rarity: "mythic", setCode: "drg", language: "fr", note: "Création personnelle", year: "2026" };
    const { card, assets, assetData } = buildWizardCard(s);
    const ls = card.faces[0]!.layers;
    const t = texts(ls);
    expect(t.find((l) => l.role === "title")!.text).toBe("Dragon des braises");
    expect(t.find((l) => l.role === "type")!.text).toBe("Créature — Dragon");
    expect(t.find((l) => l.role === "text")!.text).toBe("Vol");
    expect(t.find((l) => l.role === "flavor")!.text).toBe("Le ciel brûle.");
    expect(t.find((l) => l.role === "stats")!.text).toBe("5/5");
    expect(t.find((l) => l.role === "signature")!.text).toBe("Illustration : Alix");
    // Mana : 3 pastilles, une seule fois
    const mana = byRole(ls, "mana");
    expect(mana).toHaveLength(1);
    expect(mana[0]!.type === "group" && texts(mana[0]!.children).map((x) => x.text)).toEqual(["3", "R", "R"]);
    // Illustration juste au-dessus de la zone d'illustration
    const zi = ls.findIndex((l) => l.role === "art" && l.type === "rect");
    expect(ls[zi + 1]!.type).toBe("image");
    expect(assets.a_art).toBeDefined();
    expect(assetData.a_art).toContain("data:image/png");
    // Symbole d'extension unique, lettres du code
    const sym = byRole(ls, "rarity");
    expect(sym).toHaveLength(1);
    expect(sym[0]!.type === "group" && texts(sym[0]!.children)[0]!.text).toBe("DRG");
    // Infos de collection
    const info = t.find((l) => l.name === "Infos de collection")!;
    expect(info.text).toBe("042/300 M\nDRG · FR");
    expect(t.find((l) => l.name === "Mention de collection")!.text).toBe("Création personnelle · 2026");
    expect(t.some((l) => l.name === "Numéro de collection")).toBe(false);
    expect(card.metadata).toMatchObject({ rarity: "mythic", number: "042", cardType: "creature" });
  });

  it("retire les éléments vidés (statistiques, ambiance, mana, symbole)", () => {
    const s = defaultWizardState();
    s.texts = { ...s.texts, mana: "", stats: "", flavor: "", signature: "" };
    s.symbol.mode = "none";
    s.collector.enabled = false;
    const ls = buildWizardCard(s).card.faces[0]!.layers;
    for (const r of ["mana", "stats", "flavor", "signature", "rarity"]) expect(byRole(ls, r)).toHaveLength(0);
    expect(texts(ls).some((l) => l.name === "Infos de collection")).toBe(false);
  });

  it("produit un projet valide pour toutes les familles", () => {
    for (const typeId of ["creature", "land", "planeswalker", "saga", "token", "dfc", "custom"]) {
      const s: WizardState = defaultWizardState();
      s.frame = { kind: "template", typeId, styleId: "futuriste" };
      s.texts = textsForType(typeId, s.texts);
      const { card } = buildWizardCard(s);
      const p = createProject("Test", card);
      expect(projectSchema.safeParse(p).success, typeId).toBe(true);
    }
  });
});

describe("carte construite à partir d'un cadre (bibliothèque ou communauté)", () => {
  it("ajoute mana, symbole, signature et infos même sans zone prévue", () => {
    const W = mmToDoc(63), H = mmToDoc(88);
    const art = createRect({ x: 50, y: 120, width: W - 100, height: 420, fill: solid("#000000") });
    art.role = "art";
    const title = createRect({ x: 40, y: 40, width: W - 80, height: 70, fill: solid("#EEEEEE") });
    title.role = "title";
    const type = createRect({ x: 40, y: 560, width: W - 80, height: 60, fill: solid("#EEEEEE") });
    type.role = "type";
    const text = createRect({ x: 40, y: 640, width: W - 80, height: 300, fill: solid("#EEEEEE") });
    text.role = "text";
    const deco = createText({ text: "Texte du cadre", x: 0, y: 0 });
    const s = defaultWizardState();
    s.frame = { kind: "frame", origin: "library", name: "Mon cadre", payload: { widthMm: 63, heightMm: 88, cornerRadiusMm: 3, layers: [art, title, type, text, deco], assets: {}, assetData: {} } };
    s.texts = { ...s.texts, title: "Golem", mana: "4", signature: "Illustration : Sam", flavor: "Pierre." };
    s.art.image = { assetId: "a_x", dataUrl: "data:image/png;base64,AAAA", meta: meta("a_x", 500, 500) };
    const { card } = buildWizardCard(s);
    const ls = card.faces[0]!.layers;
    // Le cadre reste un groupe intact, son texte interne n'est pas touché
    const frame = ls.find((l) => l.type === "group" && l.name.startsWith("Cadre"));
    expect(frame).toBeDefined();
    let inner = "";
    walkLayers([frame!], (l) => { if (l.type === "text") inner = l.text; });
    expect(inner).toBe("Texte du cadre");
    // Image entre la zone d'illustration et le cadre
    const iImg = ls.findIndex((l) => l.type === "image");
    expect(iImg).toBeGreaterThan(ls.findIndex((l) => l.role === "art" && l.type === "rect"));
    expect(iImg).toBeLessThan(ls.indexOf(frame!));
    expect(byRole(ls, "mana")).toHaveLength(1);
    expect(byRole(ls, "rarity")).toHaveLength(1);
    expect(texts(ls).find((l) => l.role === "signature")!.text).toBe("Illustration : Sam");
    expect(texts(ls).find((l) => l.role === "flavor")!.text).toBe("Pierre.");
    expect(texts(ls).find((l) => l.name === "Infos de collection")).toBeDefined();
    // Le titre ne passe pas sous le coût de mana
    const t = texts(ls).find((l) => l.role === "title")!;
    const manaBox = byRole(ls, "mana")[0]!;
    const manaLeft = Math.min(...(manaBox.type === "group" ? manaBox.children.map((c) => c.x) : [0]));
    expect(t.x + t.width).toBeLessThanOrEqual(manaLeft);
    expect(projectSchema.safeParse(createProject("x", card)).success).toBe(true);
  });
});

describe("import d'un cadre en image", () => {
  it("trouve la fenêtre transparente et ignore les coins transparents", async () => {
    const { findTransparentWindow, framePayloadFromImage } = await import("./importFrame");
    const w = 50, h = 70;
    const a = new Uint8Array(w * h).fill(255);
    a[0] = 0; a[w - 1] = 0; // coins
    for (let y = 10; y < 40; y++) for (let x = 5; x < 45; x++) a[y * w + x] = 0;
    const win = findTransparentWindow(a, w, h)!;
    expect(win).toEqual({ x: 4 / w, y: 9 / h, width: 42 / w, height: 32 / h });
    expect(findTransparentWindow(new Uint8Array(w * h).fill(255), w, h)).toBeNull();

    const payload = framePayloadFromImage(meta("a_f", 500, 700), "data:image/png;base64,AAAA", win);
    const s = defaultWizardState();
    s.frame = { kind: "frame", origin: "import", name: "cadre.png", payload };
    s.art.image = { assetId: "a_art", dataUrl: "data:image/png;base64,BBBB", meta: meta("a_art") };
    const { card, assets } = buildWizardCard(s);
    const ls = card.faces[0]!.layers;
    const art = ls.find((l) => l.type === "image" && l.role === "art")!;
    const frame = ls.find((l) => l.type === "group")!;
    expect(ls.indexOf(art)).toBeLessThan(ls.indexOf(frame));
    expect(art.x).toBeCloseTo(win.x * mmToDoc(63));
    expect(Object.keys(assets).sort()).toEqual(["a_art", "a_f"]);
    expect(projectSchema.safeParse(createProject("x", card)).success).toBe(true);
  });
});
