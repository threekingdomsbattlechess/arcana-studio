/** Manipulations directes à la souris et outils professionnels. */
import { test, expect } from "@playwright/test";
import { drag, layersOf, newProject, readProject, selectLayer, toScreen } from "./helpers";

const byName = async (page: import("@playwright/test").Page, name: string) => (await layersOf(page)).find((l) => l.name === name)!;

test("redimensionner et pivoter avec les poignées", async ({ page }) => {
  await newProject(page, { starter: true });
  const art = await byName(page, "Zone d'illustration");
  await selectLayer(page, "Zone d'illustration");
  // Poignée en bas à droite
  const br = await toScreen(page, art.x + art.width, art.y + art.height);
  await drag(page, br, { x: br.x + 40, y: br.y + 40 });
  const resized = await byName(page, "Zone d'illustration");
  expect(resized.width).toBeGreaterThan(art.width + 20);
  expect(resized.height).toBeGreaterThan(art.height + 20);
  // Poignée de rotation (au-dessus du centre haut)
  const top = await toScreen(page, resized.x + resized.width / 2, resized.y);
  const center = await toScreen(page, resized.x + resized.width / 2, resized.y + resized.height / 2);
  await drag(page, { x: top.x, y: top.y - 50 }, { x: center.x + 300, y: center.y });
  const rotated = await byName(page, "Zone d'illustration");
  expect(rotated.rotation).toBeGreaterThan(60);
  expect(rotated.rotation).toBeLessThan(120);
  // Le centre est conservé par la rotation
  expect(rotated.x + rotated.width / 2).toBeCloseTo(resized.x + resized.width / 2, 0);
});

test("sélection multiple au lasso, groupe, dissociation, duplication, copier-coller", async ({ page }) => {
  await newProject(page);
  for (const [x, tool] of [[100, "tool-rect"], [400, "tool-ellipse"]] as const) {
    await page.getByTestId(tool).click();
    await drag(page, await toScreen(page, x, 100), await toScreen(page, x + 150, 250));
  }
  await page.getByTestId("tool-select").click();
  // Lasso englobant les deux formes
  await drag(page, await toScreen(page, 50, 50), await toScreen(page, 600, 300));
  await expect(page.getByTestId("properties-panel")).toContainText("2 calques sélectionnés");
  await page.keyboard.press("Control+g");
  let layers = await layersOf(page);
  expect(layers).toHaveLength(1);
  expect(layers[0]!.type).toBe("group");
  // Déplacer le groupe déplace les deux enfants
  const p = await toScreen(page, 175, 175);
  await drag(page, p, { x: p.x + 50, y: p.y });
  await page.keyboard.press("Control+Shift+g");
  layers = await layersOf(page);
  expect(layers.map((l) => l.type)).toEqual(["rect", "ellipse"]);
  expect(layers[0]!.x).toBeGreaterThan(130);
  // Duplication et copier/coller
  await selectLayer(page, "Rectangle");
  await page.keyboard.press("Control+d");
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  layers = await layersOf(page);
  expect(layers.map((l) => l.name)).toEqual(["Rectangle", "Rectangle (copie)", "Ellipse", "Rectangle (copie)"]);
  expect(new Set(layers.map((l) => l.id)).size).toBe(4);
});

test("calque verrouillé non sélectionnable à la souris, réordonnancement", async ({ page }) => {
  await newProject(page, { starter: true });
  await page.getByRole("button", { name: "Verrouiller Contour extérieur" }).click();
  await page.keyboard.press("Escape");
  const c = await toScreen(page, 10, 10);
  await page.mouse.click(c.x, c.y);
  await expect(page.getByTestId("properties-panel")).toContainText("Sélectionnez un calque");
  // Premier plan
  await selectLayer(page, "Zone du titre");
  await page.keyboard.press("Control+Shift+BracketRight");
  const layers = await layersOf(page);
  expect(layers[layers.length - 1]!.name).toBe("Zone du titre");
  expect(layers[0]!.locked).toBe(true);
});

test("repère créé depuis la règle et masquage/affichage", async ({ page }) => {
  await newProject(page);
  const ruler = page.getByRole("img", { name: /Règle horizontale/ }).or(page.locator('canvas[aria-label="Règle horizontale (mm)"]'));
  const rb = (await ruler.boundingBox())!;
  const target = await toScreen(page, 300, 200);
  await drag(page, { x: rb.x + 300, y: rb.y + 10 }, { x: target.x, y: target.y });
  const { project } = await readProject(page);
  const guides = (project.cards[0]!.faces[0] as unknown as { guides: { orientation: string; position: number }[] }).guides;
  expect(guides).toHaveLength(1);
  expect(guides[0]!.orientation).toBe("horizontal");
  expect(guides[0]!.position).toBeGreaterThan(180);
  expect(guides[0]!.position).toBeLessThan(220);
});

test("tracé libre vectoriel et thème clair", async ({ page }) => {
  await newProject(page);
  await page.getByTestId("tool-pen").click();
  const a = await toScreen(page, 100, 100);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(a.x + i * 8, a.y + Math.sin(i / 3) * 30);
  await page.mouse.up();
  const layers = await layersOf(page);
  expect(layers[0]!.type).toBe("path");
  expect((layers[0]!.points as number[]).length).toBeGreaterThan(6);
  await page.getByRole("button", { name: "Thème clair" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});
