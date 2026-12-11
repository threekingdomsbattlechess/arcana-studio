/**
 * Tests d'intégration de la communauté sur un VRAI PostgreSQL (base jetable par fichier).
 * Couvre les tests d'acceptation 21 à 36 au niveau du serveur, plus la sécurité des routes HTTP.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PNG } from "pngjs";
import { createRect, createText, solid } from "@/lib/document/factory";
import type { FramePayload } from "@/lib/library/types";
import type { Me } from "@/lib/community/types";
import { createTestDatabase, hasPg } from "../../../test/pg";
import { poolFor, type Db } from "./db";
import { login, register } from "./auth";
import { getFrameData, getFrameSummary, listFrames, moderate, reportFrame, submitFrame, useFrame, vote, withdrawFrame } from "./frames";
import { listNotifications } from "./notifications";
import { getProfile, updateProfile } from "./users";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { GET as meRoute } from "@/app/api/auth/me/route";
import { POST as voteRoute } from "@/app/api/frames/[id]/vote/route";
import { GET as listRoute, POST as submitRoute } from "@/app/api/frames/route";
import { GET as dataRoute } from "@/app/api/frames/[id]/data/route";

function png(): string {
  const p = new PNG({ width: 4, height: 6 });
  p.data.fill(200);
  return `data:image/png;base64,${PNG.sync.write(p).toString("base64")}`;
}
const PREVIEW = png();

let variantSeq = 0;
/** Cadre distinct à chaque appel (couleurs et zones différentes : pas de rejet pour similarité). */
function uniqueFrame(): FramePayload {
  const k = ++variantSeq;
  const hue = (k * 47) % 360;
  const col = (l: number) => {
    const c = (1 - Math.abs(2 * l - 1)) * 0.8;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
    const m = l - c / 2;
    return `#${[r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  };
  const layers = [
    createRect({ x: 0, y: 0, width: 744, height: 1039, fill: solid(col(0.2)), role: "outer" }),
    createRect({ x: 20 + (k % 7) * 9, y: 90 + (k % 5) * 13, width: 600 - (k % 6) * 20, height: 380 + (k % 4) * 25, fill: solid(col(0.7)), role: "art" }),
    createText({ x: 30, y: 30 + (k % 9) * 4, width: 400, height: 50, text: `Cadre ${k}` }),
    createRect({ x: 40, y: 700 + (k % 3) * 20, width: 660, height: 260, fill: solid(col(0.85)), role: "text" }),
  ];
  return { widthMm: 63, heightMm: 88, cornerRadiusMm: 3, layers, assets: {}, assetData: {} };
}

let db: Db;
let drop: () => Promise<void>;
let userSeq = 0;

async function user(name?: string): Promise<Me> {
  const n = name ?? `votant${++userSeq}`;
  return register(db, { email: `${n.toLowerCase()}@exemple.test`, username: n, password: "motdepasse-solide" });
}
async function voters(n: number): Promise<Me[]> {
  const out: Me[] = [];
  for (let i = 0; i < n; i++) out.push(await user());
  return out;
}
async function makeModerator(name: string): Promise<Me> {
  const m = await user(name);
  await db.query("UPDATE users SET role = 'moderator' WHERE id = $1", [m.id]);
  return { ...m, role: "moderator" };
}
const submit = (me: Me, payload = uniqueFrame(), title = "Mon cadre") => submitFrame(db, me, { title, description: "", style: "pastel", tags: [], payload, preview: PREVIEW });

let pool: Me[] = [];
/** Amène un cadre à `n` votes positifs avec des comptes distincts. */
async function upvote(frameId: string, n: number) {
  while (pool.length < n) pool.push(await user());
  let last;
  for (let i = 0; i < n; i++) last = await vote(db, pool[i]!, frameId, 1);
  return last!;
}

describe.skipIf(!hasPg)("communauté (PostgreSQL réel)", () => {
  let sakura: Me;
  let akira: Me;
  let modo: Me;
  let modo2: Me;

  beforeAll(async () => {
    const t = await createTestDatabase();
    drop = t.drop;
    db = poolFor(t.url);
    process.env.DATABASE_URL = t.url;
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = "1000";
    process.env.COMMUNITY_RATE_LIMIT_PER_MINUTE = "10000";
    delete process.env.COMMUNITY_MODERATION;
    sakura = await user("Sakura");
    akira = await user("Akira");
    modo = await makeModerator("Modo");
    modo2 = await makeModerator("Modo2");
  });
  afterAll(async () => {
    await db?.end();
    await drop?.();
  });

  it("comptes : inscription, connexion, pseudonymes uniques et non réutilisables", async () => {
    await expect(user("sakura")).rejects.toMatchObject({ code: "username_taken" });
    await expect(login(db, { login: "Sakura", password: "faux-mot-de-passe" })).rejects.toMatchObject({ status: 401 });
    expect((await login(db, { login: "sakura@exemple.test", password: "motdepasse-solide" })).id).toBe(sakura.id);
    const renamer = await user("AncienNom");
    await updateProfile(db, renamer, { username: "NouveauNom" });
    // L'ancien pseudonyme reste réservé : personne d'autre ne peut le prendre.
    await expect(user("AncienNom")).rejects.toMatchObject({ code: "username_taken" });
  });

  it("21-22 : soumettre un cadre ; il apparaît dans les propositions", async () => {
    const f = await submit(sakura);
    expect(f.status).toBe("pending");
    expect(f.creatorNameAtSubmission).toBe("Sakura");
    expect(f.positive).toBe(0);
    const list = await listFrames(db, akira, { section: "vote", sort: "recent", page: 1, pageSize: 60 });
    expect(list.frames.map((x) => x.id)).toContain(f.id);
    const validated = await listFrames(db, null, { section: "validated", sort: "recent", page: 1, pageSize: 60 });
    expect(validated.frames.map((x) => x.id)).not.toContain(f.id);
  });

  it("23 : le créateur ne peut pas voter pour son cadre", async () => {
    const f = await submit(sakura);
    await expect(vote(db, sakura, f.id, 1)).rejects.toMatchObject({ status: 403 });
  });

  it("24 : pas de double vote positif d'un même compte (y compris en parallèle)", async () => {
    const f = await submit(sakura);
    await vote(db, akira, f.id, 1);
    await vote(db, akira, f.id, 1);
    await Promise.all([vote(db, akira, f.id, 1), vote(db, akira, f.id, 1), vote(db, akira, f.id, 1)]);
    const s = await getFrameSummary(db, akira, f.id);
    expect(s.positive).toBe(1);
    expect(s.myVote).toBe(1);
    const n = await db.query("SELECT count(*)::int AS n FROM frame_votes WHERE frame_id = $1", [f.id]);
    expect(n.rows[0].n).toBe(1);
  });

  it("25 : changement et retrait de vote ; positifs et négatifs comptés séparément", async () => {
    const f = await submit(sakura);
    const [a, b] = await voters(2);
    await vote(db, a!, f.id, 1);
    await vote(db, b!, f.id, -1);
    let s = await vote(db, a!, f.id, -1);
    expect([s.positive, s.negative]).toEqual([0, 2]);
    s = await vote(db, a!, f.id, 0);
    expect([s.positive, s.negative]).toEqual([0, 1]);
    s = await vote(db, a!, f.id, 1);
    expect([s.positive, s.negative]).toEqual([1, 1]);
  });

  it("26-27 : 19 positifs et 4 négatifs → en attente ; 20 positifs → seuil atteint ; paliers notifiés une fois", async () => {
    const f = await submit(sakura, uniqueFrame(), "Cadre du seuil");
    const neg = await voters(4);
    for (const v of neg) await vote(db, v, f.id, -1);
    let s = await upvote(f.id, 19);
    expect(s).toMatchObject({ positive: 19, negative: 4, status: "pending" });
    // Oscillation autour d'un palier : pas de notification en double
    await vote(db, pool[18]!, f.id, 0);
    await vote(db, pool[18]!, f.id, 1);
    s = await vote(db, pool[19] ?? (pool[19] = await user()), f.id, 1);
    expect(s).toMatchObject({ positive: 20, negative: 4, status: "in_review" });
    const notes = (await listNotifications(db, sakura.id, 200)).items.filter((n) => n.frameId === f.id).map((n) => n.message);
    for (const m of ["(5/20)", "(10/20)", "(15/20)", "19 votes positifs", "atteint 20 votes positifs"]) {
      expect(notes.filter((t) => t.includes(m))).toHaveLength(1);
    }
    // Pas encore public : la modération s'applique d'abord (test 28)
    await expect(getFrameData(db, akira, f.id)).rejects.toMatchObject({ status: 403 });
    const pub = await listFrames(db, null, { section: "validated", sort: "recent", page: 1, pageSize: 60 });
    expect(pub.frames.map((x) => x.id)).not.toContain(f.id);
    // Avant validation, un retrait de vote fait repasser sous le seuil
    s = await vote(db, pool[0]!, f.id, 0);
    expect(s).toMatchObject({ positive: 19, status: "pending" });
    s = await vote(db, pool[0]!, f.id, 1);
    expect(s.status).toBe("in_review");
  });

  it("28 : la modération s'applique avant publication (validation impossible sous 20 votes, refus motivé)", async () => {
    const low = await submit(akira);
    await upvote(low.id, 12);
    await expect(moderate(db, modo, low.id, "approve", "")).rejects.toMatchObject({ code: "bad_status" });
    await expect(moderate(db, akira, low.id, "approve", "")).rejects.toMatchObject({ status: 403 });
    await expect(moderate(db, modo, low.id, "reject", "")).rejects.toMatchObject({ status: 400 });
    const r = await moderate(db, modo, low.id, "reject", "Reprend un logo protégé");
    expect(r.status).toBe("rejected");
    await expect(vote(db, sakura, low.id, 1)).rejects.toMatchObject({ code: "votes_closed" });
    const msg = (await listNotifications(db, akira.id)).items.find((n) => n.frameId === low.id);
    expect(msg?.message).toContain("refusé par la modération");
  });

  it("29-32 : Pseudo, Pseudo+01, Pseudo+02 ; les refus ne consomment pas de numéro ; noms stables", async () => {
    const creator = await user("Hoshi");
    const names: string[] = [];
    for (let i = 0; i < 4; i++) {
      const f = await submit(creator, uniqueFrame(), `Cadre ${i}`);
      await upvote(f.id, 20);
      if (i === 1) {
        // Le 2e atteint le seuil mais est refusé : il ne compte pas
        await moderate(db, modo, f.id, "reject", "Qualité insuffisante");
        continue;
      }
      names.push((await moderate(db, modo, f.id, "approve", "")).publicName!);
    }
    expect(names).toEqual(["Hoshi", "Hoshi+01", "Hoshi+02"]);
    // Un cadre validé ne perd pas son statut si un ancien votant veut retirer son vote
    const first = (await listFrames(db, null, { section: "validated", sort: "recent", q: "Hoshi", page: 1, pageSize: 60 })).frames.find((x) => x.publicName === "Hoshi")!;
    await expect(vote(db, pool[0]!, first.id, 0)).rejects.toMatchObject({ code: "votes_closed" });
    expect((await getFrameSummary(db, null, first.id)).status).toBe("validated");
    // Changement de pseudonyme : noms publiés inchangés, numérotation continue
    const renamed = await updateProfile(db, creator, { username: "Etoile" });
    const next = await submit(renamed, uniqueFrame(), "Après renommage");
    await upvote(next.id, 20);
    expect((await moderate(db, modo, next.id, "approve", "")).publicName).toBe("Etoile+03");
    expect((await getFrameSummary(db, null, first.id)).publicName).toBe("Hoshi");
    const prof = await getProfile(db, null, "Etoile");
    expect(prof.stats.validated).toBe(4);
    expect(prof.badges.map((b) => b.label)).toContain("Premier cadre validé");
  });

  it("33 : deux validations simultanées ne créent pas de doublons", async () => {
    const creator = await user("Kumo");
    const frames = [];
    for (let i = 0; i < 4; i++) {
      const f = await submit(creator, uniqueFrame(), `Simultané ${i}`);
      await upvote(f.id, 20);
      frames.push(f);
    }
    // 4 validations en parallèle, par deux modérateurs différents
    const out = await Promise.all(frames.map((f, i) => moderate(db, i % 2 ? modo : modo2, f.id, "approve", "")));
    expect(out.map((f) => f.publicName).sort()).toEqual(["Kumo", "Kumo+01", "Kumo+02", "Kumo+03"]);
    const seqs = await db.query("SELECT validation_sequence FROM frames WHERE creator_id = $1 ORDER BY 1", [creator.id]);
    expect(seqs.rows.map((r) => r.validation_sequence)).toEqual([1, 2, 3, 4]);
    // Double validation simultanée du MÊME cadre : une seule réussit
    const f = await submit(creator, uniqueFrame(), "Doublon");
    await upvote(f.id, 20);
    const res = await Promise.allSettled([moderate(db, modo, f.id, "approve", ""), moderate(db, modo2, f.id, "approve", "")]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await getFrameSummary(db, null, f.id)).publicName).toBe("Kumo+04");
  });

  it("34-35 : tout utilisateur peut utiliser un cadre publié ; l'original n'est jamais modifié", async () => {
    const f = await submit(sakura, uniqueFrame(), "Cadre public");
    await upvote(f.id, 20);
    const v = await moderate(db, modo, f.id, "approve", "");
    const before = (await db.query("SELECT editable_data FROM frames WHERE id = $1", [f.id])).rows[0].editable_data;
    const users = await voters(3);
    for (const u of users) {
      const got = await useFrame(db, u, f.id);
      expect(got.name).toBe(v.publicName);
      // L'utilisateur modifie SA copie
      (got.payload.layers[0] as { fill: unknown }).fill = solid("#00FF00");
      got.payload.layers.pop();
    }
    await useFrame(db, users[0]!, f.id); // une seule utilisation comptée par compte
    const after = (await db.query("SELECT editable_data, use_count FROM frames WHERE id = $1", [f.id])).rows[0];
    expect(after.editable_data).toEqual(before);
    expect(after.use_count).toBe(3);
    // Lecture anonyme des données d'un cadre publié
    expect((await getFrameData(db, null, f.id)).payload.layers).toHaveLength(before.layers.length);
  });

  it("36 : une variante dérivée est une nouvelle proposition soumise à un nouveau vote", async () => {
    const original = await submit(sakura, uniqueFrame(), "Original de Sakura");
    await upvote(original.id, 20);
    const pub = await moderate(db, modo, original.id, "approve", "");
    const { payload } = await useFrame(db, akira, original.id);
    // Copie identique : refusée
    await expect(submit(akira, { ...structuredClone(payload), communityOriginId: original.id })).rejects.toMatchObject({ code: "duplicate" });
    // Retouche infime : refusée pour similarité
    const tiny = structuredClone(payload);
    tiny.layers[0]!.x += 0.5;
    await expect(submit(akira, { ...tiny, communityOriginId: original.id })).rejects.toMatchObject({ code: expect.stringMatching(/too_similar|duplicate/) });
    // Variante significative : nouvelle proposition
    const variant = structuredClone(payload);
    (variant.layers[1] as { fill: unknown }).fill = solid("#123456");
    variant.layers.push(createRect({ x: 300, y: 10, width: 140, height: 40, fill: solid("#E0B04A"), role: "ornament" }));
    variant.layers.push(createRect({ x: 20, y: 980, width: 700, height: 30, fill: solid("#E0B04A"), role: "ornament" }));
    const v = await submit(akira, { ...variant, communityOriginId: original.id }, "Variante d'Akira");
    expect(v).toMatchObject({ status: "pending", positive: 0, negative: 0 });
    expect(v.origin).toMatchObject({ id: original.id, publicName: pub.publicName, creatorUsername: "Sakura" });
    await upvote(v.id, 19);
    expect((await getFrameSummary(db, null, v.id)).status).toBe("pending");
    await upvote(v.id, 20);
    const done = await moderate(db, modo, v.id, "approve", "");
    expect(done.publicName).toMatch(/^Akira(\+\d{2})?$/);
    expect(done.creator.username).toBe("Akira");
    const sakuraNotes = (await listNotifications(db, sakura.id, 200)).items.map((n) => n.message);
    expect(sakuraNotes.some((m) => m.includes("Une variante") && m.includes(done.publicName!))).toBe(true);
    // L'original reste inchangé et à Sakura
    expect((await getFrameSummary(db, null, original.id))).toMatchObject({ publicName: pub.publicName, status: "validated" });
  });

  it("retrait de publication, signalement unique, retrait d'une proposition par son créateur", async () => {
    const f = await submit(akira, uniqueFrame(), "À signaler");
    await reportFrame(db, sakura, f.id, "droits", "Image non libre");
    await expect(reportFrame(db, sakura, f.id, "droits", "")).rejects.toMatchObject({ code: "already_reported" });
    await expect(reportFrame(db, akira, f.id, "autre", "")).rejects.toMatchObject({ status: 403 });
    const modoNotes = (await listNotifications(db, modo.id, 200)).items;
    expect(modoNotes.some((n) => n.type === "report" && n.frameId === f.id)).toBe(true);
    await upvote(f.id, 20);
    const v = await moderate(db, modo, f.id, "approve", "");
    const removed = await moderate(db, modo, f.id, "remove", "Droits non respectés");
    expect(removed.status).toBe("removed");
    await expect(useFrame(db, sakura, f.id)).rejects.toMatchObject({ status: 404 });
    await expect(getFrameSummary(db, sakura, f.id)).rejects.toMatchObject({ status: 404 });
    expect((await listNotifications(db, akira.id)).items.some((n) => n.message.includes(`${v.publicName} a été retiré`))).toBe(true);
    // Le numéro reste consommé : le suivant d'Akira continue la numérotation
    const g = await submit(akira, uniqueFrame(), "Retiré par moi");
    expect((await withdrawFrame(db, akira, g.id)).status).toBe("withdrawn");
    await expect(withdrawFrame(db, sakura, f.id)).rejects.toMatchObject({ status: 403 });
  });

  it("modération automatique (COMMUNITY_MODERATION=auto) : validation au 20e vote sans signalement", async () => {
    process.env.COMMUNITY_MODERATION = "auto";
    try {
      const c = await user("Auto");
      const f = await submit(c, uniqueFrame(), "Auto 1");
      const s = await upvote(f.id, 20);
      expect(s).toMatchObject({ status: "validated", publicName: "Auto" });
      const g = await submit(c, uniqueFrame(), "Auto 2");
      await reportFrame(db, akira, g.id, "contenu", "");
      const t = await upvote(g.id, 20);
      expect(t.status).toBe("in_review"); // signalement ouvert → modérateur requis
    } finally {
      delete process.env.COMMUNITY_MODERATION;
    }
  });

  describe("routes HTTP", () => {
    const req = (url: string, init: RequestInit & { cookie?: string } = {}) =>
      new Request(`http://localhost${url}`, {
        ...init,
        headers: { "content-type": "application/json", host: "localhost", ...(init.cookie ? { cookie: init.cookie } : {}), ...(init.headers as Record<string, string>) },
      });
    const params = (id: string) => ({ params: Promise.resolve({ id }) });

    it("inscription → cookie de session httpOnly ; refus sans en-tête anti-CSRF", async () => {
      const body = JSON.stringify({ email: "http@exemple.test", username: "HttpUser", password: "motdepasse-solide" });
      const denied = await registerRoute(req("/api/auth/register", { method: "POST", body }));
      expect(denied.status).toBe(403);
      const res = await registerRoute(req("/api/auth/register", { method: "POST", body, headers: { "x-arcana-request": "1", origin: "http://localhost" } }));
      expect(res.status).toBe(201);
      const cookie = res.headers.get("set-cookie")!;
      expect(cookie).toMatch(/HttpOnly/);
      const session = cookie.split(";")[0]!;
      const me = await (await meRoute(req("/api/auth/me", { cookie: session }))).json();
      expect(me.me.username).toBe("HttpUser");
      // Origine étrangère refusée
      const cross = await voteRoute(req("/api/frames/x/vote", { method: "POST", body: '{"value":1}', cookie: session, headers: { "x-arcana-request": "1", origin: "https://malveillant.example" } }), params("x"));
      expect(cross.status).toBe(403);
    });

    it("proposition, vote et données via les routes ; non connecté → 401", async () => {
      const login1 = await registerRoute(req("/api/auth/register", { method: "POST", body: JSON.stringify({ email: "h1@exemple.test", username: "HttpA", password: "motdepasse-solide" }), headers: { "x-arcana-request": "1" } }));
      const login2 = await registerRoute(req("/api/auth/register", { method: "POST", body: JSON.stringify({ email: "h2@exemple.test", username: "HttpB", password: "motdepasse-solide" }), headers: { "x-arcana-request": "1" } }));
      const a = login1.headers.get("set-cookie")!.split(";")[0]!;
      const b = login2.headers.get("set-cookie")!.split(";")[0]!;
      const sub = JSON.stringify({ title: "Via HTTP", description: "", style: "manga", tags: ["test"], payload: uniqueFrame(), preview: PREVIEW });
      expect((await submitRoute(req("/api/frames", { method: "POST", body: sub, headers: { "x-arcana-request": "1" } }))).status).toBe(401);
      const created = await submitRoute(req("/api/frames", { method: "POST", body: sub, cookie: a, headers: { "x-arcana-request": "1" } }));
      expect(created.status).toBe(201);
      const { frame } = await created.json();
      const self = await voteRoute(req(`/api/frames/${frame.id}/vote`, { method: "POST", body: '{"value":1}', cookie: a, headers: { "x-arcana-request": "1" } }), params(frame.id));
      expect(self.status).toBe(403);
      const ok = await voteRoute(req(`/api/frames/${frame.id}/vote`, { method: "POST", body: '{"value":1}', cookie: b, headers: { "x-arcana-request": "1" } }), params(frame.id));
      expect((await ok.json()).frame.positive).toBe(1);
      const list = await (await listRoute(req("/api/frames?section=vote&q=Via%20HTTP", { cookie: b }))).json();
      expect(list.frames[0]).toMatchObject({ id: frame.id, myVote: 1 });
      expect((await dataRoute(req(`/api/frames/${frame.id}/data`, { cookie: b }), params(frame.id))).status).toBe(403);
      expect((await dataRoute(req(`/api/frames/${frame.id}/data`, { cookie: a }), params(frame.id))).status).toBe(200);
      const bad = await voteRoute(req(`/api/frames/pas-un-id/vote`, { method: "POST", body: '{"value":1}', cookie: b, headers: { "x-arcana-request": "1" } }), params("pas-un-id"));
      expect(bad.status).toBe(404);
    });
  });
});

