/** Mode privé : garde globale (proxy) et inscriptions, sur un VRAI PostgreSQL. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createTestDatabase, hasPg } from "../../../test/pg";
import { poolFor, type Db } from "../community/db";
import { createSession, register } from "../community/auth";
import { proxy } from "@/proxy";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";

let db: Db;
let drop: () => Promise<void>;
const H = { "x-arcana-request": "1", "content-type": "application/json" };
const req = (path: string, cookie?: string) => new NextRequest(`http://localhost${path}`, { headers: cookie ? { cookie: `arcana_session=${cookie}` } : {} });
const rewritten = (r: Response) => r.headers.get("x-middleware-rewrite");
const passes = (r: Response) => r.headers.get("x-middleware-next") === "1";

describe.skipIf(!hasPg)("site privé (PostgreSQL réel)", () => {
  beforeAll(async () => {
    const t = await createTestDatabase();
    drop = t.drop;
    db = poolFor(t.url);
    process.env.DATABASE_URL = t.url;
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = "1000";
  });
  afterAll(async () => {
    delete process.env.SITE_ACCESS;
    delete process.env.SITE_ADMIN_EMAIL;
    await db?.end();
    await drop?.();
  });

  it("mode public par défaut : tout passe", async () => {
    delete process.env.SITE_ACCESS;
    expect(passes(await proxy(req("/")))).toBe(true);
    expect(passes(await proxy(req("/api/ai/status")))).toBe(true);
  });

  it("mode privé : visiteurs et comptes ordinaires refusés, propriétaire admis", async () => {
    const other = await register(db, { email: "autre@exemple.test", username: "Autre", password: "motdepasse-solide" });
    process.env.SITE_ACCESS = "private";
    process.env.SITE_ADMIN_EMAIL = "Proprio@Exemple.test";
    // Visiteur anonyme : page de connexion à la place du site, API refusées (IA comprise)
    expect(rewritten(await proxy(req("/")))).toContain("/acces-prive");
    for (const p of ["/api/ai/assist", "/api/ai/image/generate", "/api/cloud/projects", "/api/frames"]) {
      const r = await proxy(req(p));
      expect(r.status, p).toBe(403);
      expect(await r.json()).toMatchObject({ code: "site_private" });
    }
    // Chemins nécessaires à la connexion
    for (const p of ["/acces-prive", "/api/auth/login", "/api/auth/me", "/api/health", "/_next/static/x.js"]) expect(passes(await proxy(req(p))), p).toBe(true);
    // Compte ordinaire connecté : toujours refusé
    const s = await createSession(db, other.id);
    expect(rewritten(await proxy(req("/", s.token)))).toContain("/acces-prive");
    expect((await proxy(req("/api/ai/assist", s.token))).status).toBe(403);
    // Inscription fermée aux autres adresses
    const denied = await registerRoute(new Request("http://localhost/api/auth/register", { method: "POST", headers: H, body: JSON.stringify({ email: "intrus@exemple.test", username: "Intrus", password: "motdepasse-solide" }) }));
    expect(denied.status).toBe(403);
    // Le propriétaire peut s'inscrire et devient administrateur
    const ok = await registerRoute(new Request("http://localhost/api/auth/register", { method: "POST", headers: H, body: JSON.stringify({ email: "proprio@exemple.test", username: "Proprio", password: "motdepasse-solide" }) }));
    expect(ok.status).toBe(201);
    expect(((await ok.json()) as { me: { role: string } }).me.role).toBe("admin");
    const cookie = ok.headers.get("set-cookie")!.match(/arcana_session=([^;]+)/)![1]!;
    expect(passes(await proxy(req("/", decodeURIComponent(cookie))))).toBe(true);
    expect(passes(await proxy(req("/api/ai/assist", decodeURIComponent(cookie))))).toBe(true);
  });

  it("un compte existant à l'adresse du propriétaire devient admin à la connexion ; un admin nommé en base passe aussi", async () => {
    process.env.SITE_ACCESS = "private";
    process.env.SITE_ADMIN_EMAIL = "ancien@exemple.test";
    process.env.SITE_ACCESS = "public";
    await register(db, { email: "ancien@exemple.test", username: "Ancien", password: "motdepasse-solide" });
    process.env.SITE_ACCESS = "private";
    const res = await loginRoute(new Request("http://localhost/api/auth/login", { method: "POST", headers: H, body: JSON.stringify({ login: "Ancien", password: "motdepasse-solide" }) }));
    expect(((await res.json()) as { me: { role: string } }).me.role).toBe("admin");
    const modo = await register(db, { email: "admin2@exemple.test", username: "AdminDeux", password: "motdepasse-solide" });
    await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [modo.id]);
    const s = await createSession(db, modo.id);
    expect(passes(await proxy(req("/", s.token)))).toBe(true);
  });
});
