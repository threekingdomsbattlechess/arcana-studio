/** Suivi des coûts IA : visible uniquement par l'administrateur, saisie du crédit, solde estimé. */
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import pg from "pg";

const PG_PORT = Number(process.env.E2E_PG_PORT ?? 55434);
const DB_URL = `postgres://postgres@127.0.0.1:${PG_PORT}/postgres`;
const PASSWORD = "motdepasse-solide";

async function sql(text: string, params: unknown[] = []) {
  const c = new pg.Client({ connectionString: DB_URL });
  await c.connect();
  try {
    return (await c.query(text, params)).rows;
  } finally {
    await c.end();
  }
}

async function registerUi(page: Page, username: string) {
  await page.getByTestId("btn-profile").click();
  await page.getByTestId("auth-tab-register").click();
  await page.getByTestId("auth-email").fill(`${username.toLowerCase()}@exemple.test`);
  await page.getByTestId("auth-username").fill(username);
  await page.getByTestId("auth-password").fill(PASSWORD);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("topbar-username")).toHaveText(username);
}

test("consommation IA : réservée à l'admin, crédit saisi, coûts enregistrés déduits", async ({ page }) => {
  const username = `Admin${Date.now().toString(36)}`;
  await page.goto("/");
  await page.getByTestId("start-blank").click();
  await page.getByTestId("create-project").click();
  await registerUi(page, username);
  await page.getByTestId("btn-ai").click();
  // Compte ordinaire : aucune information de coût
  await expect(page.getByTestId("ai-panel")).toBeVisible();
  await expect(page.getByTestId("ai-usage-line")).toHaveCount(0);
  const denied = await page.request.get("/api/ai/usage");
  expect(denied.status()).toBe(403);

  // Promu administrateur : la ligne de solde apparaît après rechargement de la session
  await sql("UPDATE users SET role = 'admin' WHERE username = $1", [username]);
  await page.reload();
  await page.getByTestId("start-blank").click().catch(() => undefined);
  await page.getByTestId("create-project").click().catch(() => undefined);
  if (!(await page.getByTestId("ai-panel").isVisible())) await page.getByTestId("btn-ai").click();
  await expect(page.getByTestId("ai-usage-line")).toContainText("crédit non saisi");
  await page.getByTestId("ai-usage-line").click();
  await expect(page.getByTestId("ai-usage-dialog")).toBeVisible();
  await page.getByTestId("usage-credit-anthropic").fill("5");
  await page.getByTestId("usage-save-anthropic").click();
  await expect(page.getByTestId("usage-remaining-anthropic")).toHaveText("5,00 $");

  // Une génération facturée (enregistrée par le serveur) est déduite du solde
  await sql("INSERT INTO ai_usage (provider, model, task, input_tokens, output_tokens, cost_usd) VALUES ('anthropic', 'claude-opus-5-5', 'create_plan', 9000, 4000, 0.116)");
  await page.getByRole("button", { name: "Actualiser" }).click();
  await expect(page.getByTestId("usage-remaining-anthropic")).toHaveText("4,88 $");
  await expect(page.getByTestId("usage-by-task")).toContainText("Création de carte");
  await expect(page.getByTestId("ai-usage-line")).toContainText("4,88 $");
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).include("[role=dialog]").analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
});
