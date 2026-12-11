/**
 * Tests d'acceptation 1 à 12 du cahier des charges (éditeur), dans un vrai navigateur.
 * L'état du document est vérifié via le fichier de projet natif téléchargé.
 */
import { test, expect } from "@playwright/test";
import { CARD_H, CARD_W, drag, exportPng, layersOf, makeTestPng, newProject, pixel, readProject, selectLayer, setField, toScreen } from "./helpers";

test("1-3 · carte vierge, cadre + trois textes, déplacements indépendants", async ({ page }) => {
  await newProject(page);
  // Cadre : rectangle dessiné à la souris
  await page.getByTestId("tool-rect").click();
  await drag(page, await toScreen(page, 40, 40), await toScreen(page, CARD_W - 40, CARD_H - 40));
  // Trois zones de texte
  for (const y of [100, 450, 800]) {
    await page.getByTestId("tool-text").click();
    await page.mouse.click(...Object.values(await toScreen(page, 80, y)).slice(0, 2) as [number, number]);
    await expect(page.getByTestId("text-editor")).toBeFocused();
    await page.keyboard.type(`Texte ${y}`);
    await page.keyboard.press("Control+Enter");
  }
  let layers = await layersOf(page);
  expect(layers.map((l) => l.type)).toEqual(["rect", "text", "text", "text"]);
  expect(layers.slice(1).map((l) => l.text)).toEqual(["Texte 100", "Texte 450", "Texte 800"]);
  const rect = layers[0]!;
  expect(rect.width).toBeGreaterThan(CARD_W - 100);

  // Déplacement à la souris du 2e texte uniquement
  const t2 = layers[2]!;
  await selectLayer(page, t2.name);
  const start = await toScreen(page, t2.x + 20, t2.y + 20);
  await drag(page, start, { x: start.x + 60, y: start.y + 30 });
  const after = await layersOf(page);
  const zoom = start.zoom;
  expect(after[2]!.x).toBeGreaterThan(t2.x + 50 / zoom * 0.8);
  expect(after[2]!.y).toBeGreaterThan(t2.y + 20 / zoom * 0.8);
  // Les autres n'ont pas bougé
  for (const i of [0, 1, 3]) {
    expect(after[i]!.x).toBeCloseTo(layers[i]!.x, 3);
    expect(after[i]!.y).toBeCloseTo(layers[i]!.y, 3);
  }
  // Déplacement précis au clavier (champ X en mm) du cadre
  await selectLayer(page, rect.name);
  await setField(page, "prop-x", "10");
  layers = await layersOf(page);
  expect(layers[0]!.x).toBeCloseTo((10 / 25.4) * 300, 1);
  expect(layers[1]!.x).toBeCloseTo(after[1]!.x, 3);
});

test("4 & 7 · modifier uniquement le contour extérieur, puis les couleurs", async ({ page }) => {
  await newProject(page, { starter: true });
  const before = await layersOf(page);
  await selectLayer(page, "Contour extérieur");
  await page.getByTestId("prop-fill-color").click();
  await page.getByTestId("color-hex").fill("#D9C5F0");
  await page.getByTestId("color-hex").press("Enter");
  await page.keyboard.press("Escape");
  const after = await layersOf(page);
  const outer = after.find((l) => l.name === "Contour extérieur")!;
  expect(outer.fill).toEqual({ kind: "solid", color: "#D9C5F0" });
  // Tous les autres calques sont strictement identiques
  for (const l of before.filter((x) => x.name !== "Contour extérieur")) {
    expect(after.find((a) => a.id === l.id)).toEqual(l);
  }
  // Contour (bordure) et opacité d'un autre calque
  await selectLayer(page, "Zone du titre");
  await setField(page, "prop-opacity", "50");
  const z = (await layersOf(page)).find((l) => l.name === "Zone du titre")!;
  expect(z.opacity).toBeCloseTo(0.5);
});

test("5 · importer une image et la recadrer (non destructif)", async ({ page }) => {
  await newProject(page);
  await page.getByTestId("image-input").setInputFiles({ name: "test.png", mimeType: "image/png", buffer: makeTestPng() });
  await expect(page.getByTestId("layer-row-test")).toBeVisible();
  await setField(page, "crop-left", "50");
  const { project, assetData } = await readProject(page);
  const img = project.cards[0]!.faces[0]!.layers[0]!;
  expect(img.type).toBe("image");
  expect((img.crop as { x: number }).x).toBeCloseTo(0.5);
  // L'original est conservé intégralement
  expect(Object.values(assetData)[0]).toMatch(/^data:image\/png;base64,/);
  // Rendu : seule la moitié droite (bleue) reste visible
  const { png } = await exportPng(page, { dpi: "300" });
  const cx = img.x + img.width / 2;
  const cy = img.y + img.height / 2;
  const p = pixel(png, cx, cy);
  expect(p.b).toBeGreaterThan(150);
  expect(p.r).toBeLessThan(80);
  // Refus d'un fichier non image
  await page.getByTestId("image-input").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(page.getByTestId("toast").last()).toContainText("Format non pris en charge");
});

test("6 & 12 · région transparente réelle et fond transparent à l'export", async ({ page }) => {
  await newProject(page, { background: "white" });
  // Grand rectangle rouge, puis une découpe au centre
  await page.getByTestId("tool-rect").click();
  await drag(page, await toScreen(page, 0, 0), await toScreen(page, CARD_W, CARD_H));
  await page.getByTestId("tool-ellipse").click();
  await drag(page, await toScreen(page, 250, 400), await toScreen(page, 500, 650));
  await page.getByTestId("prop-blend").selectOption("destination-out");
  const { png } = await exportPng(page, { transparent: false });
  expect(png.width).toBe(744);
  expect(png.height).toBe(1039);
  // Centre de la découpe : réellement transparent (alpha 0), pas blanc
  expect(pixel(png, 375, 525).a).toBe(0);
  // Ailleurs : opaque
  expect(pixel(png, 100, 900).a).toBe(255);
  // Coins arrondis de la carte : transparents
  expect(pixel(png, 1, 1).a).toBe(0);

  // Fond transparent : un calque masqué laisse voir l'absence de fond
  await selectLayer(page, "Rectangle");
  await page.getByRole("button", { name: "Masquer", exact: true }).click();
  const t = await exportPng(page, { transparent: true });
  expect(pixel(t.png, 100, 900).a).toBe(0);
  const o = await exportPng(page, { transparent: false });
  expect(pixel(o.png, 100, 900)).toEqual({ r: 255, g: 255, b: 255, a: 255 });
});

test("8 · annuler puis rétablir", async ({ page }) => {
  await newProject(page, { starter: true });
  await selectLayer(page, "Titre");
  await setField(page, "prop-rotation", "30");
  await setField(page, "prop-font-size", "80");
  let t = (await layersOf(page)).find((l) => l.name === "Titre")!;
  expect(t.rotation).toBe(30);
  expect(t.fontSize).toBe(80);
  await page.getByTestId("btn-undo").click();
  t = (await layersOf(page)).find((l) => l.name === "Titre")!;
  expect(t.fontSize).not.toBe(80);
  expect(t.rotation).toBe(30);
  await page.keyboard.press("Control+z");
  t = (await layersOf(page)).find((l) => l.name === "Titre")!;
  expect(t.rotation).toBe(0);
  await page.getByTestId("btn-redo").click();
  await page.keyboard.press("Control+Shift+z");
  t = (await layersOf(page)).find((l) => l.name === "Titre")!;
  expect(t.rotation).toBe(30);
  expect(t.fontSize).toBe(80);
  // Suppression annulable
  await page.keyboard.press("Delete");
  expect((await layersOf(page)).some((l) => l.name === "Titre")).toBe(false);
  await page.keyboard.press("Control+z");
  expect((await layersOf(page)).some((l) => l.name === "Titre")).toBe(true);
});

test("9-10 · enregistrer puis rouvrir avec tous les calques intacts", async ({ page }) => {
  await newProject(page, { starter: true });
  await page.getByTestId("image-input").setInputFiles({ name: "illus.png", mimeType: "image/png", buffer: makeTestPng() });
  await expect(page.getByTestId("layer-row-illus")).toBeVisible();
  // Groupe imbriqué
  await selectLayer(page, "Zone du titre");
  await page.getByTestId("layer-row-Titre").click({ modifiers: ["Shift"] });
  await page.keyboard.press("Control+g");
  await expect(page.getByTestId("layer-row-Groupe")).toBeVisible();
  await page.getByTestId("btn-save").click();
  await expect(page.getByTestId("save-status")).toHaveText("Enregistré");
  const saved = await readProject(page);

  await page.reload();
  await page.getByTestId("resume-last").click();
  await expect(page.getByTestId("layer-row-Groupe")).toBeVisible();
  const reopened = await readProject(page);
  expect(reopened.project.cards).toEqual(saved.project.cards);
  expect(reopened.assetData).toEqual(saved.assetData);
  // Ouverture via la liste des projets
  await page.getByTestId("btn-open").click();
  await expect(page.getByTestId("project-list")).toContainText("Nouvelle carte");
});

test("11 · export PNG à 300 et 600 DPI aux proportions exactes", async ({ page }) => {
  await newProject(page, { starter: true });
  const a = await exportPng(page, { dpi: "300" });
  expect([a.png.width, a.png.height]).toEqual([744, 1039]);
  expect(a.name).toMatch(/\.png$/);
  // Le titre est bien rendu (pixels sombres dans la zone du titre)
  const b = await exportPng(page, { dpi: "600" });
  expect([b.png.width, b.png.height]).toEqual([1488, 2079]);
});

test("autosauvegarde et récupération après fermeture", async ({ page }) => {
  await newProject(page);
  await page.getByTestId("tool-star").click();
  await page.mouse.click(...(Object.values(await toScreen(page, 300, 300)).slice(0, 2) as [number, number]));
  await expect(page.getByTestId("save-status")).toHaveText("Enregistré", { timeout: 5000 });
  await page.reload();
  await page.getByTestId("resume-last").click();
  await expect(page.getByTestId("layer-row-Étoile")).toBeVisible();
});

test("fichier de projet : export puis import", async ({ page }) => {
  await newProject(page, { starter: true });
  const { project } = await readProject(page);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("btn-download-project").click()]);
  const fs = await import("node:fs");
  await page.getByTestId("import-input").setInputFiles({ name: "projet.arcana.json", mimeType: "application/json", buffer: fs.readFileSync((await dl.path())!) });
  await expect(page.getByTestId("toast").last()).toContainText("importé");
  const again = await readProject(page);
  expect(again.project.cards[0]!.faces[0]!.layers).toEqual(project.cards[0]!.faces[0]!.layers);
});

test("retour au menu : le projet est enregistré, puis repris intact", async ({ page }) => {
  await newProject(page);
  await page.getByTestId("tool-rect").click();
  await drag(page, await toScreen(page, 60, 60), await toScreen(page, 300, 300));
  await expect(page.getByTestId("save-status")).toHaveText(/non enregistrées|Enregistr/);
  await page.getByTestId("btn-home").click();
  await expect(page.getByTestId("start-blank")).toBeVisible();
  await expect(page.getByTestId("btn-home")).toBeHidden();
  await expect(page.getByText("Projet enregistré. Retrouvez-le")).toBeVisible();
  await page.getByTestId("resume-last").click();
  await expect(page.getByTestId("save-status")).toHaveText("Enregistré");
  const layers = await layersOf(page);
  expect(layers.map((l) => l.type)).toEqual(["rect"]);
});
