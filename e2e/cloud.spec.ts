/** Phase 5 : sauvegarde en ligne (deux « appareils » = deux contextes de navigateur) et sécurité du compte. */
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readProject } from "./helpers";

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).include("[role=dialog]").analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

const PASSWORD = "motdepasse-solide";
const uniq = () => `Nuage${Date.now().toString(36)}`;

async function registerUi(page: Page, username: string) {
  await page.getByTestId("btn-profile").click();
  await page.getByTestId("auth-tab-register").click();
  await page.getByTestId("auth-email").fill(`${username.toLowerCase()}@exemple.test`);
  await page.getByTestId("auth-username").fill(username);
  await page.getByTestId("auth-password").fill(PASSWORD);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("topbar-username")).toHaveText(username);
}

async function loginUi(page: Page, username: string, password = PASSWORD) {
  await page.getByTestId("btn-profile").click();
  await page.getByTestId("auth-login").fill(username);
  await page.getByTestId("auth-password").fill(password);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("topbar-username")).toHaveText(username);
}

const cardNames = async (page: Page) => (await readProject(page)).project.cards.map((c) => (c as unknown as { name: string }).name);

test("projets en ligne : enregistrer, ouvrir ailleurs, conflit, révisions ; changement de mot de passe", async ({ browser, baseURL }) => {
  const username = uniq();
  // Appareil A : nouveau projet de 2 cartes, enregistré en ligne
  const a = await (await browser.newContext({ baseURL })).newPage();
  await a.goto("/");
  await a.getByTestId("start-blank").click();
  await a.getByTestId("create-project").click();
  await registerUi(a, username);
  await a.getByTestId("left-tab-cards").click();
  await a.getByTestId("card-add").click();
  await a.getByTestId("card-add-blank").click();
  await a.getByTestId("btn-cloud").click();
  await expect(a.getByTestId("cloud-current-status")).toContainText("Pas encore enregistré");
  await a.getByTestId("cloud-save").click();
  await expect(a.getByTestId("cloud-current-status")).toContainText("révision 1");
  await expect(a.getByTestId("cloud-project")).toHaveCount(1);
  await expect(a.getByTestId("cloud-usage")).toContainText("1 / 100 projets");
  await axe(a);
  await a.keyboard.press("Escape");

  // Appareil B : connexion, ouverture depuis l'écran d'accueil, modification, enregistrement
  const b = await (await browser.newContext({ baseURL })).newPage();
  await b.goto("/");
  await loginUi(b, username);
  await b.getByTestId("start-cloud").click();
  await b.getByTestId("cloud-open").click();
  await expect(b.getByTestId("workspace")).toBeVisible();
  expect(await cardNames(b)).toEqual([expect.any(String), "Carte 2"]);
  await b.getByTestId("left-tab-cards").click();
  await b.getByTestId("card-variant").click();
  await b.getByTestId("btn-cloud").click();
  await b.getByTestId("cloud-save").click();
  await expect(b.getByTestId("cloud-current-status")).toContainText("révision 2");
  await b.keyboard.press("Escape");

  // Appareil A modifie sa copie (révision 1) : conflit détecté, puis écrasement volontaire
  await a.getByTestId("card-duplicate").click();
  await a.getByTestId("btn-cloud").click();
  await a.getByTestId("cloud-save").click();
  await expect(a.getByTestId("cloud-conflict")).toContainText("révision 2");
  await a.getByTestId("cloud-overwrite").click();
  await expect(a.getByTestId("cloud-current-status")).toContainText("révision 3");
  // Révisions : rouvrir la révision 2 (celle de B)
  await a.getByTestId("cloud-revisions").click();
  await expect(a.getByTestId("cloud-open-revision")).toHaveCount(3);
  await a.getByTestId("cloud-open-revision").nth(1).click();
  const names = await cardNames(a);
  expect(names).toHaveLength(3);
  expect(names[1]).toMatch(/\(variante\)$/);

  // Sécurité : A change le mot de passe → B est déconnecté, A reste connecté
  await a.getByTestId("btn-profile").click();
  await a.getByTestId("open-account").click();
  await expect(a.getByTestId("account-sessions")).toContainText("2 session(s)");
  await axe(a);
  await a.getByTestId("account-current").fill(PASSWORD);
  await a.getByTestId("account-next").fill("nouveau-secret-123");
  await a.getByTestId("account-confirm").fill("nouveau-secret-123");
  await a.getByTestId("account-change").click();
  await expect(a.getByTestId("account-info")).toContainText("1 autre(s) session(s) fermée(s)");
  await expect(a.getByTestId("account-sessions")).toContainText("1 session(s)");
  await b.reload();
  await expect(b.getByTestId("btn-profile")).toHaveAttribute("aria-label", "Se connecter / créer un compte");
  await loginUi(b, username, "nouveau-secret-123");
  // Déconnexion de tous les appareils
  await a.getByTestId("account-logout-all").click();
  await expect(a.getByTestId("topbar-username")).toHaveCount(0);
  await b.reload();
  await expect(b.getByTestId("topbar-username")).toHaveCount(0);
  // Sans SMTP configuré, le lien « mot de passe oublié » n'est pas proposé (pas de fausse fonction)
  await b.getByTestId("btn-profile").click();
  await expect(b.getByTestId("auth-forgot")).toHaveCount(0);
  await expect(b.getByText("la réinitialisation par e-mail n'est pas configurée")).toBeVisible();
});
