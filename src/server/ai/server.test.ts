/**
 * Tests d'intégration du serveur IA : les vraies routes Next et les vrais
 * adaptateurs (SDK Anthropic, appels HTTP OpenAI) parlent à un faux
 * fournisseur local via de vraies requêtes HTTP.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PNG } from "pngjs";
import { MOCK_KEY, startMockAi, type MockAi } from "../../../e2e/mock-ai/server.mjs";
import { buildTemplate } from "@/lib/templates/build";
import { createCard } from "@/lib/document/factory";
import { buildFaceContext, serializeFaceContext } from "@/lib/ai/context";
import { aiStatus } from "./config";
import { POST as assist } from "@/app/api/ai/assist/route";
import { POST as create } from "@/app/api/ai/create/route";
import { POST as frame } from "@/app/api/ai/frame/route";
import { POST as analyze } from "@/app/api/ai/analyze/route";
import { POST as text } from "@/app/api/ai/text/route";
import { POST as generate } from "@/app/api/ai/image/generate/route";
import { POST as edit } from "@/app/api/ai/image/edit/route";
import { GET as status } from "@/app/api/ai/status/route";

let mock: MockAi;
const ENV_KEYS = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "ANTHROPIC_MODEL", "ANTHROPIC_FALLBACKS", "ANTHROPIC_WORKSPACE_ID", "OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_CHAT_MODEL", "AI_CHAT_PROVIDER", "AI_IMAGE_PROVIDER", "AI_ACCESS_CODE", "AI_RATE_LIMIT_PER_MINUTE"];

function clearEnv() {
  for (const k of ENV_KEYS) delete process.env[k];
}
function configure() {
  clearEnv();
  process.env.ANTHROPIC_API_KEY = MOCK_KEY;
  process.env.ANTHROPIC_BASE_URL = mock.url;
  process.env.OPENAI_API_KEY = MOCK_KEY;
  process.env.OPENAI_BASE_URL = `${mock.url}/v1`;
  process.env.AI_RATE_LIMIT_PER_MINUTE = "1000";
}
let ipSeq = 0;
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${++ipSeq % 250}`, ...headers }, body: JSON.stringify(body) });

function ctx(selection: string[] = []) {
  const t = buildTemplate("creature", "fantasy", 63, 88);
  const card = createCard({ background: t.background });
  card.faces[0]!.layers = t.front;
  return { card, context: serializeFaceContext(buildFaceContext(card, card.faces[0]!, selection)) };
}

function pngB64(w: number, h: number, rgba: [number, number, number, number]) {
  const img = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h * 4; i += 4) img.data.set(rgba, i);
  return PNG.sync.write(img).toString("base64");
}

beforeAll(async () => {
  mock = await startMockAi();
});
afterAll(async () => {
  clearEnv();
  await mock.close();
});
beforeEach(() => {
  configure();
  mock.log.length = 0;
});

describe("sans aucune API configurée (test 20)", () => {
  it("l'état indique clairement ce qui manque et les routes répondent 503", async () => {
    clearEnv();
    const s = aiStatus();
    expect(s.chat.available).toBe(false);
    expect(s.chat.reason).toMatch(/ANTHROPIC_API_KEY/);
    expect(s.imageGeneration.available).toBe(false);
    expect(s.imageGeneration.reason).toMatch(/OPENAI_API_KEY/);
    const res = await assist(post({ instruction: "Mets le cadre en rose", context: ctx().context }));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("not_configured");
    const img = await generate(post({ prompt: "un dragon" }));
    expect(img.status).toBe(503);
    expect(mock.log).toHaveLength(0);
  });

  it("la route d'état n'expose jamais de clé", async () => {
    const res = status();
    const raw = await res.text();
    expect(raw).not.toContain(MOCK_KEY);
    expect(JSON.parse(raw).chat.provider).toBe("anthropic");
  });
});

describe("système A via le SDK Anthropic", () => {
  it("transmet la structure, la demande et le schéma ; renvoie un plan validé", async () => {
    const { card, context } = ctx();
    const res = await assist(post({ instruction: "Mets le contour extérieur en rose pastel", context }));
    expect(res.status).toBe(200);
    const { plan, provider, model } = await res.json();
    expect(provider).toBe("anthropic");
    expect(model).toBe("claude-opus-5-5");
    const outer = card.faces[0]!.layers.find((l) => l.role === "outer")!;
    expect(plan.operations).toHaveLength(1);
    expect(plan.operations[0].targetId).toBe(outer.id);
    expect(JSON.parse(plan.operations[0].patchJson).fill.color).toBe("#F4C2D7");
    expect(mock.log[0]).toMatchObject({ api: "messages", task: "edit", model: "claude-opus-5-5", fallbacks: "default", effort: "medium", beta: "server-side-fallback-2026-07-01" });
  });

  it("modèle et repli configurables", async () => {
    process.env.ANTHROPIC_MODEL = "claude-sonnet-5-5";
    process.env.ANTHROPIC_FALLBACKS = "off";
    await assist(post({ instruction: "Mets le contour extérieur en noir", context: ctx().context }));
    expect(mock.log[0]).toMatchObject({ model: "claude-sonnet-5-5", beta: null, fallbacks: null });
  });

  it("clé refusée → erreur lisible, pas de faux résultat", async () => {
    process.env.ANTHROPIC_API_KEY = "mauvaise-cle";
    const res = await assist(post({ instruction: "Mets le contour extérieur en noir", context: ctx().context }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/Clé Anthropic refusée/);
  });

  it("clé rattachée à l'organisation : sans ANTHROPIC_WORKSPACE_ID, message clair ; avec, l'en-tête est envoyé", async () => {
    process.env.ANTHROPIC_API_KEY = `${MOCK_KEY}-org`;
    const res = await assist(post({ instruction: "Mets le contour extérieur en noir", context: ctx().context }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/ANTHROPIC_WORKSPACE_ID/);
    process.env.ANTHROPIC_WORKSPACE_ID = "wrkspc_01TestWorkspace";
    const ok = await assist(post({ instruction: "Mets le contour extérieur en noir", context: ctx().context }));
    expect(ok.status).toBe(200);
    expect(mock.log.at(-1)).toMatchObject({ api: "messages", workspace: "wrkspc_01TestWorkspace" });
  });

  it("valide les requêtes entrantes", async () => {
    const res = await assist(post({ instruction: "", context: "{}" }));
    expect(res.status).toBe(400);
    const res2 = await assist(new Request("http://localhost/api", { method: "POST", body: "pas du json" }));
    expect(res2.status).toBe(400);
  });

  it("création, cadres, analyse et textes", async () => {
    const c = await (await create(post({ instruction: "Crée une carte de dragon asiatique", widthMm: 63, heightMm: 88 }))).json();
    expect(c.plan.typeId).toBe("creature");
    const f = await (await frame(post({ instruction: "Cadre manga pastel, centre transparent", count: 3, widthMm: 63, heightMm: 88 }))).json();
    expect(f.plan.proposals).toHaveLength(3);
    const a = await (await analyze(post({ image: pngB64(20, 28, [10, 10, 10, 255]), mime: "image/png" }))).json();
    expect(a.analysis.elements.length).toBeGreaterThan(2);
    const t = await (await text(post({ brief: "Un esprit des brumes" }))).json();
    expect(t.text.name).toBeTruthy();
    expect(mock.log.map((l) => l.task)).toEqual(["create", "frame", "analyze", "text"]);
  });

  it("refuse une image dont le contenu ne correspond pas au type annoncé", async () => {
    const res = await analyze(post({ image: Buffer.from("bonjour").toString("base64"), mime: "image/png" }));
    expect(res.status).toBe(400);
    expect(mock.log).toHaveLength(0);
  });
});

describe("système B via l'API images", () => {
  it("génère des variantes à la taille demandée, fond transparent", async () => {
    const res = await generate(post({ prompt: "un dragon", style: "Manga", size: "1024x1536", count: 2, transparent: true }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.images).toHaveLength(2);
    const img = PNG.sync.read(Buffer.from(body.images[0].data, "base64"));
    expect(img.width / img.height).toBeCloseTo(1024 / 1536, 2);
    expect(img.data[3]).toBe(0); // coin transparent
    expect(mock.log[0]).toMatchObject({ api: "images.generate", model: "gpt-image-2.5-sunburst", size: "1024x1536", n: 2, background: "transparent" });
    expect(String(mock.log[0]!.prompt)).toMatch(/Manga/);
  });

  it("retouche uniquement la zone du masque", async () => {
    const image = pngB64(8, 8, [200, 50, 50, 255]);
    const m = new PNG({ width: 8, height: 8 });
    for (let i = 0; i < 64 * 4; i += 4) m.data.set([0, 0, 0, i < 32 * 4 ? 0 : 255], i); // moitié haute modifiable
    const mask = PNG.sync.write(m).toString("base64");
    const res = await edit(post({ image, mask, instruction: "ajoute une lune", mode: "edit" }));
    expect(res.status).toBe(200);
    const out = PNG.sync.read(Buffer.from((await res.json()).images[0].data, "base64"));
    expect([out.data[0], out.data[1]]).toEqual([55, 205]); // haut : modifié
    expect([out.data[63 * 4], out.data[63 * 4 + 1]]).toEqual([200, 50]); // bas : intact
    expect(mock.log[0]).toMatchObject({ api: "images.edit", hasMask: true });
  });

  it("suppression du fond : demande un fond transparent", async () => {
    const res = await edit(post({ image: pngB64(4, 4, [0, 255, 0, 255]), mode: "remove_background" }));
    expect(res.status).toBe(200);
    expect(mock.log[0]).toMatchObject({ background: "transparent", hasMask: false });
  });

  it("retouche sans consigne refusée", async () => {
    const res = await edit(post({ image: pngB64(4, 4, [0, 0, 0, 255]), mode: "edit", instruction: " " }));
    expect(res.status).toBe(400);
  });
});

describe("garde-fous", () => {
  it("code d'accès facultatif", async () => {
    process.env.AI_ACCESS_CODE = "secret-123";
    expect((await assist(post({ instruction: "x", context: "{}" }))).status).toBe(403);
    const ok = await assist(post({ instruction: "Mets le contour extérieur en noir", context: ctx().context }, { "x-arcana-access": "secret-123" }));
    expect(ok.status).toBe(200);
  });

  it("limitation de débit par adresse", async () => {
    process.env.AI_RATE_LIMIT_PER_MINUTE = "2";
    const r = () => new Request("http://localhost/api", { method: "POST", headers: { "x-forwarded-for": "192.168.9.9" }, body: "{}" });
    expect((await assist(r())).status).toBe(400);
    expect((await assist(r())).status).toBe(400);
    expect((await assist(r())).status).toBe(429);
  });
});
