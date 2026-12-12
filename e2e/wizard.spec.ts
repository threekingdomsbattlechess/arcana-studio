/**
 * Créateur de carte pas à pas (5 étapes) : cadre, textes, illustration,
 * symbole d'extension, infos de collection. La carte finale est une carte normale.
 */
import { test, expect } from "@playwright/test";
import { CARD_W, CARD_H, exportPng, makeTestPng, readProject, type AnyLayer } from "./helpers";

const flat = (ls: AnyLayer[]): AnyLayer[] => ls.flatMap((l) => [l, ...flat((l.children as AnyLayer[] | undefined) ?? [])]);

test("créer une carte en 5 étapes depuis un modèle original, puis la modifier dans l'éditeur", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-wizard").click();
  await expect(page.getByTestId("card-wizard")).toBeVisible();
  await expect(page.getByTestId("wizard-preview")).toBeVisible();

  // 1. Cadre
  await page.getByTestId("wizard-type").selectOption("creature");
  await page.getByTestId("wizard-look-styles").click();
  await page.getByTestId("wizard-style-futuriste").click();
  await page.getByTestId("wizard-next").click();

  // 2. Zones de texte
  await expect(page.getByTestId("wizard-step-texts")).toHaveAttribute("aria-current", "step");
  await page.getByTestId("wizard-title").fill("Sentinelle de verre");
  await page.getByTestId("wizard-mana").fill("{3}{U}{W/U}");
  await page.getByTestId("wizard-type-line").fill("Créature — Golem");
  await page.getByTestId("wizard-rules").fill("Défenseur\nQuand la Sentinelle arrive, piochez une carte.");
  await page.getByTestId("wizard-flavor").fill("Elle ne dort jamais.");
  await page.getByTestId("wizard-stats").fill("1/6");
  await page.getByTestId("wizard-signature").fill("Illustration : Camille");
  await page.getByTestId("wizard-next").click();

  // 3. Illustration (fichier importé) + recadrage
  await page.getByTestId("wizard-art-file").setInputFiles({ name: "golem.png", mimeType: "image/png", buffer: makeTestPng() });
  await expect(page.getByTestId("wizard-art-controls")).toContainText("golem");
  await page.getByTestId("wizard-art-zoom").fill("2");
  await page.getByTestId("wizard-art-x").fill("-1");
  await page.getByTestId("wizard-next").click();

  // 4. Symbole d'extension
  await page.getByTestId("wizard-symbol-mode-generated").click();
  await page.getByTestId("wizard-shape-star").click();
  await page.getByTestId("wizard-symbol-letters").fill("sv");
  await page.getByTestId("wizard-rarity").selectOption("mythic");
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-watermark")).toHaveAttribute("aria-current", "step");
  await page.getByTestId("wizard-next").click();

  // 5. Collectionneur
  await page.getByTestId("wizard-number").fill("007");
  await page.getByTestId("wizard-total").fill("120");
  await page.getByTestId("wizard-set-code").fill("VRR");
  await page.getByTestId("wizard-language").fill("fr");
  await page.getByTestId("wizard-set-name").fill("Verre et ruines");
  await page.getByTestId("wizard-year").fill("2026");
  await page.getByTestId("wizard-note").fill("Création perso");
  await page.getByTestId("wizard-finish").click();

  // La carte s'ouvre dans l'éditeur, en calques éditables
  await expect(page.getByTestId("card-wizard")).toHaveCount(0);
  await expect(page.getByTestId("workspace").locator("canvas").first()).toBeVisible();
  await expect(page.getByTestId("save-status")).toHaveText("Enregistré");
  const { project, assetData } = await readProject(page);
  const card = project.cards[0] as unknown as { name: string; metadata: Record<string, string>; faces: { layers: AnyLayer[] }[] };
  expect(card.name).toBe("Sentinelle de verre");
  expect(card.metadata).toMatchObject({ rarity: "mythic", number: "007", cardType: "creature", wizard: "1" });
  expect((project as unknown as { collection: { name: string; code: string } }).collection).toMatchObject({ name: "Verre et ruines", code: "VRR" });
  const layers = card.faces[0]!.layers;
  const all = flat(layers);
  const txt = (role: string) => all.find((l) => l.type === "text" && l.role === role)?.text;
  expect(txt("title")).toBe("Sentinelle de verre");
  expect(txt("type")).toBe("Créature — Golem");
  expect(txt("text")).toContain("Défenseur");
  expect(txt("flavor")).toBe("Elle ne dort jamais.");
  expect(txt("stats")).toBe("1/6");
  expect(txt("signature")).toBe("Illustration : Camille");
  const mana = layers.find((l) => l.role === "mana")!;
  expect(flat((mana.children as AnyLayer[])).filter((l) => l.type === "text").map((l) => l.text)).toEqual(["3", "U", "W/U"]);
  const sym = layers.find((l) => l.role === "rarity")!;
  expect(flat(sym.children as AnyLayer[]).find((l) => l.type === "text")!.text).toBe("SV");
  expect(all.find((l) => l.name === "Infos de collection")!.text).toBe("007/120 M\nVRR · FR");
  expect(all.find((l) => l.name === "Mention de collection")!.text).toBe("Création perso · Verre et ruines 2026");
  // Illustration au-dessus de la zone d'illustration, zoomée et calée à gauche
  const img = layers.find((l) => l.type === "image")!;
  const zone = layers.find((l) => l.role === "art" && l.type === "rect")!;
  expect(layers.indexOf(img)).toBe(layers.indexOf(zone) + 1);
  expect([img.x, img.y, img.width, img.height]).toEqual([zone.x, zone.y, zone.width, zone.height]);
  const crop = img.crop as { x: number; width: number };
  expect(crop.x).toBeCloseTo(0, 3);
  expect(Object.keys(assetData)).toContain(img.assetId as string);

  // Le rendu exporté contient bien l'illustration (moitié gauche rouge de l'image de test)
  const { png } = await exportPng(page);
  const px = (x: number, y: number) => { const i = (Math.round(y) * png.width + Math.round(x)) * 4; return [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!]; };
  const sx = png.width / CARD_W, sy = png.height / CARD_H;
  const [r, , b] = px((zone.x + zone.width * 0.3) * sx, (zone.y + zone.height / 2) * sy);
  expect(r).toBeGreaterThan(180);
  expect(b).toBeLessThan(60);

  // Modifiable ensuite comme toute carte : le titre est un calque texte normal
  await page.getByTestId("layer-row-Titre").click();
  await page.getByTestId("prop-text").fill("Sentinelle de cristal");
  await page.getByTestId("prop-text").blur();
  const after = flat((await readProject(page)).project.cards[0]!.faces[0]!.layers);
  expect(after.find((l) => l.type === "text" && l.role === "title")!.text).toBe("Sentinelle de cristal");
});

test("pas à pas avec un cadre de la bibliothèque ; ajout au projet ouvert", async ({ page }) => {
  // Un cadre dans la bibliothèque
  await page.goto("/");
  await page.getByTestId("start-frame").click();
  await page.getByTestId("create-project").click();
  await expect(page.getByTestId("frame-mode")).toBeVisible();
  for (const z of ["zone-outer", "zone-opening", "zone-title", "zone-type", "zone-text"]) {
    await page.getByTestId("tool-zones").click();
    await page.getByTestId(z).click();
  }
  await page.getByTestId("save-frame").click();
  await page.getByTestId("library-name").fill("Cadre étapes");
  await page.getByTestId("library-name").press("Enter");
  await page.getByTestId("confirm-save-library").click();
  await expect(page.getByTestId("toast").last()).toContainText("Cadre étapes");

  // Depuis la bibliothèque : « Pas à pas » ouvre l'assistant à l'étape 2, cadre choisi
  await page.getByTestId("btn-library").click();
  await page.getByTestId("library-tab-frame").click();
  await page.getByTestId("library-item-Cadre étapes").getByTestId("library-wizard").click();
  await expect(page.getByTestId("wizard-step-texts")).toHaveAttribute("aria-current", "step");
  await page.getByTestId("wizard-step-frame").click();
  await expect(page.getByTestId("wizard-frame-chosen")).toContainText("Cadre étapes");
  await page.getByTestId("wizard-step-texts").click();
  await page.getByTestId("wizard-title").fill("Golem des forges");
  await page.getByTestId("wizard-mana").fill("4R");
  await page.getByTestId("wizard-flavor").fill("Le feu le façonne.");
  await page.getByTestId("wizard-step-art").click();
  await page.getByTestId("wizard-art-file").setInputFiles({ name: "forge.png", mimeType: "image/png", buffer: makeTestPng() });
  await expect(page.getByTestId("wizard-art-controls")).toBeVisible();
  await page.getByTestId("wizard-step-symbol").click();
  await page.getByTestId("wizard-symbol-mode-image").click();
  await page.getByTestId("wizard-symbol-file").setInputFiles({ name: "symbole.png", mimeType: "image/png", buffer: makeTestPng() });
  await page.getByTestId("wizard-step-collector").click();
  await page.getByTestId("wizard-collector-color").selectOption("dark");
  // Le projet ouvert est le cadre (éditeur de cadres) : l'ajout n'est pas proposé
  await expect(page.getByTestId("wizard-add")).toHaveCount(0);
  await page.getByTestId("wizard-finish").click();
  await expect(page.getByTestId("card-wizard")).toHaveCount(0);
  await expect(page.getByTestId("save-status")).toHaveText("Enregistré");

  let proj = (await readProject(page)).project;
  let layers = proj.cards[0]!.faces[0]!.layers;
  const frame = layers.find((l) => l.type === "group" && l.name === "Cadre : Cadre étapes")!;
  const images = layers.filter((l) => l.type === "image");
  expect(images).toHaveLength(2); // illustration + symbole
  const art = images.find((l) => l.role === "art")!;
  expect(layers.indexOf(art)).toBeLessThan(layers.indexOf(frame));
  expect(layers.find((l) => l.role === "rarity")!.type).toBe("image");
  expect(flat(layers).find((l) => l.type === "text" && l.role === "title")!.text).toBe("Golem des forges");
  expect(flat(layers).find((l) => l.type === "text" && l.role === "flavor")!.text).toBe("Le feu le façonne.");
  expect(layers.filter((l) => l.role === "mana")).toHaveLength(1);
  expect(Object.keys(proj.assets)).toHaveLength(2);

  // Deuxième carte ajoutée au projet ouvert (collection)
  await page.getByTestId("btn-wizard").click();
  await page.getByTestId("wizard-step-texts").click();
  await page.getByTestId("wizard-title").fill("Deuxième carte");
  await page.getByTestId("wizard-add").click();
  await expect(page.getByTestId("card-wizard")).toHaveCount(0);
  proj = (await readProject(page)).project;
  expect(proj.cards).toHaveLength(2);
  layers = proj.cards[1]!.faces[0]!.layers;
  expect(flat(layers).find((l) => l.type === "text" && l.role === "title")!.text).toBe("Deuxième carte");
});

test("pas à pas : importer un cadre en image (fenêtre transparente détectée)", async ({ page }) => {
  const { PNG } = await import("pngjs");
  const f = new PNG({ width: 252, height: 352 });
  for (let y = 0; y < 352; y++) for (let x = 0; x < 252; x++) {
    const i = (252 * y + x) * 4;
    const win = x >= 20 && x < 232 && y >= 40 && y < 200;
    f.data[i] = 30; f.data[i + 1] = 160; f.data[i + 2] = 40; f.data[i + 3] = win ? 0 : 255;
  }
  await page.goto("/");
  await page.getByTestId("start-wizard").click();
  await page.getByTestId("wizard-source-import").click();
  await page.getByTestId("wizard-frame-file").setInputFiles({ name: "mon-cadre.png", mimeType: "image/png", buffer: PNG.sync.write(f) });
  await expect(page.getByTestId("wizard-frame-import-info")).toContainText("Fenêtre transparente détectée");
  await expect(page.getByTestId("wizard-frame-chosen")).toContainText("mon-cadre");
  await page.getByTestId("wizard-step-art").click();
  await page.getByTestId("wizard-art-file").setInputFiles({ name: "art.png", mimeType: "image/png", buffer: makeTestPng() });
  await expect(page.getByTestId("wizard-art-controls")).toBeVisible();
  await page.getByTestId("wizard-finish").click();
  await expect(page.getByTestId("card-wizard")).toHaveCount(0);

  const { project } = await readProject(page);
  const layers = project.cards[0]!.faces[0]!.layers;
  const frame = layers.find((l) => l.type === "group")!;
  const art = layers.find((l) => l.type === "image" && l.role === "art")!;
  expect(layers.indexOf(art)).toBeLessThan(layers.indexOf(frame));
  // Fenêtre détectée sur une version réduite, avec une marge d'une cellule (≈ 3 px sur 744)
  expect(Math.abs(art.x - (20 / 252) * CARD_W)).toBeLessThan(10);
  expect(Math.abs(art.y - (40 / 352) * CARD_H)).toBeLessThan(10);
  expect(art.x).toBeLessThanOrEqual((20 / 252) * CARD_W + 0.5);
  expect(Object.keys(project.assets)).toHaveLength(2);
  // Rendu : l'illustration est visible à travers la fenêtre, le cadre vert autour
  const { png } = await exportPng(page);
  const px = (x: number, y: number) => { const i = (Math.round(y * png.height) * png.width + Math.round(x * png.width)) * 4; return [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!]; };
  expect(px(0.3, 0.35)[0]).toBeGreaterThan(180); // moitié rouge de l'illustration
  expect(px(0.03, 0.8)[1]).toBeGreaterThan(130); // bord vert du cadre

  // Le cadre est aussi enregistré dans la bibliothèque
  await page.getByTestId("btn-library").click();
  await page.getByTestId("library-tab-frame").click();
  await expect(page.getByTestId("library-item-mon-cadre")).toBeVisible();
});

test("pas à pas : importer un cadre en plusieurs calques (archive ZIP)", async ({ page }) => {
  const { PNG } = await import("pngjs");
  const { zipSync } = await import("fflate");
  const W = 150, H = 210;
  const layer = (paint: (x: number, y: number) => [number, number, number, number] | null) => {
    const p = new PNG({ width: W, height: H });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = paint(x, y) ?? [0, 0, 0, 0];
      p.data.set(c, (W * y + x) * 4);
    }
    return new Uint8Array(PNG.sync.write(p));
  };
  const inArt = (x: number, y: number) => x >= 15 && x < 135 && y >= 45 && y < 130;
  const zip = zipSync({
    "calques/01_bordure.png": layer((x, y) => (inArt(x, y) ? null : [20, 20, 30, 255])),
    "calques/04_cartouche_nom.png": layer((x, y) => (x >= 10 && x < 140 && y >= 12 && y < 36 ? [250, 240, 235, 255] : null)),
    "calques/05_texte_nom.png": layer((x, y) => (x >= 15 && x < 70 && y >= 20 && y < 28 ? [0, 0, 0, 255] : null)),
    "calques/12_illustration.png": layer(() => null),
    "calques/17_symbole_edition.png": layer((x, y) => (x >= 120 && x < 132 && y >= 140 && y < 152 ? [200, 150, 250, 255] : null)),
    "__MACOSX/._01_bordure.png": new Uint8Array([1, 2, 3]),
  });
  await page.goto("/");
  await page.getByTestId("start-wizard").click();
  await page.getByTestId("wizard-source-import").click();
  await page.getByTestId("wizard-frame-file").setInputFiles({ name: "Mes calques.zip", mimeType: "application/zip", buffer: Buffer.from(zip) });
  const info = page.getByTestId("wizard-frame-import-info");
  await expect(info).toContainText("4 calque(s) importé(s)");
  await expect(info).toContainText("titre, illustration, symbole d'extension");
  await expect(info).toContainText("05_texte_nom");
  await page.getByTestId("wizard-step-texts").click();
  await page.getByTestId("wizard-title").fill("Titre en calques");
  await page.getByTestId("wizard-step-art").click();
  await page.getByTestId("wizard-art-file").setInputFiles({ name: "art.png", mimeType: "image/png", buffer: makeTestPng() });
  await expect(page.getByTestId("wizard-art-controls")).toBeVisible();
  await page.getByTestId("wizard-finish").click();
  await expect(page.getByTestId("card-wizard")).toHaveCount(0);

  const { project } = await readProject(page);
  const layers = project.cards[0]!.faces[0]!.layers;
  const frame = layers.find((l) => l.type === "group")!;
  const children = frame.children as AnyLayer[];
  expect(children.filter((l) => l.type === "image").map((l) => l.name)).toEqual(["01_bordure", "04_cartouche_nom", "05_texte_nom (texte d'exemple masqué)", "17_symbole_edition"]);
  // Calque recadré sur son contenu, à sa place sur la carte
  const cart = children.find((l) => l.name === "04_cartouche_nom")!;
  expect(cart.x).toBeCloseTo((10 / W) * CARD_W, 0);
  expect(cart.width).toBeCloseTo((130 / W) * CARD_W, 0);
  expect(children.find((l) => l.name.startsWith("05_texte_nom"))!.visible).toBe(false);
  // Symbole du cadre conservé par défaut
  expect(children.find((l) => l.name === "17_symbole_edition")!.visible).toBe(true);
  // Vrai titre modifiable dans le cartouche, illustration sous le cadre
  const title = layers.find((l) => l.type === "text" && l.role === "title")!;
  expect(title.text).toBe("Titre en calques");
  expect(title.y).toBeGreaterThan((12 / H) * CARD_H);
  expect(title.y).toBeLessThan((36 / H) * CARD_H);
  const art = layers.find((l) => l.type === "image" && l.role === "art")!;
  expect(layers.indexOf(art)).toBeLessThan(layers.indexOf(frame));
  expect(Math.abs(art.x - (15 / W) * CARD_W)).toBeLessThan(12);
});

test("pas à pas : cadre classique, effets, nouvelles mises en page, filigrane et options avancées", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-wizard").click();
  // Cadre classique hybride blanc/bleu, bordure or, légendaire + ciel étoilé
  await page.getByTestId("wizard-color-U").click();
  await page.getByTestId("wizard-border").selectOption("gold");
  await page.getByTestId("wizard-effect-legendary").click();
  await page.getByTestId("wizard-effect-nyx").click();
  await page.getByTestId("wizard-type").selectOption("adventure");
  await page.getByTestId("wizard-next").click();
  await page.getByTestId("wizard-nickname").fill("Le Veilleur");
  await page.getByTestId("wizard-date").fill("12 déc. 2026");
  await page.getByTestId("wizard-rules").fill("Vigilance (Attaquer ne la fait pas s'engager.)");
  await page.getByTestId("wizard-hide-reminder").check();
  await page.getByTestId("wizard-step-art").click();
  await page.getByTestId("wizard-art-file").setInputFiles({ name: "art.png", mimeType: "image/png", buffer: makeTestPng() });
  await page.getByTestId("wizard-art-rotation").fill("10");
  await page.getByTestId("wizard-art-gray").click();
  await expect(page.getByTestId("wizard-art-gray")).toBeChecked();
  await page.getByTestId("wizard-step-watermark").click();
  await page.getByTestId("wizard-wm-mode-shape").click();
  await page.getByTestId("wizard-wm-shape").nth(3).click();
  await page.getByTestId("wizard-wm-color-Bleu / Rouge").click();
  await page.getByTestId("wizard-step-collector").click();
  await page.getByTestId("wizard-new-style").check();
  await page.getByTestId("wizard-artist").fill("Camille");
  await page.getByTestId("wizard-serial").fill("042/500");
  await page.getByTestId("wizard-finish").click();
  await expect(page.getByTestId("card-wizard")).toHaveCount(0);

  const { project, assetData } = await readProject(page);
  const card = project.cards[0] as unknown as { metadata: Record<string, string>; faces: { layers: AnyLayer[] }[] };
  expect(card.metadata).toMatchObject({ cardType: "adventure", frameEffects: "legendary,nyx" });
  const all = flat(card.faces[0]!.layers);
  const names = all.map((l) => l.name);
  for (const n of ["Couronne légendaire", "Ciel étoilé", "Aventure", "Filigrane", "Numéro de série", "Nom d'origine", "Tampon de date"]) expect(names, n).toContain(n);
  expect(all.find((l) => l.type === "text" && l.role === "title")!.text).toBe("Le Veilleur");
  expect(all.find((l) => l.type === "text" && l.role === "text")!.text).toBe("Vigilance");
  expect(all.find((l) => l.name === "Infos de collection")!.text).toContain("✒ Camille");
  const img = all.find((l) => l.type === "image" && l.role === "art")!;
  expect(img.rotation).toBe(10);
  // Noir et blanc : l'image enregistrée est en niveaux de gris
  const { PNG } = await import("pngjs");
  const gray = PNG.sync.read(Buffer.from(assetData[img.assetId as string]!.split(",")[1]!, "base64"));
  expect(Math.abs(gray.data[0]! - gray.data[2]!)).toBeLessThan(3);

  // Bataille : carte à l'horizontale
  await page.getByTestId("btn-wizard").click();
  await page.getByTestId("wizard-type").selectOption("battle");
  await page.getByTestId("wizard-add").click();
  const p2 = (await readProject(page)).project.cards as unknown as { widthMm: number; heightMm: number; faces: { layers: AnyLayer[] }[] }[];
  expect([p2[1]!.widthMm, p2[1]!.heightMm]).toEqual([88, 63]);
  expect(flat(p2[1]!.faces[0]!.layers).find((l) => l.name === "Défense")!.text).toBe("5");
});

test("pas à pas : jeu d'icônes personnel (coût de mana et symboles dans les règles)", async ({ page }) => {
  const { PNG } = await import("pngjs");
  const { zipSync } = await import("fflate");
  const solidPng = (rgb: [number, number, number]) => {
    const p = new PNG({ width: 32, height: 32 });
    for (let i = 0; i < 32 * 32; i++) p.data.set([...rgb, 255], i * 4);
    return new Uint8Array(PNG.sync.write(p));
  };
  const zip = zipSync({ "icones/mana_w.png": solidPng([0, 0, 255]), "icones/tap.png": solidPng([0, 200, 0]), "icones/mystere.png": solidPng([255, 0, 255]) });
  await page.goto("/");
  await page.getByTestId("start-wizard").click();
  await page.getByTestId("wizard-next").click();
  await page.getByTestId("wizard-icons-toggle").click();
  await page.getByTestId("wizard-icons-file").setInputFiles({ name: "icones.zip", mimeType: "application/zip", buffer: Buffer.from(zip) });
  await expect(page.getByTestId("wizard-icon-W")).toBeVisible();
  await expect(page.getByTestId("wizard-icon-T")).toBeVisible();
  // Fichier au nom inconnu : on indique son symbole
  const unknown = page.getByTestId("wizard-icons-unknown");
  await expect(unknown).toContainText("mystere.png");
  await unknown.getByRole("textbox").fill("2");
  await unknown.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByTestId("wizard-icon-2")).toBeVisible();
  await page.getByTestId("wizard-mana").fill("{2}{W}");
  await page.getByTestId("wizard-rules").fill("{T} : gagnez 1 point de vie.");
  await page.getByTestId("wizard-finish").click();
  await expect(page.getByTestId("card-wizard")).toHaveCount(0);

  const { project, assetData } = await readProject(page);
  const all = flat(project.cards[0]!.faces[0]!.layers);
  const mana = all.find((l) => l.role === "mana")!;
  expect((mana.children as AnyLayer[]).filter((l) => l.type === "image")).toHaveLength(2);
  const rules = all.find((l) => l.type === "text" && l.role === "text")!;
  expect(rules.text).toBe("{T} : gagnez 1 point de vie.");
  const tId = (rules.symbols as Record<string, string>).T!;
  expect(assetData[tId]).toMatch(/^data:image\/png/);

  // Rendu réel : les icônes apparaissent sur l'image exportée
  const { png } = await exportPng(page);
  let green = 0, blue = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const [r, g, b] = [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!];
    if (r < 20 && g > 180 && g < 220 && b < 20) green++;
    if (r < 20 && g < 20 && b > 235) blue++;
  }
  expect(green).toBeGreaterThan(50);
  expect(blue).toBeGreaterThan(50);

  // Le jeu reste disponible pour la carte suivante
  await page.getByTestId("btn-wizard").click();
  await page.getByTestId("wizard-next").click();
  await page.getByTestId("wizard-icons-toggle").click();
  await expect(page.getByTestId("wizard-icon-W")).toBeVisible();
  await page.getByTestId("wizard-icons-clear").click();
  await expect(page.getByTestId("wizard-icon-W")).toHaveCount(0);
});

test("pas à pas : régler la position, la taille et l'alignement des zones", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-wizard").click();
  await page.getByTestId("wizard-next").click();
  const adjust = page.getByTestId("wizard-adjust");
  await adjust.getByTestId("wizard-adjust-zone").selectOption("stats");
  await adjust.getByTestId("wizard-adjust-x").fill("-2");
  await adjust.getByTestId("wizard-adjust-align-right").click();
  await expect(adjust.getByTestId("wizard-adjust-zone")).toContainText("Force / Endurance (ou loyauté) (modifiée)");
  await adjust.getByTestId("wizard-adjust-zone").selectOption("mana");
  await expect(adjust.getByTestId("wizard-adjust-align-center")).toHaveCount(0);
  await adjust.getByTestId("wizard-adjust-scale").fill("1.5");
  await adjust.getByTestId("wizard-adjust-zone").selectOption("title");
  await adjust.getByTestId("wizard-adjust-y").fill("1");
  await adjust.getByTestId("wizard-adjust-reset").click();
  await page.getByTestId("wizard-finish").click();
  await expect(page.getByTestId("card-wizard")).toHaveCount(0);

  const { project } = await readProject(page);
  const all = flat(project.cards[0]!.faces[0]!.layers);
  const stats = all.find((l) => l.type === "text" && l.role === "stats")!;
  expect(stats.align).toBe("right");
  const zone = all.find((l) => l.type === "rect" && l.role === "stats")!;
  expect((stats.x as number) - (zone.x as number)).toBeCloseTo(-0.02 * CARD_W, 0);
  expect(all.find((l) => l.role === "mana")!.scaleX).toBeCloseTo(1.5);
  // Titre rétabli : aucun décalage
  expect(all.find((l) => l.type === "text" && l.role === "title")!.align).not.toBe("center");
});

test("pas à pas : déplacer et agrandir l'illustration sans bouger le cadre", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-wizard").click();
  await page.getByTestId("wizard-step-art").click();
  await page.getByTestId("wizard-art-file").setInputFiles({ name: "art.png", mimeType: "image/png", buffer: makeTestPng() });
  const adjust = page.getByTestId("wizard-adjust");
  await expect(adjust.getByTestId("wizard-adjust-zone")).toBeHidden();
  await adjust.getByTestId("wizard-adjust-x").fill("3");
  await adjust.getByTestId("wizard-adjust-scale").fill("1.2");
  await page.getByTestId("wizard-finish").click();
  const all = flat((await readProject(page)).project.cards[0]!.faces[0]!.layers);
  const art = all.find((l) => l.type === "image" && l.role === "art")!;
  const zone = all.find((l) => l.type !== "image" && l.role === "art")!;
  expect(art.width as number).toBeCloseTo((zone.width as number) * 1.2, 0);
  const cxArt = (art.x as number) + (art.width as number) / 2, cxZone = (zone.x as number) + (zone.width as number) / 2;
  expect(cxArt - cxZone).toBeCloseTo(0.03 * CARD_W, 0);
});

test("pas à pas : glisser une zone de texte directement sur l'aperçu", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-wizard").click();
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-preview")).toBeVisible();
  const zone = page.getByTestId("wizard-zone-type");
  await expect(zone).toBeVisible();
  const box = (await page.getByTestId("wizard-preview-box").boundingBox())!;
  const z = (await zone.boundingBox())!;
  // Glisse de 5 % de la largeur vers la droite et 2 % vers le bas
  await page.mouse.move(z.x + 10, z.y + z.height / 2);
  await page.mouse.down();
  await page.mouse.move(z.x + 10 + box.width * 0.025, z.y + z.height / 2 + box.height * 0.01, { steps: 3 });
  await page.mouse.move(z.x + 10 + box.width * 0.05, z.y + z.height / 2 + box.height * 0.02, { steps: 3 });
  await page.mouse.up();
  await expect(zone).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("wizard-adjust-zone")).toHaveValue("type");
  // Flèche du clavier : déplacement fin
  await zone.press("ArrowRight");
  await page.getByTestId("wizard-adjust-align-center").click();
  const dx = Number(await page.getByTestId("wizard-adjust-x").inputValue());
  const dy = Number(await page.getByTestId("wizard-adjust-y").inputValue());
  expect(dx).toBeGreaterThan(4.5);
  expect(dx).toBeLessThan(6);
  expect(dy).toBeGreaterThan(1.3);
  expect(dy).toBeLessThan(2.7);
  await page.getByTestId("wizard-finish").click();
  const all = flat((await readProject(page)).project.cards[0]!.faces[0]!.layers);
  const type = all.find((l) => l.type === "text" && l.role === "type")!;
  const zoneRect = all.find((l) => l.type === "rect" && l.role === "type")!;
  const dxPct = (((type.x as number) - (zoneRect.x as number)) / CARD_W) * 100;
  expect(dxPct).toBeGreaterThan(dx);
  expect(type.align).toBe("center");
});
