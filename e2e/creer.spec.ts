import { expect, test } from "@playwright/test";

test("espace Créer : carte rapide, symbole TKBC, ouverture en calques dans l'Atelier", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("space-create")).toBeVisible();
  await page.getByTestId("nav-create").click();
  const f = page.frameLocator("[data-testid=create-frame]");
  await f.locator("#name").fill("Zhuge Liang, Dragon tapi");
  await f.locator("#cost").fill("{2}{U}");
  await f.locator("#type").fill("Créature légendaire — Stratège");
  await f.locator("#rules").fill("Quand ~ arrive, piochez une carte.");
  await f.locator("input[name=sym][value=tk_sage]").check({ force: true });
  await f.locator("#bSave").click();
  await expect(f.locator("#ccount")).toContainText("1 / 1");
  await f.locator("#bAtelier").click();
  await expect(page.getByTestId("save-status")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("project-title")).toHaveValue("Zhuge Liang, Dragon tapi");
  await expect(page.getByText("Ligne de type", { exact: true })).toBeVisible();
  await expect(page.getByText("Coût de mana", { exact: true })).toBeVisible();
  // La carte rapide est listée sur le tableau de bord
  await page.getByTestId("nav-home").click();
  await expect(page.getByRole("button", { name: /Zhuge Liang/ }).first()).toBeVisible();
});
