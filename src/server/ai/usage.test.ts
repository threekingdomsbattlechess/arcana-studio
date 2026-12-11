/**
 * Suivi des coûts IA de bout en bout : vraies routes IA → faux fournisseur HTTP
 * (jetons déclarés comme le font les vraies API) → enregistrement PostgreSQL réel
 * → route d'administration (solde estimé, réservée à l'administrateur).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MOCK_KEY, startMockAi, type MockAi } from "../../../e2e/mock-ai/server.mjs";
import { createTestDatabase, hasPg } from "../../../test/pg";
import { poolFor, type Db } from "../community/db";
import { createSession, register } from "../community/auth";
import { buildTemplate } from "@/lib/templates/build";
import { createCard } from "@/lib/document/factory";
import { buildFaceContext, serializeFaceContext } from "@/lib/ai/context";
import type { AiUsageSummary } from "@/lib/ai/usage";
import { POST as assist } from "@/app/api/ai/assist/route";
import { POST as generate } from "@/app/api/ai/image/generate/route";
import { POST as frameImage } from "@/app/api/ai/frame/image/route";
import { PNG } from "pngjs";
import type { FrameImageResponse } from "@/lib/ai/protocol";
import { GET as usageGet, PUT as usagePut } from "@/app/api/ai/usage/route";

let db: Db;
let drop: () => Promise<void>;
let mock: MockAi;
let adminCookie = "";
let userCookie = "";

const post = (body: unknown) => new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const usageReq = (cookie: string, method = "GET", body?: unknown) =>
  new Request("http://localhost/api/ai/usage", {
    method,
    headers: { cookie: `arcana_session=${cookie}`, "x-arcana-request": "1", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

function ctx() {
  const t = buildTemplate("creature", "fantasy", 63, 88);
  const card = createCard({ background: t.background });
  card.faces[0]!.layers = t.front;
  return serializeFaceContext(buildFaceContext(card, card.faces[0]!, []));
}

describe.skipIf(!hasPg)("suivi des coûts IA (PostgreSQL réel + faux fournisseur)", () => {
  beforeAll(async () => {
    const t = await createTestDatabase();
    drop = t.drop;
    db = poolFor(t.url);
    mock = await startMockAi();
    Object.assign(process.env, {
      DATABASE_URL: t.url,
      ANTHROPIC_API_KEY: MOCK_KEY,
      ANTHROPIC_BASE_URL: mock.url,
      OPENAI_API_KEY: MOCK_KEY,
      OPENAI_BASE_URL: `${mock.url}/v1`,
      AI_RATE_LIMIT_PER_MINUTE: "1000",
      COMMUNITY_RATE_LIMIT_PER_MINUTE: "1000",
    });
    const admin = await register(db, { email: "admin@exemple.test", username: "Admin", password: "motdepasse-solide" });
    await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.id]);
    adminCookie = (await createSession(db, admin.id)).token;
    const user = await register(db, { email: "u@exemple.test", username: "Joueur", password: "motdepasse-solide" });
    userCookie = (await createSession(db, user.id)).token;
  });
  afterAll(async () => {
    for (const k of ["DATABASE_URL", "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "OPENAI_API_KEY", "OPENAI_BASE_URL"]) delete process.env[k];
    await mock?.close();
    await db?.end();
    await drop?.();
  });

  it("la route d'administration est refusée aux visiteurs et aux comptes ordinaires", async () => {
    expect((await usageGet(new Request("http://localhost/api/ai/usage"))).status).toBe(401);
    expect((await usageGet(usageReq(userCookie))).status).toBe(403);
    expect((await usagePut(usageReq(userCookie, "PUT", { provider: "anthropic", creditUsd: 5 }))).status).toBe(403);
  });

  it("enregistre les jetons réels de chaque appel et calcule le solde estimé", async () => {
    // Crédit de départ : 5 $ chez chacun
    for (const provider of ["anthropic", "openai"]) expect((await usagePut(usageReq(adminCookie, "PUT", { provider, creditUsd: 5 }))).status).toBe(200);

    const a = await assist(post({ instruction: "Mets le cadre en rose pastel", context: ctx(), history: [] }));
    expect(a.status).toBe(200);
    const g = await generate(post({ prompt: "Un dragon", task: "illustration", size: "1024x1024", count: 2, transparent: false }));
    expect(g.status).toBe(200);

    const rows = (await db.query("SELECT provider, model, task, input_tokens, output_tokens, images, cost_usd FROM ai_usage ORDER BY id")).rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ provider: "anthropic", model: "claude-opus-5-5", task: "edit_plan", input_tokens: 1000, output_tokens: 500 });
    expect(Number(rows[0].cost_usd)).toBeCloseTo((1000 * 4 + 500 * 20) / 1e6, 6); // 0,014 $
    expect(rows[1]).toMatchObject({ provider: "openai", model: "gpt-image-2.5-sunburst", task: "image.generate", input_tokens: 50, output_tokens: 2112, images: 2 });
    expect(Number(rows[1].cost_usd)).toBeCloseTo((50 * 5 + 2112 * 30) / 1e6, 6);

    const res = await usageGet(usageReq(adminCookie));
    expect(res.status).toBe(200);
    const s = (await res.json()) as AiUsageSummary;
    const claude = s.providers.find((p) => p.provider === "anthropic")!;
    const openai = s.providers.find((p) => p.provider === "openai")!;
    expect(claude.creditUsd).toBe(5);
    expect(claude.remainingUsd).toBeCloseTo(5 - 0.014, 6);
    expect(openai.remainingUsd).toBeCloseTo(5 - (50 * 5 + 2112 * 30) / 1e6, 6);
    expect(s.byTask.map((t) => t.task).sort()).toEqual(["edit_plan", "image.generate"]);
    expect(s.recent[0]).toMatchObject({ task: "image.generate", images: 2 });
  });

  it("une nouvelle saisie du crédit remet le compteur à zéro (les coûts antérieurs restent dans l'historique)", async () => {
    const res = await usagePut(usageReq(adminCookie, "PUT", { provider: "anthropic", creditUsd: 10 }));
    const s = (await res.json()) as AiUsageSummary;
    const claude = s.providers.find((p) => p.provider === "anthropic")!;
    expect(claude.remainingUsd).toBe(10);
    expect(claude.totalCalls).toBe(1);
    expect(claude.totalCostUsd).toBeCloseTo(0.014, 6);
  });

  it("modèle sans tarif connu : jetons enregistrés, coût null et signalé", async () => {
    process.env.ANTHROPIC_MODEL = "claude-modele-inconnu";
    try {
      expect((await assist(post({ instruction: "Agrandis le titre", context: ctx(), history: [] }))).status).toBe(200);
    } finally {
      delete process.env.ANTHROPIC_MODEL;
    }
    const s = (await (await usageGet(usageReq(adminCookie))).json()) as AiUsageSummary;
    const claude = s.providers.find((p) => p.provider === "anthropic")!;
    expect(claude.unpricedSinceCredit).toBe(1);
    expect(claude.remainingUsd).toBe(10);
    expect(s.recent[0]).toMatchObject({ model: "claude-modele-inconnu", costUsd: null });
  });

  it("cadre en image : brief Claude puis dessin OpenAI, fenêtre découpée, chaque appel compté", async () => {
    await db.query("DELETE FROM ai_usage");
    const res = await frameImage(post({ instruction: "Cadre bronze gravé", count: 2, widthMm: 63, heightMm: 88 }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as FrameImageResponse;
    expect(body.briefModel).toBe("claude-opus-5-5");
    expect(body.proposals).toHaveLength(2);
    const p0 = body.proposals[0]!;
    expect(p0.imagePrompt).toContain("Ornate trading card frame");
    const png = PNG.sync.read(Buffer.from(p0.image!.data, "base64"));
    const alpha = (fx: number, fy: number) => png.data[(png.width * Math.round(png.height * fy) + Math.round(png.width * fx)) * 4 + 3];
    expect(alpha(0.5, 0.3)).toBe(0); // dans la fenêtre (découpée)
    expect(alpha(0.5, 0.65)).toBe(255); // cadre dessiné sous la fenêtre
    const tasks = (await db.query("SELECT provider, task FROM ai_usage ORDER BY id")).rows.map((r) => `${r.provider}:${r.task}`);
    expect(tasks.sort()).toEqual(["anthropic:frame_brief", "openai:image.generate", "openai:image.generate"]);
  });

  it("illustration avec prompt rédigé par Claude : deux appels, prompt réécrit", async () => {
    const res = await generate(post({ prompt: "un renard", count: 1, refine: true }));
    const body = (await res.json()) as { prompt: string; promptModel: string };
    expect(body.promptModel).toBe("claude-opus-5-5");
    expect(body.prompt).toContain("refined by the mock director");
  });

  it("crée lui-même ses tables si la migration 004 n'a pas été appliquée", async () => {
    await db.query("DROP TABLE ai_usage; DROP TABLE ai_budget");
    (globalThis as { __arcanaUsageSchema?: Map<string, unknown> }).__arcanaUsageSchema?.clear();
    expect((await assist(post({ instruction: "Mets le cadre en bleu", context: ctx(), history: [] }))).status).toBe(200);
    expect(Number((await db.query("SELECT count(*) FROM ai_usage")).rows[0].count)).toBe(1);
  });
});
