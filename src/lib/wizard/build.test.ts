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
    s.texts = { nickname: "", dateStamp: "", mana: "{3}{R}{R}", title: "Dragon des braises", type: "Créature — Dragon", rules: "Vol", flavor: "Le ciel brûle.", stats: "5/5", signature: "Illustration : Alix" };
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

describe("import d'un cadre en calques", () => {
  it("devine les rôles d'après les noms de fichiers", async () => {
    const { guessLayerRole } = await import("./importFrame");
    const r = (n: string) => guessLayerRole(n);
    expect(r("01_bordure_noire")).toEqual({ role: "outer", isText: false });
    expect(r("02_fond_pastel")).toEqual({ role: "background", isText: false });
    expect(r("04_cartouche_nom")).toEqual({ role: "title", isText: false });
    expect(r("05_texte_nom")).toEqual({ role: "title", isText: true });
    expect(r("12_illustration").role).toBe("art");
    expect(r("13_cadre_image")).toEqual({ role: "", isText: false });
    expect(r("15_bandeau_type")).toEqual({ role: "type", isText: false });
    expect(r("16_texte_type")).toEqual({ role: "type", isText: true });
    expect(r("17_symbole_edition")).toEqual({ role: "rarity", isText: false });
    expect(r("18_panneau_regles")).toEqual({ role: "text", isText: false });
    expect(r("22_cartouche_stats")).toEqual({ role: "stats", isText: false });
    expect(r("23_texte_stats")).toEqual({ role: "stats", isText: true });
  });

  it("construit un cadre éditable, place les textes dans les cartouches et remplace le symbole", async () => {
    const { framePayloadFromLayers } = await import("./importFrame");
    const L = (name: string, bbox: [number, number, number, number] | null) => ({
      name,
      bbox: bbox && { x: bbox[0], y: bbox[1], width: bbox[2], height: bbox[3] },
      image: bbox && { meta: meta(`a_${name}`, bbox[2], bbox[3]), dataUrl: "data:image/png;base64,AAAA" },
    });
    const { payload, roles, hiddenTexts } = framePayloadFromLayers([
      L("01_bordure_noire", [19, 16, 712, 1018]),
      L("04_cartouche_nom", [49, 86, 652, 100]),
      L("05_texte_nom", [79, 129, 266, 21]),
      L("12_illustration", null),
      L("13_cadre_image", [46, 196, 659, 456]),
      L("15_bandeau_type", [50, 657, 650, 69]),
      L("17_symbole_edition", [626, 661, 60, 60]),
      L("18_panneau_regles", [50, 735, 650, 252]),
      L("22_cartouche_stats", [571, 932, 130, 76]),
      L("23_texte_stats", [605, 958, 62, 27]),
    ], 750, 1050, { x: 60 / 750, y: 205 / 1050, width: 630 / 750, height: 440 / 1050 });
    expect(new Set(roles)).toEqual(new Set(["title", "art", "type", "rarity", "text", "stats"]));
    expect(hiddenTexts).toEqual(["05_texte_nom", "23_texte_stats"]);
    // Zone d'illustration à l'emplacement du calque « illustration » (vide → fenêtre détectée), sous le cadre image
    const names = payload.layers.map((l) => l.name);
    expect(names.indexOf("Zone : illustration")).toBeLessThan(names.indexOf("13_cadre_image"));

    const s = defaultWizardState();
    s.frame = { kind: "frame", origin: "import", name: "Calques", payload };
    s.texts = { ...s.texts, title: "Fée des pinceaux", stats: "3/3" };
    s.art.image = { assetId: "a_art", dataUrl: "data:image/png;base64,BBBB", meta: meta("a_art") };
    const { card } = buildWizardCard(s);
    const ls = card.faces[0]!.layers;
    const t = texts(ls);
    const title = t.find((l) => l.role === "title")!;
    const k = mmToDoc(63) / 750;
    expect(title.text).toBe("Fée des pinceaux");
    expect(title.y).toBeGreaterThan(86 * k);
    expect(title.y).toBeLessThan(186 * k);
    expect(t.find((l) => l.role === "stats")!.text).toBe("3/3");
    // Le symbole du cadre est masqué et remplacé à la même place
    let frameSym: Layer | null = null;
    walkLayers(ls, (l) => { if (l.type === "image" && l.role === "rarity") frameSym = l; });
    expect(frameSym!.visible).toBe(false);
    const sym = ls.find((l) => l.role === "rarity" && l.type === "group")!;
    expect(sym).toBeDefined();
    // Symbole « aucun » : celui du cadre reste visible
    s.symbol.mode = "none";
    let kept: Layer | null = null;
    walkLayers(buildWizardCard(s).card.faces[0]!.layers, (l) => { if (l.type === "image" && l.role === "rarity") kept = l; });
    expect(kept!.visible).toBe(true);
    expect(projectSchema.safeParse(createProject("x", card)).success).toBe(true);
  });
});

describe("toutes les options de cadre et de modification", () => {
  it("cadres classiques : couleur, hybride, or, bordure, époque", async () => {
    const { classicStyle, getStyle } = await import("../templates/styles");
    expect(classicStyle("U", "black", "modern").frame.kind).toBe("linear");
    expect(classicStyle("WU", "white", "modern").frame).toMatchObject({ kind: "linear", angle: 0 });
    expect(classicStyle("WUB", "gold", "old").name).toContain("Or");
    expect(classicStyle("G", "none", "future").borderless).toBe(true);
    expect(getStyle("classic:R:silver:old").id).toBe("classic:R:silver:old");
  });

  it("chaque effet et chaque famille produit une carte valide", async () => {
    const { FRAME_EFFECTS } = await import("../templates/effects");
    const { CARD_TYPES } = await import("../templates/cardTypes");
    for (const t of CARD_TYPES) {
      for (const e of Object.keys(FRAME_EFFECTS)) {
        const s = defaultWizardState();
        s.frame = { kind: "template", typeId: t.id, styleId: "classic:WU:black:modern", effects: [e as never] };
        s.texts = textsForType(t.id, s.texts);
        const { card } = buildWizardCard(s);
        const r = projectSchema.safeParse(createProject("x", card));
        expect(r.success, `${t.id} + ${e}`).toBe(true);
      }
    }
  });

  it("effets : couronne, ciel étoilé, sans texte, art étendu, marge d'impression", () => {
    const s = defaultWizardState();
    s.frame = { kind: "template", typeId: "creature", styleId: "classic:W:black:modern", effects: ["legendary", "nyx", "textless", "extended"], printMargin: true };
    const { card } = buildWizardCard(s);
    const ls = card.faces[0]!.layers;
    expect(ls.some((l) => l.name === "Couronne légendaire")).toBe(true);
    expect(ls.some((l) => l.name === "Ciel étoilé")).toBe(true);
    expect(ls.some((l) => l.role === "text")).toBe(false);
    const art = ls.find((l) => l.role === "art" && l.type === "rect")!;
    expect(art.type !== "group" && art.x).toBe(0);
    expect(card.bleedMm).toBeCloseTo(3.175);
  });

  it("bataille à l'horizontale avec défense ; textes, symbole, filigrane, collectionneur", () => {
    const s = defaultWizardState();
    s.frame = { kind: "template", typeId: "battle", styleId: "classic:R:black:modern" };
    s.texts = textsForType("battle", s.texts);
    s.texts.nickname = "Le Siège";
    s.texts.dateStamp = "12/12/2026";
    s.texts.rules = "Effet. (Texte de rappel.)";
    s.textOptions = { rulesScale: 1.2, hideReminder: true };
    s.symbol.offsetX = -1;
    s.watermark = { ...s.watermark, mode: "letters", letters: "ar", colorLeft: "#2B5F92", colorRight: "#9C3A25" };
    s.collector = { ...s.collector, newStyle: true, artist: "Camille", number: "42", serial: "042/500" };
    const { card } = buildWizardCard(s);
    expect(card.widthMm).toBe(88);
    const all: Layer[] = [];
    walkLayers(card.faces[0]!.layers, (l) => { all.push(l); });
    const t = (name: string) => all.find((l): l is TextLayer => l.type === "text" && l.name === name);
    expect(all.find((l) => l.type === "text" && l.role === "title")!.type === "text" && (all.find((l) => l.type === "text" && l.role === "title") as TextLayer).text).toBe("Le Siège");
    expect(t("Nom d'origine")!.text).toBe("Nom de la carte");
    expect(t("Tampon de date")!.text).toBe("12/12/2026");
    expect((all.find((l) => l.type === "text" && l.role === "text") as TextLayer).text).toBe("Effet.");
    expect(t("Défense")!.text).toBe("5");
    expect(t("Filigrane")!.text).toBe("AR");
    expect(t("Numéro de série")!.text).toBe("042/500");
    expect(t("Infos de collection")!.text).toBe("R 0042\nARC • FR  ✒ Camille");
  });
});

describe("sans texte", () => {
  it("la ligne de type descend avec sa zone", () => {
    const s = defaultWizardState();
    s.frame = { kind: "template", typeId: "creature", styleId: "classic:W:black:modern", effects: ["textless"] };
    const ls = buildWizardCard(s).card.faces[0]!.layers;
    const zone = ls.find((l) => l.role === "type" && l.type === "rect")!;
    const txt = ls.find((l) => l.role === "type" && l.type === "text")!;
    expect(txt.type !== "group" && zone.type !== "group" && txt.y > zone.y && txt.y < zone.y + zone.height).toBe(true);
  });
});

describe("jeu d'icônes personnel", () => {
  const icon = (code: string) => ({ assetId: `icon-${code}`, dataUrl: `data:image/png;base64,${code}`, meta: { id: `icon-${code}`, name: `${code}.png`, mime: "image/png", width: 64, height: 64, bytes: 10 } });
  it("remplace les pastilles du coût et affiche les icônes dans les règles", () => {
    const s: WizardState = { ...defaultWizardState(), icons: { enabled: true, set: { W: icon("W"), T: icon("T"), "2": icon("2") } } };
    s.texts = { ...s.texts, mana: "{2}{W}{U}", rules: "{T} : ajoutez {W}. {Q} reste du texte." };
    const r = buildWizardCard(s);
    const all: Layer[] = [];
    walkLayers(r.card.faces[0]!.layers, (l) => all.push(l));
    const mana = all.find((l) => l.role === "mana")!;
    expect(mana.type).toBe("group");
    const kids = (mana as Extract<Layer, { type: "group" }>).children;
    expect(kids.filter((k) => k.type === "image").map((k) => (k as Extract<Layer, { type: "image" }>).assetId)).toEqual(["icon-2", "icon-W"]);
    expect(kids.some((k) => k.type === "ellipse")).toBe(true); // {U} sans icône : pastille d'origine
    const rules = all.find((l): l is TextLayer => l.type === "text" && l.role === "text")!;
    expect(rules.symbols).toEqual({ T: "icon-T", W: "icon-W" });
    expect(Object.keys(r.assetData).sort()).toEqual(["icon-2", "icon-T", "icon-W"]);
    const p = createProject("Icônes", r.card);
    p.assets = r.assets;
    const res = projectSchema.safeParse(p);
    expect(res.success, res.success ? "" : res.error.message).toBe(true);
  });
  it("désactivé : rien ne change", () => {
    const s: WizardState = { ...defaultWizardState(), icons: { enabled: false, set: { W: icon("W") } } };
    s.texts = { ...s.texts, rules: "{W}" };
    const r = buildWizardCard(s);
    expect(Object.keys(r.assetData)).toEqual([]);
  });
});

describe("réglages manuels des zones", () => {
  const find = (s: WizardState, pred: (l: Layer) => boolean) => {
    const all: Layer[] = [];
    walkLayers(buildWizardCard(s).card.faces[0]!.layers, (l) => all.push(l));
    return all.find(pred)!;
  };
  it("déplace, agrandit et aligne une zone de texte ; met le coût de mana à l'échelle", () => {
    const base = defaultWizardState();
    const W = mmToDoc(63), H = mmToDoc(88);
    const t0 = find(base, (l) => l.type === "text" && l.role === "title") as TextLayer;
    const m0 = find(base, (l) => l.role === "mana") as Extract<Layer, { type: "group" }>;
    const s: WizardState = { ...base, adjust: { title: { dx: 2, dy: -1, scale: 1.2, align: "center" }, mana: { dx: 0, dy: 1, scale: 0.8 } } };
    const t1 = find(s, (l) => l.type === "text" && l.role === "title") as TextLayer;
    expect(t1.x - t0.x).toBeCloseTo(W * 0.02);
    expect(t1.fontSize).toBeCloseTo(t0.fontSize * 1.2);
    expect(t1.align).toBe("center");
    // Centre vertical de la ligne conservé, puis décalé de -1 %
    expect(t1.y + (t1.fontSize * t1.lineHeight) / 2 - (t0.y + (t0.fontSize * t0.lineHeight) / 2)).toBeCloseTo(-H * 0.01);
    const m1 = find(s, (l) => l.role === "mana") as Extract<Layer, { type: "group" }>;
    expect(m1.scaleX).toBeCloseTo(m0.scaleX * 0.8);
    const p = createProject("Réglages", buildWizardCard(s).card);
    expect(projectSchema.safeParse(p).success).toBe(true);
  });
  it("règle la taille et la hauteur des icônes dans les textes", () => {
    const icon = { assetId: "icon-T", dataUrl: "data:image/png;base64,AA", meta: { id: "icon-T", name: "T.png", mime: "image/png", width: 8, height: 8, bytes: 2 } };
    const s: WizardState = { ...defaultWizardState(), icons: { enabled: true, set: { T: icon } }, inlineIcons: { scale: 1.3, offsetY: 0.1 } };
    s.texts = { ...s.texts, rules: "{T} : piochez." };
    const rules = find(s, (l) => l.type === "text" && l.role === "text") as TextLayer;
    expect(rules.symbolScale).toBeCloseTo(1.3);
    expect(rules.symbolOffsetY).toBeCloseTo(0.1);
  });
});

describe("réglage de l'illustration", () => {
  it("déplace et agrandit l'image, pas le cadre", () => {
    const img = { assetId: "art1", dataUrl: "data:image/png;base64,AA", meta: { id: "art1", name: "a.png", mime: "image/png", width: 100, height: 80, bytes: 2 } };
    const s0: WizardState = { ...defaultWizardState(), art: { ...defaultWizardState().art, image: img } };
    const s1: WizardState = { ...s0, adjust: { art: { dx: 0, dy: 2, scale: 1.1 } } };
    const pick = (s: WizardState) => buildWizardCard(s).card.faces[0]!.layers;
    const a0 = pick(s0).find((l) => l.type === "image" && l.role === "art") as Extract<Layer, { type: "image" }>;
    const l1 = pick(s1);
    const a1 = l1.find((l) => l.type === "image" && l.role === "art") as Extract<Layer, { type: "image" }>;
    expect(a1.width).toBeCloseTo(a0.width * 1.1);
    expect(a1.y + a1.height / 2 - (a0.y + a0.height / 2)).toBeCloseTo(mmToDoc(88) * 0.02);
    expect(a1.crop).toEqual(a0.crop);
    const z0 = pick(s0).find((l) => l.type !== "image" && l.role === "art")!;
    const z1 = l1.find((l) => l.type !== "image" && l.role === "art")!;
    expect(z1).toMatchObject({ x: (z0 as Extract<Layer, { type: "rect" }>).x, y: (z0 as Extract<Layer, { type: "rect" }>).y });
  });
});

describe("bas de carte vide", () => {
  it("n'écrit rien quand tous les champs sont vidés et la lettre de rareté masquée", () => {
    const s = defaultWizardState();
    s.texts = { ...s.texts, signature: "" };
    s.collector = { ...s.collector, number: "", total: "", setCode: "", language: "", year: "", setName: "", note: "", rarityLetter: false };
    const all: Layer[] = [];
    walkLayers(buildWizardCard(s).card.faces[0]!.layers, (l) => all.push(l));
    const names = all.map((l) => l.name);
    expect(names).not.toContain("Infos de collection");
    expect(names).not.toContain("Mention de collection");
    expect(all.some((l) => l.role === "signature")).toBe(false);
    // Lettre seule si on la garde
    s.collector.rarityLetter = true;
    const again: Layer[] = [];
    walkLayers(buildWizardCard(s).card.faces[0]!.layers, (l) => again.push(l));
    expect((again.find((l) => l.name === "Infos de collection") as TextLayer).text).toBe("R");
  });
});
