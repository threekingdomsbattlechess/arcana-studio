/**
 * Tests de bout en bout de la communauté (acceptation 21 à 36) : vrai navigateur, vrai serveur Next,
 * vrai PostgreSQL temporaire. Les comptes supplémentaires (votants) sont créés par l'API HTTP
 * publique de l'application, exactement comme le ferait un navigateur.
 */
import { expect, request as pwRequest, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";
import { makeTestPng, readProject } from "./helpers";

const PG_PORT = Number(process.env.E2E_PG_PORT ?? 55434);
const DB_URL = `postgres://postgres@127.0.0.1:${PG_PORT}/postgres`;
const H = { "x-arcana-request": "1" };
const PASSWORD = "motdepasse-solide";
const PREVIEW = `data:image/png;base64,${makeTestPng().toString("base64")}`;

test.describe.configure({ mode: "serial" });

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${++seq}`;

async function apiUser(baseURL: string, prefix = "Votant"): Promise<{ req: APIRequestContext; username: string }> {
  const req = await pwRequest.newContext({ baseURL });
  const username = `${prefix}${uniq()}`;
  const r = await req.post("/api/auth/register", { headers: H, data: { email: `${username.toLowerCase()}@exemple.test`, username, password: PASSWORD } });
  expect(r.status(), await r.text()).toBe(201);
  return { req, username };
}

async function sql(text: string, params: unknown[] = []) {
  const c = new pg.Client({ connectionString: DB_URL });
  await c.connect();
  try {
    return (await c.query(text, params)).rows;
  } finally {
    await c.end();
  }
}

/** Inscription dans l'interface (bouton Profil → Inscription). */
async function registerUi(page: Page, username: string) {
  await page.getByTestId("btn-profile").click();
  await page.getByTestId("auth-tab-register").click();
  await page.getByTestId("auth-email").fill(`${username.toLowerCase()}@exemple.test`);
  await page.getByTestId("auth-username").fill(username);
  await page.getByTestId("auth-password").fill(PASSWORD);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("topbar-username")).toHaveText(username);
}

async function loginContext(ctx: BrowserContext, username: string) {
  const r = await ctx.request.post("/api/auth/login", { headers: H, data: { login: username, password: PASSWORD } });
  expect(r.ok()).toBeTruthy();
}

function tile(page: Page, frameId: string) {
  return page.locator(`[data-testid="community-frame"][data-frame-id="${frameId}"]`);
}

/** Cadre distinct dérivé de données réelles (couleurs et géométrie modifiées). */
function distinctPayload(base: { layers: Record<string, unknown>[] } & Record<string, unknown>, k: number) {
  const p = structuredClone(base);
  const hex = (n: number) => `#${((n * 2654435761) >>> 8).toString(16).padStart(6, "0").slice(0, 6).toUpperCase()}`;
  p.layers = p.layers.map((l, i) => ({ ...l, x: (l.x as number) + k * 7 + i * 3, y: (l.y as number) + k * 5, ...("fill" in l ? { fill: { kind: "solid", color: hex(k * 31 + i) } } : {}) }));
  return p;
}

let sakuraFrameId = "";
let sakuraName = "";
let sakuraPage: Page;
let akiraPage: Page;
let modoPage: Page;
let sakuraUser = "";
let akiraUser = "";

test("21-25 : proposer un cadre, le voir dans les propositions, règles de vote", async ({ browser, baseURL }) => {
  sakuraUser = `Sakura${uniq()}`;
  akiraUser = `Akira${uniq()}`;
  const ctxS = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  sakuraPage = await ctxS.newPage();
  await sakuraPage.goto("/");
  await registerUi(sakuraPage, sakuraUser);

  // Créer un cadre dans l'éditeur de cadres
  await sakuraPage.getByTestId("start-frame").click();
  await sakuraPage.getByTestId("create-project").click();
  await sakuraPage.getByTestId("tool-zones").click();
  await sakuraPage.getByTestId("zone-outer").click();
  await sakuraPage.getByTestId("tool-zones").click();
  await sakuraPage.getByTestId("zone-opening").click();
  await sakuraPage.getByTestId("tool-zones").click();
  await sakuraPage.getByTestId("zone-title").click();

  // 21 : « Proposer mon cadre à la communauté »
  await sakuraPage.getByTestId("propose-frame").click();
  await sakuraPage.getByTestId("submit-title").fill("Pétales du matin");
  await sakuraPage.getByTestId("submit-style").selectOption("pastel");
  await sakuraPage.getByTestId("submit-send").click();
  await expect(sakuraPage.getByTestId("submit-done")).toContainText("en attente de votes");
  const row = (await sql("SELECT id, status, creator_name_at_submission, length(preview) AS preview_bytes FROM frames WHERE title = 'Pétales du matin'"))[0];
  expect(row).toMatchObject({ status: "pending", creator_name_at_submission: sakuraUser });
  expect(Number(row.preview_bytes)).toBeGreaterThan(500); // miniature réelle (PNG rendu par l'éditeur)
  sakuraFrameId = row.id;

  // 22 : visible dans « Cadres à voter » ; 23 : le créateur ne peut pas voter
  await sakuraPage.keyboard.press("Escape");
  await sakuraPage.getByTestId("btn-community").click();
  await sakuraPage.getByTestId("community-tab-vote").click();
  const own = tile(sakuraPage, sakuraFrameId);
  await expect(own).toBeVisible();
  await expect(own.getByTestId("vote-up")).toBeDisabled();
  const self = await sakuraPage.request.post(`/api/frames/${sakuraFrameId}/vote`, { headers: H, data: { value: 1 } });
  expect(self.status()).toBe(403);

  // 24-25 : Akira vote, change, retire ; pas de doublon après actualisation
  const ctxA = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  akiraPage = await ctxA.newPage();
  await akiraPage.goto("/");
  await registerUi(akiraPage, akiraUser);
  await akiraPage.getByTestId("btn-community").click();
  await akiraPage.getByTestId("community-tab-vote").click();
  const t = tile(akiraPage, sakuraFrameId);
  await t.getByTestId("vote-up").click();
  await expect(t.getByTestId("count-up")).toHaveText("1");
  await expect(t.getByTestId("vote-up")).toHaveAttribute("aria-pressed", "true");
  await t.getByTestId("vote-up").click(); // retrait
  await expect(t.getByTestId("count-up")).toHaveText("0");
  await t.getByTestId("vote-down").click();
  await expect(t.getByTestId("count-down")).toHaveText("1");
  await t.getByTestId("vote-up").click(); // changement de vote
  await expect(t.getByTestId("count-up")).toHaveText("1");
  await expect(t.getByTestId("count-down")).toHaveText("0");
  // Double envoi direct à l'API + actualisation : toujours un seul vote
  await akiraPage.request.post(`/api/frames/${sakuraFrameId}/vote`, { headers: H, data: { value: 1 } });
  await akiraPage.reload();
  await akiraPage.getByTestId("btn-community").click();
  await akiraPage.getByTestId("community-tab-vote").click();
  await expect(tile(akiraPage, sakuraFrameId).getByTestId("count-up")).toHaveText("1");
  expect((await sql("SELECT count(*)::int AS n FROM frame_votes WHERE frame_id = $1", [sakuraFrameId]))[0].n).toBe(1);
});

test("26-29 : 19 votes → en attente ; 20 → seuil ; modération ; nom « Pseudo »", async ({ browser, baseURL }) => {
  // Sakura garde la galerie ouverte (0 affiché) : le compteur doit évoluer sans recharger la page
  for (let i = 0; i < 4; i++) {
    const v = await apiUser(baseURL!);
    expect((await v.req.post(`/api/frames/${sakuraFrameId}/vote`, { headers: H, data: { value: -1 } })).ok()).toBeTruthy();
  }
  for (let i = 0; i < 18; i++) {
    const v = await apiUser(baseURL!);
    const r = await v.req.post(`/api/frames/${sakuraFrameId}/vote`, { headers: H, data: { value: 1 } });
    expect(r.ok()).toBeTruthy();
  }
  // 26 : 19 positifs et 4 négatifs → en attente
  await expect(tile(sakuraPage, sakuraFrameId).getByTestId("count-up")).toHaveText("19", { timeout: 25_000 });
  await expect(tile(sakuraPage, sakuraFrameId).getByTestId("count-down")).toHaveText("4");
  await expect(tile(sakuraPage, sakuraFrameId)).toHaveAttribute("data-status", "pending");
  await expect(tile(sakuraPage, sakuraFrameId).getByTestId("vote-progress")).toContainText("Encore 1 vote positif");

  // 27 : 20e vote positif → seuil atteint (en modération, pas encore public)
  const v20 = await apiUser(baseURL!);
  const r20 = await (await v20.req.post(`/api/frames/${sakuraFrameId}/vote`, { headers: H, data: { value: 1 } })).json();
  expect(r20.frame).toMatchObject({ positive: 20, negative: 4, status: "in_review" });
  await expect(tile(sakuraPage, sakuraFrameId)).toHaveAttribute("data-status", "in_review", { timeout: 25_000 });
  const before = await akiraPage.request.get(`/api/frames/${sakuraFrameId}/data`);
  expect(before.status()).toBe(403); // pas encore publié

  // Notifications des paliers
  await sakuraPage.keyboard.press("Escape");
  await sakuraPage.getByTestId("btn-notifications").click();
  const panel = sakuraPage.getByTestId("notifications-panel");
  await expect(panel).toContainText("(5/20)");
  await expect(panel).toContainText("19 votes positifs");
  await expect(panel).toContainText("atteint 20 votes positifs");
  await sakuraPage.getByTestId("btn-notifications").click();

  // 28 : modération par un modérateur
  const modoUser = `Modo${uniq()}`;
  const ctxM = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  modoPage = await ctxM.newPage();
  await modoPage.goto("/");
  await registerUi(modoPage, modoUser);
  await sql("UPDATE users SET role = 'moderator' WHERE username = $1", [modoUser]);
  await modoPage.reload();
  await modoPage.getByTestId("btn-community").click();
  await modoPage.getByTestId("community-tab-review").click();
  await tile(modoPage, sakuraFrameId).getByTestId("frame-open").click();
  await modoPage.getByTestId("moderation-approve").click();
  await expect(modoPage.getByTestId("frame-detail-msg")).toContainText(`validé sous le nom « ${sakuraUser} »`);

  // 29 : premier cadre validé = « Pseudo » ; notification de félicitations
  sakuraName = sakuraUser;
  await sakuraPage.getByTestId("btn-notifications").click();
  await expect(sakuraPage.getByTestId("notifications-panel")).toContainText(`Félicitations ! Votre cadre ${sakuraUser} a été validé par la communauté. Il est maintenant disponible pour tous les utilisateurs.`);
  await sakuraPage.getByTestId("btn-notifications").click();
  // Un ancien votant ne peut plus retirer son vote : le statut est définitif
  expect((await v20.req.post(`/api/frames/${sakuraFrameId}/vote`, { headers: H, data: { value: 0 } })).status()).toBe(409);
});

test("30-33 : Pseudo+01, Pseudo+02, refus sans numéro, validations simultanées", async ({ baseURL }) => {
  const base = await (await akiraPage.request.get(`/api/frames/${sakuraFrameId}/data`)).json();
  const voters = await Promise.all(Array.from({ length: 20 }, () => apiUser(baseURL!)));
  const propose = async (k: number) => {
    const r = await sakuraPage.request.post("/api/frames", { headers: H, data: { title: `Série ${k}`, description: "", style: "manga", tags: [], payload: distinctPayload(base.payload, k), preview: PREVIEW } });
    expect(r.status(), await r.text()).toBe(201);
    const { frame } = await r.json();
    for (const v of voters) expect((await v.req.post(`/api/frames/${frame.id}/vote`, { headers: H, data: { value: 1 } })).ok()).toBeTruthy();
    return frame.id as string;
  };
  const moderate = (id: string, action: string, note = "") => modoPage.request.post(`/api/frames/${id}/moderate`, { headers: H, data: { action, note } });

  const refused = await propose(1);
  expect((await moderate(refused, "reject", "Trop proche d'un logo existant")).ok()).toBeTruthy(); // 32
  const second = await propose(2);
  const r2 = await (await moderate(second, "approve")).json();
  expect(r2.frame.publicName).toBe(`${sakuraUser}+01`); // 30

  // 33 : deux validations simultanées → deux noms différents
  const a = await propose(3);
  const b = await propose(4);
  const [ra, rb] = await Promise.all([moderate(a, "approve"), moderate(b, "approve")]);
  const names = [(await ra.json()).frame.publicName, (await rb.json()).frame.publicName].sort();
  expect(names).toEqual([`${sakuraUser}+02`, `${sakuraUser}+03`]); // 31 (+02) et absence de doublon

  // Affichage dans la galerie publique
  await akiraPage.getByTestId("community-tab-validated").click();
  await akiraPage.getByTestId("community-search").fill(sakuraUser);
  for (const n of [sakuraUser, `${sakuraUser}+01`, `${sakuraUser}+02`, `${sakuraUser}+03`]) {
    await expect(akiraPage.locator(`[data-testid="community-frame"][data-public-name="${n}"]`)).toBeVisible();
  }
  await expect(akiraPage.locator('[data-testid="community-frame"][data-public-name$="+04"]')).toHaveCount(0);
});

test("34-35 : tout utilisateur utilise un cadre publié ; l'original reste intact", async () => {
  const original = (await sql("SELECT editable_data, use_count FROM frames WHERE id = $1", [sakuraFrameId]))[0];
  await tile(akiraPage, sakuraFrameId).getByTestId("frame-use").click();
  await expect(akiraPage.getByTestId("workspace").locator("canvas").first()).toBeVisible();
  const proj = await readProject(akiraPage);
  const group = proj.project.cards[0]!.faces[0]!.layers.find((l) => l.name === `Cadre : ${sakuraName}`);
  expect(group).toBeTruthy();
  // Akira modifie sa copie : on supprime le cadre de sa carte
  await akiraPage.keyboard.press("Delete");
  const after = (await sql("SELECT editable_data, use_count FROM frames WHERE id = $1", [sakuraFrameId]))[0];
  expect(after.editable_data).toEqual(original.editable_data);
  expect(after.use_count).toBe(original.use_count + 1);
  // Aucune route ne permet de modifier un cadre publié
  const put = await akiraPage.request.fetch(`/api/frames/${sakuraFrameId}`, { method: "PUT", headers: H, data: {} });
  expect(put.status()).toBe(405);
});

test("créateur pas à pas avec un cadre communautaire validé", async () => {
  await akiraPage.getByTestId("btn-community").click();
  await akiraPage.getByTestId("community-tab-validated").click();
  await akiraPage.getByTestId("community-search").fill(sakuraUser);
  await akiraPage.locator(`[data-testid="community-frame"][data-public-name="${sakuraName}"]`).getByTestId("frame-wizard").click();
  await expect(akiraPage.getByTestId("wizard-step-texts")).toHaveAttribute("aria-current", "step");
  await akiraPage.getByTestId("wizard-title").fill("Carte communautaire");
  // Étape 1 : l'onglet Communauté liste les cadres validés
  await akiraPage.getByTestId("wizard-step-frame").click();
  await expect(akiraPage.getByTestId("wizard-frame-chosen")).toContainText(sakuraName);
  await akiraPage.getByTestId("wizard-source-community").click();
  await expect(akiraPage.getByTestId("wizard-community-frame").first()).toBeVisible();
  await akiraPage.getByTestId("wizard-finish").click();
  await expect(akiraPage.getByTestId("card-wizard")).toHaveCount(0);
  const proj = await readProject(akiraPage);
  const card = proj.project.cards[0] as unknown as { metadata: Record<string, string>; faces: { layers: { name: string; type: string; role: string; text?: string }[] }[] };
  const layers = card.faces[0]!.layers;
  expect(layers.some((l) => l.type === "group" && l.name === `Cadre : ${sakuraName}`)).toBe(true);
  expect(layers.find((l) => l.type === "text" && l.role === "title")!.text).toBe("Carte communautaire");
  expect(card.metadata.communityFrameId).toBe(sakuraFrameId);
});

test("36 : une variante dérivée est soumise à un nouveau vote et crédite l'original", async () => {
  await akiraPage.getByTestId("btn-community").click();
  await akiraPage.getByTestId("community-tab-validated").click();
  await akiraPage.getByTestId("community-search").fill(sakuraUser);
  await akiraPage.locator(`[data-testid="community-frame"][data-public-name="${sakuraName}"]`).getByTestId("frame-variant").click();
  await expect(akiraPage.getByTestId("propose-frame")).toBeVisible();
  // Proposer sans modification : refusé (copie identique)
  await akiraPage.getByTestId("propose-frame").click();
  await expect(akiraPage.getByTestId("submit-origin")).toContainText(sakuraName);
  await akiraPage.getByTestId("submit-send").click();
  await expect(akiraPage.getByTestId("submit-error")).toContainText(/identique|similaire/);
  await akiraPage.keyboard.press("Escape");
  // Modifications significatives : ornements ajoutés
  for (const z of ["zone-ornament", "zone-stats", "zone-type", "zone-text"]) {
    await akiraPage.getByTestId("tool-zones").click();
    await akiraPage.getByTestId(z).click();
  }
  await akiraPage.getByTestId("propose-frame").click();
  await akiraPage.getByTestId("submit-title").fill("Pétales d'Akira");
  await akiraPage.getByTestId("submit-send").click();
  await expect(akiraPage.getByTestId("submit-done")).toBeVisible();
  const v = (await sql("SELECT id, status, positive_count, original_frame_id, original_creator_id, creator_id FROM frames WHERE title = $1", ["Pétales d'Akira"]))[0];
  expect(v).toMatchObject({ status: "pending", positive_count: 0, original_frame_id: sakuraFrameId });
  // Galerie de vote : nouvelle proposition, crédit au créateur d'origine
  await akiraPage.getByTestId("submit-see-mine").click();
  await akiraPage.getByTestId("community-tab-vote").click();
  const t = tile(akiraPage, v.id);
  await expect(t).toContainText(`Variante de « ${sakuraName} » par ${sakuraUser}`);
  await expect(t.getByTestId("count-up")).toHaveText("0");
  await expect(t.getByTestId("vote-up")).toBeDisabled();
});

test("profil : statistiques, distinctions et galerie", async () => {
  await sakuraPage.keyboard.press("Escape");
  await sakuraPage.getByTestId("btn-profile").click();
  await expect(sakuraPage.getByTestId("profile-username")).toHaveText(sakuraUser);
  await expect(sakuraPage.getByTestId("profile-stats")).toContainText("4Validés");
  await expect(sakuraPage.getByTestId("profile-badges")).toContainText("Premier cadre validé");
  await expect(sakuraPage.getByTestId("profile")).toContainText(`${sakuraUser}+03`);
});
