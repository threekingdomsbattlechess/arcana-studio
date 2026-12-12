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
