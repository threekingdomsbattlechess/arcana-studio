/** Phase 2 : modèles, recto/verso, éditeur de cadres, bibliothèque, masques, export avancé. */
import { test, expect, type Page } from "@playwright/test";
import { PNG } from "pngjs";
import { CARD_H, CARD_W, download, drag, exportPng, layersOf, newProject, pdfPageCount, pixel, readProject, selectLayer, setField, toScreen } from "./helpers";

async function openExport(page: Page) {
  await page.getByTestId("btn-export").click();
}

test("modèle : créature × pastel, champs éditables et rôles", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-templates").click();
  await page.getByTestId("type-creature").click();
  await page.getByTestId("style-pastel").click();
  await expect(page.getByTestId("template-preview")).toBeVisible();
  await page.getByTestId("template-new").click();
  await expect(page.getByTestId("layer-row-Force / Endurance")).toBeVisible();
  const layers = await layersOf(page);
  expect(layers.find((l) => l.name === "Zone d'illustration")!.role).toBe("art");
  // Tout reste modifiable : on change la couleur du contour extérieur uniquement
  await selectLayer(page, "Contour extérieur");
  await page.getByTestId("prop-fill-kind").selectOption("solid");
  const after = await layersOf(page);
  expect(after.find((l) => l.name === "Contour extérieur")!.fill).toMatchObject({ kind: "solid" });
  expect(after.find((l) => l.name === "Titre")).toEqual(layers.find((l) => l.name === "Titre"));
  // Appliquer un autre style au recto actuel
  await page.getByTestId("btn-templates").click();
  await page.getByTestId("type-planeswalker").click();
  await page.getByTestId("style-futuriste").click();
  await page.getByTestId("template-replace").click();
  await expect(page.getByTestId("layer-row-Loyauté")).toBeVisible();
});

test("recto/verso : ajout, édition séparée, export des deux faces en PNG et PDF", async ({ page }) => {
  await newProject(page, { starter: true });
  await page.getByTestId("add-verso").click();
  await page.getByTestId("verso-blank").click();
  await expect(page.getByTestId("face-tab-Verso")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("tool-star").click();
  await page.mouse.click(...(Object.values(await toScreen(page, 372, 520)).slice(0, 2) as [number, number]));
  const { project } = await readProject(page);
  const faces = project.cards[0]!.faces;
  expect(faces).toHaveLength(2);
  expect(faces[1]!.layers.map((l) => l.type)).toEqual(["star"]);
  expect(faces[0]!.layers).toHaveLength(9);
  await page.getByTestId("face-tab-Recto").click();
  await expect(page.getByTestId("layer-row-Titre")).toBeVisible();

  // PNG des deux faces : deux fichiers
  await openExport(page);
  await page.getByTestId("export-faces").selectOption("both");
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  await page.getByTestId("do-export").click();
  await expect.poll(() => downloads.length).toBe(2);
  expect(downloads.sort()).toEqual([expect.stringContaining("Recto"), expect.stringContaining("Verso")]);

  // PDF recto/verso : deux pages
  await openExport(page);
  await page.getByTestId("export-format").selectOption("pdf");
  await page.getByTestId("export-faces").selectOption("both");
  const pdf = await download(page, () => page.getByTestId("do-export").click());
  expect(pdf.buf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdfPageCount(pdf.buf)).toBe(2);
  // Suppression du verso (annulable)
  await page.getByTestId("remove-verso").click();
  await expect(page.getByTestId("face-tab-Verso")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("face-tab-Verso")).toBeVisible();
});

test("éditeur de cadres : ouvertures transparentes, bibliothèque, utilisation sans modifier l'original", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-frame").click();
  await page.getByTestId("create-project").click();
  await expect(page.getByTestId("frame-mode")).toBeVisible();
  await page.getByTestId("tool-zones").click();
  await page.getByTestId("zone-outer").click();
  await page.getByTestId("tool-zones").click();
  await page.getByTestId("zone-opening").click();
  // Export du cadre seul : l'ouverture est réellement transparente
  const frameOnly = await exportPng(page, { transparent: true });
  expect(pixel(frameOnly.png, CARD_W / 2, CARD_H * 0.34).a).toBe(0);
  expect(pixel(frameOnly.png, 20, CARD_H * 0.34).a).toBe(255);
  // Enregistrement dans la bibliothèque
  await page.getByTestId("save-frame").click();
  await page.getByTestId("library-name").fill("Sakura");
  await page.getByTestId("library-name").press("Enter");
  await page.getByTestId("confirm-save-library").click();
  await expect(page.getByTestId("toast").last()).toContainText("Sakura");

  // Nouvelle carte avec une illustration rouge, puis on applique le cadre
  await newProject(page, { background: "white" });
  await page.getByTestId("tool-rect").click();
  await drag(page, await toScreen(page, 0, 0), await toScreen(page, CARD_W, CARD_H));
  await page.getByTestId("prop-fill-color").click();
  await page.getByTestId("color-hex").fill("#FF0000");
  await page.getByTestId("color-hex").press("Enter");
  await page.keyboard.press("Escape");
  await page.getByTestId("btn-library").click();
  await page.getByTestId("library-tab-frame").click();
  await page.getByTestId("library-item-Sakura").getByTestId("library-use").click();
  const layers = await layersOf(page);
  const frame = layers[layers.length - 1]!;
  expect(frame.type).toBe("group");
  expect(frame.isolate).toBe(true);
  const card = await exportPng(page, { transparent: false });
  // Par l'ouverture du cadre, on voit l'illustration rouge (la découpe ne perce que le cadre)
  expect(pixel(card.png, CARD_W / 2, CARD_H * 0.34)).toMatchObject({ r: 255, g: 0, b: 0, a: 255 });
  // Sur la bordure, on voit le cadre
  const border = pixel(card.png, 20, CARD_H * 0.34);
  expect(border.r).toBeLessThan(60);

  // Modifier la copie ne touche pas l'original de la bibliothèque
  await setField(page, "prop-opacity", "40");
  await page.getByTestId("btn-library").click();
  const exported = await download(page, () => page.getByTestId("library-item-Sakura").getByTestId("library-export").click());
  const item = JSON.parse(exported.buf.toString());
  expect(item.kind).toBe("arcana-studio-library-item");
  expect(item.payload.kind).toBe("frame");
  expect(item.payload.data.layers.map((l: { name: string }) => l.name)).toEqual(["Contour extérieur", "Ouverture transparente"]);
  expect(item.payload.data.layers.every((l: { opacity: number }) => l.opacity === 1)).toBe(true);

  // Import du fichier de cadre (nouvelle ressource), recherche
  await page.getByTestId("library-import-input").setInputFiles({ name: "sakura.arcana-frame.json", mimeType: "application/json", buffer: exported.buf });
  await expect(page.getByTestId("library-items").locator("li")).toHaveCount(2);
  await page.getByTestId("library-search").fill("zzz");
  await expect(page.getByTestId("library-items").locator("li")).toHaveCount(0);
  await page.getByTestId("library-search").fill("saku");
  await expect(page.getByTestId("library-items").locator("li")).toHaveCount(2);
});

test("masque : la forme du dessus découpe le groupe", async ({ page }) => {
  await newProject(page, { background: "white" });
  await page.getByTestId("tool-rect").click();
  await drag(page, await toScreen(page, 100, 100), await toScreen(page, 600, 600));
  await page.getByTestId("tool-ellipse").click();
  await drag(page, await toScreen(page, 250, 250), await toScreen(page, 450, 450));
  await page.keyboard.press("Control+a");
  await page.getByTestId("make-mask").click();
  const layers = await layersOf(page);
  expect(layers).toHaveLength(1);
  expect(layers[0]!.isolate).toBe(true);
  const { png } = await exportPng(page, { transparent: false });
  // Dans l'ellipse : couleur du rectangle (violet par défaut)
  const inside = pixel(png, 350, 350);
  expect(inside).toMatchObject({ r: 124, g: 92, b: 255 });
  // Dans le rectangle mais hors de l'ellipse : masqué → fond blanc
  expect(pixel(png, 120, 120)).toEqual({ r: 255, g: 255, b: 255, a: 255 });
});

test("export avancé : SVG vectoriel, fond perdu, planche A4", async ({ page }) => {
  await newProject(page, { starter: true });
  // Une découpe pour vérifier le masque SVG
  await page.getByTestId("tool-zones").click();
  await page.getByTestId("zone-opening").click();
  await openExport(page);
  await page.getByTestId("export-format").selectOption("svg");
  const svg = await download(page, () => page.getByTestId("do-export").click());
  const text = svg.buf.toString();
  expect(svg.name).toMatch(/\.svg$/);
  expect(text).toContain('width="63mm"');
  expect(text).toContain("Nom de la carte");
  expect(text).toContain("<linearGradient");
  expect(text).toMatch(/<mask id="m\d+"/);
  // Fond perdu : 69 × 94 mm à 300 DPI
  await openExport(page);
  await page.getByTestId("export-bleed").check();
  const bleed = await download(page, () => page.getByTestId("do-export").click());
  const png = PNG.sync.read(bleed.buf);
  expect([png.width, png.height]).toEqual([815, 1110]);
  // Planche A4 : 3 × 3 cartes, 12 exemplaires → 2 pages
  await openExport(page);
  await page.getByTestId("export-format").selectOption("pdf");
  await page.getByTestId("export-pdf-layout").selectOption("A4");
  await setField(page, "export-copies", "12");
  await expect(page.getByTestId("sheet-info")).toContainText("3 × 3 = 9");
  const sheet = await download(page, () => page.getByTestId("do-export").click());
  expect(pdfPageCount(sheet.buf)).toBe(2);
});

test("variante d'un cadre : nouvelle ressource qui garde la référence à l'original", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-frame").click();
  await page.getByTestId("create-project").click();
  await page.getByTestId("tool-zones").click();
  await page.getByTestId("zone-outer").click();
  await page.getByTestId("save-frame").click();
  await page.getByTestId("library-name").fill("Origine");
  await page.getByTestId("library-name").press("Enter");
  await page.getByTestId("confirm-save-library").click();
  await expect(page.getByTestId("confirm-save-library")).toBeHidden();
  await page.getByTestId("btn-library").click();
  await page.getByTestId("library-item-Origine").getByRole("button", { name: "Variante" }).click();
  await expect(page.getByTestId("frame-mode")).toBeVisible();
  await page.getByTestId("tool-zones").click();
  await page.getByTestId("zone-ornament").click();
  await page.getByTestId("save-frame").click();
  await page.getByTestId("library-name").fill("Ma variante");
  await page.getByTestId("library-name").press("Enter");
  await page.getByTestId("confirm-save-library").click();
  await expect(page.getByTestId("confirm-save-library")).toBeHidden();
  await page.getByTestId("btn-library").click();
  await expect(page.getByTestId("library-item-Ma variante")).toContainText("Variante de « Origine »");
  await expect(page.getByTestId("library-items").locator("li")).toHaveCount(2);
  // Modifier puis réenregistrer la variante crée une version restaurable
  await page.keyboard.press("Escape");
  await page.getByTestId("tool-zones").click();
  await page.getByTestId("zone-title").click();
  await page.getByTestId("save-frame").click();
  await page.getByTestId("confirm-save-library").click();
  await expect(page.getByTestId("confirm-save-library")).toBeHidden();
  await page.getByTestId("btn-library").click();
  await expect(page.getByTestId("library-item-Ma variante").getByRole("button", { name: "Versions (1)" })).toBeEnabled();
});
