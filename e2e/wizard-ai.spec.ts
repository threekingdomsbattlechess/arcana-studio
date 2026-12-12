/** Créateur pas à pas : textes proposés par Claude et illustration générée (faux fournisseur local). */
import { test, expect } from "@playwright/test";
import { readProject } from "./helpers";

test("créateur pas à pas : textes et illustration par l'IA", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-wizard").click();
  await page.getByTestId("wizard-next").click();
  await page.getByTestId("wizard-ai-brief").fill("Un esprit des brumes");
  await page.getByTestId("wizard-ai-texts").click();
  await expect(page.getByTestId("wizard-title")).toHaveValue("Gardienne des brumes", { timeout: 20_000 });
  await page.getByTestId("wizard-next").click();
  await page.getByTestId("wizard-ai-art-prompt").fill("une gardienne dans la brume");
  await page.getByTestId("wizard-ai-art").click();
  await expect(page.getByTestId("wizard-art-controls")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("wizard-finish").click();
  await expect(page.getByTestId("card-wizard")).toHaveCount(0);
  const { project, assetData } = await readProject(page);
  const layers = project.cards[0]!.faces[0]!.layers;
  expect(layers.find((l) => l.type === "text" && l.role === "title")!.text).toBe("Gardienne des brumes");
  const img = layers.find((l) => l.type === "image" && l.role === "art")!;
  expect(assetData[img.assetId as string]).toMatch(/^data:image\//);
});
