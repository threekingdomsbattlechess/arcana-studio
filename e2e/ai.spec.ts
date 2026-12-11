/**
 * Phase 3 : IA. Ces tests tournent contre un serveur Arcana configuré pour un
 * FAUX fournisseur local (e2e/mock-ai/server.mjs) qui parle les protocoles
 * Anthropic et OpenAI. Ils vérifient tout le parcours réel de l'application
 * (interface → route serveur → adaptateur → validation → opérations), pas la
 * qualité d'un vrai modèle.
 */
import { test, expect, type Page } from "@playwright/test";
import { PNG } from "pngjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { layersOf, makeTestPng, readProject, selectLayer, setField, type AnyLayer } from "./helpers";

const MOCK = `http://127.0.0.1:${process.env.MOCK_AI_PORT ?? 3399}`;

async function mockLog(): Promise<Record<string, unknown>[]> {
  return (await fetch(`${MOCK}/__log`)).json();
}

async function templateCard(page: Page) {
  await page.goto("/");
  await page.getByTestId("start-templates").click();
  await page.getByTestId("type-creature").click();
  await page.getByTestId("style-fantasy").click();
  await page.getByTestId("template-new").click();
  await expect(page.getByTestId("layer-row-Contour extérieur")).toBeVisible();
}

async function openPanel(page: Page) {
  if (!(await page.getByTestId("ai-panel").isVisible())) await page.getByTestId("btn-ai").click();
  await expect(page.getByTestId("ai-cap-chat")).toHaveAttribute("data-available", "true");
}

async function ask(page: Page, text: string) {
  await page.getByTestId("ai-input").fill(text);
  await page.getByTestId("ai-send").click();
  await expect(page.getByTestId("ai-busy")).toBeHidden({ timeout: 20_000 });
}

const flat = (layers: AnyLayer[]): AnyLayer[] => layers.flatMap((l) => [l, ...flat((l.children as AnyLayer[] | undefined) ?? [])]);

test.beforeEach(async () => {
  await fetch(`${MOCK}/__reset`, { method: "POST" });
});

test("13-14 : l'IA change la couleur d'un seul calque, les autres restent identiques", async ({ page }) => {
  await templateCard(page);
  const before = await layersOf(page);
  await openPanel(page);
  await ask(page, "Mets le contour extérieur en rose pastel");
  const proposal = page.getByTestId("ai-proposal").last();
  await expect(proposal).toContainText("Modifié : Contour extérieur");
  // Rien n'est appliqué tant que l'utilisateur n'a pas validé
  expect(await layersOf(page)).toEqual(before);
  await proposal.getByTestId("ai-apply").click();
  await expect(proposal).toHaveAttribute("data-status", "applied");
  const after = await layersOf(page);
  const outerBefore = before.find((l) => l.role === "outer")!;
  const outerAfter = after.find((l) => l.id === outerBefore.id)!;
  expect(outerAfter.fill).toEqual({ kind: "solid", color: "#F4C2D7" });
  expect({ ...outerAfter, fill: null }).toEqual({ ...outerBefore, fill: null });
  // Tous les autres calques sont strictement identiques
  expect(after.filter((l) => l.id !== outerBefore.id)).toEqual(before.filter((l) => l.id !== outerBefore.id));
  // Le modèle a bien reçu la vraie structure de la carte
  const log = await mockLog();
  expect(log[0]).toMatchObject({ api: "messages", task: "edit", model: "claude-opus-5-5" });
  // Avant / après
  await proposal.getByTestId("ai-compare").click();
  await expect(page.getByTestId("ai-compare-before")).toBeVisible();
  await expect(page.getByTestId("ai-compare-after")).toBeVisible();
});

test("17 : refuser, annuler une proposition ; une proposition invalide est rejetée", async ({ page }) => {
  await templateCard(page);
  const before = await layersOf(page);
  await openPanel(page);
  await ask(page, "Mets le contour extérieur en noir");
  await page.getByTestId("ai-proposal").last().getByTestId("ai-reject").click();
  await expect(page.getByTestId("ai-proposal").last()).toHaveAttribute("data-status", "rejected");
  expect(await layersOf(page)).toEqual(before);
  await ask(page, "Ajoute un ornement doré");
  await page.getByTestId("ai-proposal").last().getByTestId("ai-apply").click();
  expect(flat(await layersOf(page)).some((l) => l.name === "Étoile dorée")).toBe(true);
  await page.getByTestId("ai-proposal").last().getByTestId("ai-undo").click();
  await expect(page.getByTestId("ai-proposal").last()).toHaveAttribute("data-status", "undone");
  expect(await layersOf(page)).toEqual(before);
  // Annulation aussi possible par l'historique standard : Ctrl+Z / Rétablir
  await page.getByTestId("btn-redo").click();
  expect(flat(await layersOf(page)).some((l) => l.name === "Étoile dorée")).toBe(true);
  await page.getByTestId("btn-undo").click();
  // Proposition invalide (propriété inexistante) : refusée par le validateur
  await ask(page, "Fais quelque chose d'invalide sur le contour extérieur");
  await expect(page.getByTestId("ai-msg-error").last()).toContainText("Propriété inconnue");
  expect(await layersOf(page)).toEqual(before);
});

test("15-16 : générer une illustration, l'importer, retoucher une zone, garder l'original", async ({ page }) => {
  await templateCard(page);
  await openPanel(page);
  await page.getByTestId("ai-open-images").click();
  await page.getByTestId("ai-images-prompt").fill("un dragon asiatique");
  await page.getByTestId("ai-images-style").selectOption("Manga");
  await page.getByTestId("ai-images-count").selectOption("2");
  await page.getByTestId("ai-images-run").click();
  await expect(page.getByTestId("ai-image-result")).toHaveCount(2, { timeout: 20_000 });
  await page.getByTestId("ai-image-insert").first().click();
  await expect(page.getByText("Ajoutée à la carte")).toBeVisible();
  await page.keyboard.press("Escape");
  const layers = await layersOf(page);
  const art = layers.find((l) => l.role === "art" && l.type === "rect")!;
  const img = layers.find((l) => l.type === "image")!;
  expect(img).toMatchObject({ role: "art", x: art.x, y: art.y, width: art.width, height: art.height });
  expect(layers.indexOf(img)).toBe(layers.indexOf(art) + 1); // juste au-dessus de la zone, sous les textes
  const gen = (await mockLog()).find((l) => l.api === "images.generate")!;
  expect(gen).toMatchObject({ n: 2, size: "1024x1536" });
  expect(String(gen.prompt)).toContain("Manga");
  // Orchestration : Claude a rédigé le prompt, OpenAI a dessiné
  expect(String(gen.prompt)).toContain("refined by the mock director");
  expect((await mockLog()).find((l) => l.api === "messages" && l.task === "image_prompt")).toMatchObject({ effort: "low" });

  // Retouche d'une zone sélectionnée (l'image vient d'être sélectionnée)
  await page.getByTestId("ai-open-retouch").click();
  const canvas = page.getByTestId("ai-retouch-canvas");
  await expect(canvas).toBeVisible();
  await page.getByTestId("ai-retouch-rect").click();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4, { steps: 5 });
  await page.mouse.up();
  await page.getByTestId("ai-retouch-instruction").fill("Remplace par une lune");
  await page.getByTestId("ai-retouch-run").click();
  await expect(page.getByTestId("ai-retouch-result")).toBeVisible({ timeout: 20_000 });
  const editLog = (await mockLog()).find((l) => l.api === "images.edit")!;
  expect(editLog.hasMask).toBe(true);
  await page.getByTestId("ai-retouch-apply").click();
  await expect(page.getByTestId("ai-retouch-versions")).toContainText("Versions conservées (1)");
  await page.keyboard.press("Escape");
  const after = (await readProject(page)).project;
  const img2 = after.cards[0]!.faces[0]!.layers.find((l) => l.id === img.id)!;
  expect(img2.assetId).not.toBe(img.assetId);
  expect(img2.versions).toEqual([expect.objectContaining({ assetId: img.assetId })]);
  // L'original reste dans le projet et peut être restauré
  await page.getByTestId("ai-open-retouch").click();
  await page.getByTestId("ai-version-restore").click();
  await page.keyboard.press("Escape");
  const restored = (await layersOf(page)).find((l) => l.id === img.id)!;
  expect(restored.assetId).toBe(img.assetId);
  expect((restored.versions as unknown[]).length).toBe(1);
});

test("suppression du fond proposée par l'assistant : passe par le système B", async ({ page }) => {
  await templateCard(page);
  await openPanel(page);
  await page.getByTestId("ai-open-images").click();
  await page.getByTestId("ai-images-prompt").fill("un renard");
  await page.getByTestId("ai-images-count").selectOption("1");
  await page.getByTestId("ai-images-run").click();
  await page.getByTestId("ai-image-insert").first().click();
  await page.keyboard.press("Escape");
  await ask(page, "Enlève le fond de l'image");
  await expect(page.getByTestId("ai-proposal")).toHaveCount(0); // aucune fausse retouche par des formes
  await page.getByTestId("ai-image-task").click();
  await expect(page.getByTestId("ai-retouch-mode")).toHaveValue("remove_background");
  await page.getByTestId("ai-retouch-run").click();
  await expect(page.getByTestId("ai-retouch-result")).toBeVisible({ timeout: 20_000 });
  expect((await mockLog()).find((l) => l.api === "images.edit")).toMatchObject({ background: "transparent" });
});

test("18-19 : créer un cadre avec l'IA, parties structurelles éditables et ouverture transparente", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-ai-frames").click();
  await page.getByTestId("ai-frames-prompt").fill("Cadre manga pastel, contour noir, ornements japonais, centre transparent");
  await page.getByTestId("ai-frames-mode").selectOption("vector");
  await page.getByTestId("ai-frames-count").selectOption("3");
  await page.getByTestId("ai-frames-run").click();
  await expect(page.getByTestId("ai-frame-candidate")).toHaveCount(3, { timeout: 20_000 });
  await page.getByTestId("ai-frame-use").nth(1).click();
  await expect(page.getByTestId("frame-mode")).toBeVisible();
  const { project } = await readProject(page);
  expect((project as unknown as { kind: string }).kind).toBe("frame");
  const group = project.cards[0]!.faces[0]!.layers[0]!;
  expect(group).toMatchObject({ type: "group", isolate: true });
  const kids = group.children as AnyLayer[];
  expect(kids.map((k) => k.type)).toEqual(["rect", "rect", "star", "rect"]);
  expect(kids[3]).toMatchObject({ blendMode: "destination-out", role: "art" });
  // Les parties sont de vrais calques vectoriels modifiables
  await selectLayer(page, "Bordure");
  await setField(page, "prop-x", "5");
  const moved = flat(await layersOf(page)).find((l) => l.name === "Bordure")!;
  expect(moved.x).toBeCloseTo((5 / 25.4) * 300, 0);
  // L'ouverture est réellement transparente à l'export
  await page.getByTestId("btn-export").click();
  await page.getByTestId("export-transparent").setChecked(true);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("do-export").click()]);
  const png = PNG.sync.read(fs.readFileSync((await dl.path())!));
  const center = (png.width * Math.round(png.height / 2) + Math.round(png.width / 2)) * 4;
  expect(png.data[center + 3]).toBe(0);
  const border = (png.width * 10 + Math.round(png.width / 2)) * 4;
  expect(png.data[border + 3]).toBe(255);
});

test("fond de carte généré par OpenAI à la création, enregistré puis réutilisé depuis la bibliothèque", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-ai").click();
  await page.getByTestId("ai-create-prompt").fill("Dragon des cerisiers, fond aquarelle pastel");
  await page.getByTestId("ai-create-run").click();
  await expect(page.getByTestId("ai-create-plan")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("ai-create-background").setChecked(true);
  await expect(page.getByTestId("ai-create-plan")).toContainText("Fond prévu : Soft pastel watercolor");
  await page.getByTestId("ai-create-open").click();
  await expect(page.getByTestId("layer-row-Fond — Dragon des cerisiers")).toBeVisible({ timeout: 20_000 });
  const layers = await layersOf(page);
  const bg = layers.find((l) => l.role === "background" && l.type === "image")!;
  expect(bg).toMatchObject({ locked: true, x: 0, y: 0 });
  // Juste au-dessus du contour et du cadre intérieur, sous les zones
  const roles = layers.map((l) => l.role);
  expect(roles.indexOf("background")).toBe(Math.max(roles.lastIndexOf("outer"), roles.lastIndexOf("inner")) + 1);
  const draw = (await mockLog()).filter((l) => l.api === "images.generate").find((l) => String(l.prompt).includes("Soft pastel watercolor"))!;
  expect(draw).toMatchObject({ size: "1024x1536" });
  expect(String(draw.prompt)).toContain("Full-bleed trading card background");

  // La banque personnelle : réutilisation sur une autre carte
  await page.getByTestId("btn-library").click();
  await page.getByTestId("library-tab-image").click();
  const item = page.getByTestId("library-item-Fond — Dragon des cerisiers");
  await expect(item).toBeVisible();
  await page.keyboard.press("Escape");
  await templateCard(page);
  await page.getByTestId("btn-library").click();
  await page.getByTestId("library-tab-image").click();
  await page.getByTestId("library-item-Fond — Dragon des cerisiers").getByTestId("library-use-background").click();
  const after = await layersOf(page);
  expect(after.filter((l) => l.role === "background" && l.type === "image")).toHaveLength(1);
});

test("bibliothèque de formes : recherche et insertion en calques éditables ; vérification de la mise en page", async ({ page }) => {
  await templateCard(page);
  await page.getByTestId("tool-shapes").click();
  await expect(page.getByTestId("shape-item")).toHaveCount(240);
  await page.getByTestId("shapes-search").fill("flamme");
  await expect(page.getByTestId("shape-item").first()).toHaveAttribute("data-shape-id", "symbol-flame");
  await page.getByTestId("shape-item").first().click();
  const layers = await layersOf(page);
  const g = layers.find((l) => l.name === "Flamme")!;
  expect(g.type).toBe("group");
  expect((g.children as AnyLayer[]).map((c) => c.type)).toEqual(["path", "path"]);
  // Un titre trop long est réduit pour tenir sur une ligne (annulable en une étape)
  await selectLayer(page, "Titre");
  await page.getByTestId("prop-text").fill("Gardienne Éternelle des Brumes du Septentrion");
  await page.getByTestId("prop-text").blur();
  const before = flat(await layersOf(page)).find((l) => l.type === "text" && l.role === "title")!;
  await openPanel(page);
  await page.getByTestId("ai-verify-layout").click();
  await expect(page.getByText(/titre réduit/)).toBeVisible();
  const after = flat(await layersOf(page)).find((l) => l.type === "text" && l.role === "title")!;
  expect(after.fontSize as number).toBeLessThan(before.fontSize as number);
});

test("cadre en image : Claude rédige les briefs, OpenAI dessine, fenêtre découpée", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-ai-frames").click();
  await page.getByTestId("ai-frames-prompt").fill("Cadre en bronze gravé, ornements celtiques");
  await expect(page.getByTestId("ai-frames-mode")).toHaveValue("image"); // OpenAI disponible : cadre image par défaut
  await page.getByTestId("ai-frames-count").selectOption("2");
  await page.getByTestId("ai-frames-run").click();
  await expect(page.getByTestId("ai-frame-candidate")).toHaveCount(2, { timeout: 20_000 });
  await expect(page.getByTestId("ai-frames-credits")).toContainText("Brief : claude-opus-5-5");
  const log = await mockLog();
  expect(log.find((l) => l.api === "messages" && l.task === "frame_brief")).toBeTruthy();
  const draws = log.filter((l) => l.api === "images.generate");
  expect(draws).toHaveLength(2);
  expect(draws[0]).toMatchObject({ n: 1, size: "1024x1536", background: "transparent" });
  expect(String(draws[0]!.prompt)).toContain("Ornate trading card frame");
  await page.getByTestId("ai-frame-use").first().click();
  await expect(page.getByTestId("frame-mode")).toBeVisible();
  const { project } = await readProject(page);
  expect((project as unknown as { kind: string }).kind).toBe("frame");
  const layers = project.cards[0]!.faces[0]!.layers as AnyLayer[];
  expect(layers.map((l) => [l.type, l.role])).toEqual([["rect", "art"], ["image", "outer"]]);
  expect(layers[1]).toMatchObject({ locked: true, x: 0, y: 0 });
  // La fenêtre d'illustration est réellement transparente à l'export, le cadre opaque autour
  await page.getByTestId("btn-export").click();
  await page.getByTestId("export-transparent").setChecked(true);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("do-export").click()]);
  const png = PNG.sync.read(fs.readFileSync((await dl.path())!));
  const at = (fx: number, fy: number) => png.data[(png.width * Math.round(png.height * fy) + Math.round(png.width * fx)) * 4 + 3];
  expect(at(0.5, 0.3)).toBe(0);
  expect(at(0.5, 0.65)).toBe(255);
});

test("créer une carte avec un cadre généré : image importée dans la fenêtre, sous le cadre", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-ai-frames").click();
  await page.getByTestId("ai-frames-prompt").fill("Cadre en argent ciselé");
  await page.getByTestId("ai-frames-count").selectOption("1");
  await page.getByTestId("ai-frames-run").click();
  await expect(page.getByTestId("ai-frame-candidate")).toHaveCount(1, { timeout: 20_000 });
  await page.getByTestId("ai-frame-use").first().click();
  await expect(page.getByTestId("frame-mode")).toBeVisible();
  const frameLayers = (await readProject(page)).project.cards[0]!.faces[0]!.layers as AnyLayer[];
  const window = frameLayers[0]!;

  await page.getByTestId("create-card-from-frame").click();
  await expect(page.getByTestId("frame-mode")).toBeHidden();
  await expect(page.getByText("Carte créée avec ce cadre")).toBeVisible();
  let { project } = await readProject(page);
  expect((project as unknown as { kind: string }).kind).toBe("card");
  let layers = project.cards[0]!.faces[0]!.layers as AnyLayer[];
  expect(layers[0]).toMatchObject({ name: "Zone d'illustration", role: "art", x: window.x, y: window.y, width: window.width, height: window.height });
  expect(layers[1]).toMatchObject({ type: "group", isolate: true });
  expect(String(layers[1]!.name)).toContain("Cadre");
  expect(layers.slice(2).map((l) => l.role)).toEqual(["title", "type", "text", "stats"]);
  await expect(page.getByTestId("layer-row-Titre")).toBeVisible();

  // Importer une image : elle remplit la fenêtre, entre la zone et le cadre
  await page.getByTestId("image-input").setInputFiles({ name: "dragon.png", mimeType: "image/png", buffer: makeTestPng() });
  await expect(page.getByText("Image placée dans la fenêtre d'illustration")).toBeVisible();
  ({ project } = await readProject(page));
  layers = project.cards[0]!.faces[0]!.layers as AnyLayer[];
  expect(layers[1]).toMatchObject({ type: "image", role: "art", x: window.x, y: window.y, width: window.width, height: window.height });
  expect(layers[2]!.type).toBe("group");
  // Une deuxième image n'est plus forcée dans la fenêtre
  await page.getByTestId("image-input").setInputFiles({ name: "autre.png", mimeType: "image/png", buffer: makeTestPng() });
  await expect.poll(async () => ((await readProject(page)).project.cards[0]!.faces[0]!.layers as AnyLayer[]).length).toBe(8);
  ({ project } = await readProject(page));
  layers = project.cards[0]!.faces[0]!.layers as AnyLayer[];
  expect(layers.at(-1)).toMatchObject({ type: "image", name: "autre" });
});

test("8.1 : créer une carte complète avec l'IA (structure, textes, couleurs, illustration)", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-ai").click();
  await page.getByTestId("ai-create-prompt").fill("Crée une carte de dragon asiatique, avec un cadre pastel bleu et violet, une illustration manga et des ornements de fleurs de cerisier.");
  await page.getByTestId("ai-create-run").click();
  await expect(page.getByTestId("ai-create-plan")).toContainText("Dragon des cerisiers", { timeout: 20_000 });
  // Vérification de la mise en page avant ouverture (mesure réelle du texte dans le navigateur)
  const checks = page.getByTestId("ai-create-checks");
  await expect(checks).toContainText("Capacités");
  await expect(checks).toContainText("retiré : il masquait le titre");
  await expect(checks).toContainText("Formes inconnues ignorées : forme-inventee");
  await page.getByTestId("ai-create-open").click();
  await expect(page.getByTestId("project-title")).toHaveValue("Dragon des cerisiers");
  await expect(page.getByTestId("layer-row-Illustration IA")).toBeVisible({ timeout: 20_000 });
  const tree = await layersOf(page);
  const layers = flat(tree);
  // Formes du catalogue citées par l'IA : deux coins conservés, la pastille sur le titre retirée
  const catalog = tree.find((l) => l.name === "Ornements du catalogue")!;
  expect((catalog.children as AnyLayer[]).map((c) => c.name)).toEqual(["Coin volute fin", "Coin volute fin"]);
  // Capacités et ambiance sans chevauchement, dans la zone de texte, au-dessus des statistiques
  const rules = layers.find((l) => l.type === "text" && l.role === "text")!;
  const flavor = layers.find((l) => l.type === "text" && l.role === "flavor")!;
  const statsZone = layers.find((l) => l.role === "stats" && l.type === "rect")!;
  expect(rules.y + rules.height).toBeLessThanOrEqual(flavor.y + 0.5);
  expect(flavor.y + flavor.height).toBeLessThanOrEqual(statsZone.y + 0.5);
  expect(layers.find((l) => l.type === "text" && l.role === "title")!.text).toBe("Dragon des cerisiers");
  expect(layers.find((l) => l.type === "text" && l.role === "stats")!.text).toBe("4/4");
  expect(layers.find((l) => l.role === "outer")!.fill).toEqual({ kind: "solid", color: "#9DB4F0" });
  expect(layers.some((l) => l.name === "Fleur de cerisier")).toBe(true);
  // Textes et formes indépendants de l'illustration
  expect(layers.filter((l) => l.type === "image")).toHaveLength(1);
  expect(layers.filter((l) => l.type === "text").length).toBeGreaterThan(4);
});

test("8.6 et 8.7 : analyse d'une référence et génération de textes", async ({ page }) => {
  const ref = new PNG({ width: 63, height: 88 });
  ref.data.fill(200);
  const file = path.join(os.tmpdir(), "reference-arcana.png");
  fs.writeFileSync(file, PNG.sync.write(ref));
  await page.goto("/");
  await page.getByTestId("start-ai-analyze").click();
  await page.getByTestId("ai-analyze-file").setInputFiles(file);
  await page.getByTestId("ai-analyze-run").click();
  await expect(page.getByTestId("ai-analyze-result")).toContainText("5 éléments", { timeout: 20_000 });
  await page.getByTestId("ai-analyze-new-card").click();
  const layers = await layersOf(page);
  expect(layers.map((l) => l.name)).toEqual(["Bordure", "Bandeau de titre", "Titre", "Zone d'illustration", "Zone de texte"]);
  expect(layers.find((l) => l.name === "Zone d'illustration")!.role).toBe("art");

  // Textes générés appliqués aux calques par rôle
  await openPanel(page);
  await page.getByTestId("ai-open-text").click();
  await page.getByTestId("ai-text-brief").fill("Un esprit des brumes");
  await page.getByTestId("ai-text-run").click();
  await expect(page.getByTestId("ai-text-name")).toHaveValue("Gardienne des brumes", { timeout: 20_000 });
  await page.getByTestId("ai-text-name").fill("Gardienne des brumes (modifiée)");
  await page.getByTestId("ai-text-apply").click();
  await expect(page.getByTestId("ai-text-info")).toContainText("1 champ(s) appliqué(s)");
  await page.keyboard.press("Escape");
  const after = await layersOf(page);
  expect(after.find((l) => l.name === "Titre")!.text).toBe("Gardienne des brumes (modifiée)");
});
