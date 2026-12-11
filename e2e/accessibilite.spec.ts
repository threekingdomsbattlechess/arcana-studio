/** Phase 5 : audit d'accessibilité automatique (axe-core, WCAG 2.1 A/AA), navigation clavier, en-têtes de sécurité. */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { newProject } from "./helpers";

// Fenêtre plus petite que la configuration par défaut : révèle les zones qui défilent
test.use({ viewport: { width: 1280, height: 720 } });

async function audit(page: Page, label: string, include?: string) {
  let builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
  // Le canevas de dessin (Konva) est une surface graphique : son contenu est exposé par la liste des calques.
  builder = builder.exclude(".konvajs-content");
  if (include) builder = builder.include(include);
  const r = await builder.analyze();
  const summary = r.violations.map((v) => `${v.id} (${v.impact}) : ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, `${label} :\n${summary.join("\n")}`).toEqual([]);
}

for (const theme of ["dark", "light"] as const) {
  test(`axe : écran d'accueil, éditeur et fenêtres (thème ${theme === "dark" ? "sombre" : "clair"})`, async ({ page }) => {
    await page.addInitScript((t) => {
      const raw = localStorage.getItem("arcana:settings");
      const s = raw ? JSON.parse(raw) : { state: {}, version: 1 };
      s.state = { ...s.state, theme: t };
      localStorage.setItem("arcana:settings", JSON.stringify(s));
    }, theme);
    await page.goto("/");
    await expect(page.getByTestId("start-blank")).toBeVisible();
    await audit(page, "accueil");
    await newProject(page, { starter: true });
    await audit(page, "éditeur");
    await page.getByTestId("left-tab-cards").click();
    await audit(page, "panneau des cartes");
    await page.getByTestId("open-collection").click();
    await audit(page, "collection", "[role=dialog]");
    await page.keyboard.press("Escape");
    await page.getByTestId("btn-export").click();
    await audit(page, "export", "[role=dialog]");
    await page.keyboard.press("Escape");
    await page.getByTestId("btn-shortcuts").click();
    await audit(page, "raccourcis", "[role=dialog]");
  });
}

test("clavier : focus piégé dans une fenêtre, Échap la ferme et rend le focus", async ({ page }) => {
  await newProject(page, { starter: true });
  const opener = page.getByTestId("btn-export");
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("sécurité : en-têtes HTTP et aucune violation CSP pendant l'utilisation", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
  });
  const res = await page.goto("/");
  const h = res!.headers();
  expect(h["content-security-policy"]).toContain("default-src 'self'");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("no-referrer");
  expect(h["x-powered-by"]).toBeUndefined();
  await newProject(page, { starter: true });
  await page.getByTestId("btn-export").click();
  await page.getByTestId("export-format").selectOption("pdf");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("do-export").click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
  expect(violations).toEqual([]);
});
