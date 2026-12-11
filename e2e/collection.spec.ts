/** Phase 5 : plusieurs cartes par projet, collection, modification en série, export multiple. */
import { test, expect, type Page } from "@playwright/test";
import { unzipSync, strFromU8 } from "fflate";
import { PNG } from "pngjs";
import { download, newProject, pdfPageCount, readProject } from "./helpers";

type Meta = Record<string, string>;
async function cardsOf(page: Page) {
  const { project } = await readProject(page);
  return (project as unknown as { cards: { id: string; name: string; metadata: Meta; faces: unknown[] }[]; collection: { name: string; code: string } }).cards;
}

async function threeCards(page: Page) {
  await newProject(page, { starter: true });
  await page.getByTestId("left-tab-cards").click();
  await expect(page.getByTestId("card-item")).toHaveCount(1);
  await page.getByTestId("card-add").click();
  await page.getByTestId("card-add-blank").click();
  await page.getByTestId("card-variant").click();
  await expect(page.getByTestId("card-item")).toHaveCount(3);
  await expect(page.getByTestId("cards-count")).toHaveText("3 cartes");
}

test("cartes du projet : ajout, variante, navigation, métadonnées et annulation", async ({ page }) => {
  await threeCards(page);
  const cards = await cardsOf(page);
  expect(cards.map((c) => c.name)).toEqual([expect.any(String), "Carte 2", "Carte 2 (variante)"]);
  expect(cards[2]!.metadata.variantOf).toBe(cards[1]!.id);
  // La variante est active : propriétés de collection de la carte
  await expect(page.getByTestId("card-item").nth(2)).toHaveAttribute("aria-current", "true");
  await page.getByTestId("card-meta-rarity").selectOption("mythic");
  await page.getByTestId("card-meta-color-R").check();
  await page.getByTestId("card-meta-color-G").check();
  let after = await cardsOf(page);
  expect(after[2]!.metadata).toMatchObject({ rarity: "mythic", colors: "RG" });
  // Navigation clavier dans la liste
  await page.getByTestId("card-item").nth(2).focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("card-item").nth(1)).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("card-item").nth(1)).toBeFocused();
  // Suppression puis annulation
  await page.getByTestId("card-item").nth(1).hover();
  await page.getByTestId("card-remove").nth(1).click();
  await expect(page.getByTestId("card-item")).toHaveCount(2);
  await page.getByTestId("workspace").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("card-item")).toHaveCount(3);
  // Les cartes sont enregistrées avec le projet (rechargement)
  await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save-status")).toHaveText("Enregistré");
  await page.reload();
  await page.getByTestId("resume-last").click();
  await page.getByTestId("left-tab-cards").click();
  await expect(page.getByTestId("card-item")).toHaveCount(3);
  after = await cardsOf(page);
  expect(after).toHaveLength(3);
});

test("collection : informations, tri, filtres, modification en série, numérotation", async ({ page }) => {
  await threeCards(page);
  await page.getByTestId("open-collection").click();
  const dlg = page.getByTestId("collection-dialog");
  await expect(dlg.getByTestId("collection-card")).toHaveCount(3);
  await dlg.getByTestId("collection-name").fill("Les Royaumes Brisés");
  await dlg.getByTestId("collection-code").fill("rbz");
  await dlg.getByTestId("collection-code").blur();
  // Renommer depuis la grille
  const names = dlg.getByTestId("collection-card-name");
  await names.nth(0).fill("Zéphyr");
  await names.nth(0).press("Enter");
  await names.nth(1).fill("Aube");
  await names.nth(1).press("Enter");
  // Tout sélectionner → rareté et type en série
  await dlg.getByTestId("collection-select-all").check();
  await expect(dlg.getByTestId("collection-selected-count")).toHaveText("3 sélectionnées");
  await dlg.getByTestId("batch-rarity").selectOption("rare");
  await dlg.getByTestId("batch-type").selectOption("creature");
  // Tri par nom puis numérotation dans l'ordre affiché
  await dlg.getByTestId("collection-sort").selectOption("name");
  await expect(names.first()).toHaveValue("Aube");
  await dlg.getByTestId("batch-renumber").click();
  await expect(dlg.getByTestId("collection-card-number").first()).toHaveText("n° 001");
  // Filtre par couleur : une seule carte rouge
  await dlg.getByTestId("collection-card-check").first().uncheck();
  await dlg.getByTestId("collection-card-check").nth(1).uncheck();
  await dlg.getByTestId("batch-colors").selectOption("R");
  await dlg.getByTestId("collection-filter-color").selectOption("R");
  await expect(dlg.getByTestId("collection-card")).toHaveCount(1);
  await dlg.getByTestId("collection-filter-color").selectOption("");
  await expect(dlg.getByTestId("collection-stats")).toContainText("3 rare");
  await page.keyboard.press("Escape");

  const { project } = await readProject(page);
  const p = project as unknown as { collection: { name: string; code: string }; cards: { name: string; metadata: Meta }[] };
  expect(p.collection).toMatchObject({ name: "Les Royaumes Brisés", code: "RBZ" });
  const byName = Object.fromEntries(p.cards.map((c) => [c.name, c.metadata]));
  expect(byName["Aube"]).toMatchObject({ number: "001", rarity: "rare", cardType: "creature" });
  expect(byName["Carte 2 (variante)"]).toMatchObject({ number: "002" });
  expect(byName["Zéphyr"]).toMatchObject({ number: "003", colors: "R" });

  // Suppression en série avec confirmation (impossible de tout supprimer)
  await page.getByTestId("open-collection").click();
  await dlg.getByTestId("collection-select-all").check();
  await expect(dlg.getByTestId("batch-delete")).toBeDisabled();
  await dlg.getByTestId("collection-card-check").first().uncheck();
  await dlg.getByTestId("batch-delete").click();
  await dlg.getByTestId("batch-delete-confirm").click();
  await expect(dlg.getByTestId("collection-card")).toHaveCount(1);
});

test("export multiple : ZIP d'images, PDF de toutes les cartes, planche mixte, sélection", async ({ page }) => {
  await threeCards(page);
  await page.getByTestId("btn-export").click();
  await page.getByTestId("export-scope").selectOption("all");
  await page.getByTestId("export-format").selectOption("png");
  await page.getByRole("combobox", { name: "Résolution" }).selectOption("72");
  await expect(page.getByTestId("export-zip-info")).toContainText("3 fichier(s)");
  const zip = await download(page, () => page.getByTestId("do-export").click());
  expect(zip.name).toMatch(/\.zip$/);
  const files = unzipSync(new Uint8Array(zip.buf));
  const pngs = Object.keys(files).filter((n) => n.endsWith(".png"));
  expect(pngs).toHaveLength(3);
  for (const n of pngs) {
    const img = PNG.sync.read(Buffer.from(files[n]!));
    expect([img.width, img.height]).toEqual([179, 249]);
  }
  const csv = strFromU8(files["liste-des-cartes.csv"]!);
  expect(csv.trim().split("\r\n")).toHaveLength(4);

  // PDF : une page par carte
  await page.getByTestId("btn-export").click();
  await page.getByTestId("export-scope").selectOption("all");
  await page.getByTestId("export-format").selectOption("pdf");
  const pdf = await download(page, () => page.getByTestId("do-export").click());
  expect(pdfPageCount(pdf.buf)).toBe(3);

  // Planche A4 : 4 exemplaires de chacune des 3 cartes = 12 → 2 feuilles
  await page.getByTestId("btn-export").click();
  await page.getByTestId("export-scope").selectOption("all");
  await page.getByTestId("export-format").selectOption("pdf");
  await page.getByTestId("export-pdf-layout").selectOption("A4");
  await page.getByTestId("export-copies").fill("4");
  await page.getByTestId("export-copies").press("Enter");
  await expect(page.getByTestId("sheet-info")).toContainText("12 carte(s) · 2 feuille(s)");
  const sheet = await download(page, () => page.getByTestId("do-export").click());
  expect(pdfPageCount(sheet.buf)).toBe(2);

  // Sélection depuis la collection : 2 cartes en SVG
  await page.getByTestId("open-collection").click();
  await page.getByTestId("collection-card-check").nth(0).check();
  await page.getByTestId("collection-card-check").nth(2).check();
  await page.getByTestId("batch-export").click();
  await expect(page.getByTestId("export-scope")).toHaveValue("selection");
  await page.getByTestId("export-format").selectOption("svg");
  const svgZip = await download(page, () => page.getByTestId("do-export").click());
  const svgs = Object.keys(unzipSync(new Uint8Array(svgZip.buf))).filter((n) => n.endsWith(".svg"));
  expect(svgs).toHaveLength(2);
});

test("export : une planche refuse des cartes de formats différents", async ({ page }) => {
  await threeCards(page);
  await page.getByTestId("card-width").fill("70");
  await page.getByTestId("card-width").press("Enter");
  await page.getByTestId("btn-export").click();
  await page.getByTestId("export-scope").selectOption("all");
  await page.getByTestId("export-format").selectOption("pdf");
  await page.getByTestId("export-pdf-layout").selectOption("A4");
  await expect(page.getByTestId("export-problem")).toContainText("même format");
  await expect(page.getByTestId("do-export")).toBeDisabled();
});
