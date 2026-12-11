/** Test 20 : l'éditeur fonctionne normalement sans aucune API IA configurée. */
import { test, expect } from "@playwright/test";
import { layersOf, newProject, toScreen, drag } from "./helpers";

test("20 : sans API, les fonctions IA sont signalées indisponibles et l'éditeur fonctionne", async ({ page }) => {
  const status = await (await page.request.get("/api/ai/status")).json();
  expect(status.chat.available).toBe(false);
  expect(status.imageGeneration.available).toBe(false);
  // Une requête IA directe est refusée proprement, sans faux résultat
  const res = await page.request.post("/api/ai/image/generate", { data: { prompt: "un dragon" } });
  expect(res.status()).toBe(503);
  expect((await res.json()).code).toBe("not_configured");

  await newProject(page);
  await page.getByTestId("btn-ai").click();
  await expect(page.getByTestId("ai-cap-chat")).toHaveAttribute("data-available", "false");
  await expect(page.getByTestId("ai-cap-chat")).toContainText("ANTHROPIC_API_KEY");
  await expect(page.getByTestId("ai-cap-image")).toContainText("OPENAI_API_KEY");
  await expect(page.getByTestId("ai-input")).toBeDisabled();
  await expect(page.getByTestId("ai-open-create")).toBeDisabled();
  await expect(page.getByTestId("ai-open-images")).toBeDisabled();

  // L'éditeur reste pleinement utilisable
  await page.getByTestId("tool-rect").click();
  await drag(page, await toScreen(page, 100, 100), await toScreen(page, 300, 250));
  const layers = await layersOf(page);
  expect(layers).toHaveLength(1);
  expect(layers[0]!.type).toBe("rect");

  // Depuis l'accueil : le dialogue de création explique ce qui manque
  await page.goto("/");
  await page.getByTestId("start-ai").click();
  await expect(page.getByTestId("ai-unavailable")).toContainText("ANTHROPIC_API_KEY");
  await expect(page.getByTestId("ai-create-run")).toBeDisabled();
});

test("sans base de données : la communauté est signalée non configurée, l'éditeur fonctionne", async ({ page }) => {
  const status = await (await page.request.get("/api/community/status")).json();
  expect(status.configured).toBe(false);
  const res = await page.request.post("/api/auth/register", { headers: { "x-arcana-request": "1" }, data: { email: "a@b.cd", username: "Personne", password: "motdepasse-solide" } });
  expect(res.status()).toBe(503);
  expect((await res.json()).code).toBe("not_configured");
  await page.goto("/");
  await page.getByTestId("start-community").click();
  await expect(page.getByTestId("community-unconfigured")).toContainText("DATABASE_URL");
  await page.keyboard.press("Escape");
  await newProject(page);
  await expect(page.getByTestId("save-status")).toHaveText("Enregistré");
});
