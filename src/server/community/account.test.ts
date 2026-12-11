/** Sécurité des comptes sur un VRAI PostgreSQL et un serveur SMTP de test local. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Me } from "@/lib/community/types";
import { createTestDatabase, hasPg } from "../../../test/pg";
import { decodeQuotedPrintable, startTestSmtp } from "../../../test/smtp";
import { poolFor, type Db } from "./db";
import { createSession, login, register, userFromToken } from "./auth";
import { changePassword, confirmPasswordReset, countSessions, logoutEverywhere, requestPasswordReset } from "./account";
import { POST as requestRoute } from "@/app/api/auth/password-reset/request/route";
import { GET as statusRoute } from "@/app/api/community/status/route";

let db: Db;
let drop: () => Promise<void>;
let smtp: Awaited<ReturnType<typeof startTestSmtp>>;
let seq = 0;
const PW = "motdepasse-solide";
const user = (n = `compte${++seq}`): Promise<Me> => register(db, { email: `${n.toLowerCase()}@exemple.test`, username: n, password: PW });

function linkToken(): string {
  const body = decodeQuotedPrintable(smtp.mails.at(-1)!.data);
  const m = body.match(/https:\/\/arcana\.exemple\/\?reset=([A-Za-z0-9_-]+)/);
  if (!m) throw new Error(`Lien absent de l'e-mail :\n${body}`);
  return m[1]!;
}

describe.skipIf(!hasPg)("sécurité des comptes (PostgreSQL réel, SMTP de test)", () => {
  beforeAll(async () => {
    const t = await createTestDatabase();
    drop = t.drop;
    db = poolFor(t.url);
    smtp = await startTestSmtp();
    process.env.DATABASE_URL = t.url;
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = "1000";
    process.env.SMTP_URL = `smtp://127.0.0.1:${smtp.port}`;
    process.env.MAIL_FROM = "Arcana Studio <noreply@arcana.exemple>";
    process.env.APP_URL = "https://arcana.exemple/";
  });
  afterAll(async () => {
    await db?.end();
    await drop?.();
    await smtp?.close();
    delete process.env.SMTP_URL;
  });

  it("changement de mot de passe : ancien refusé, autres sessions fermées, session courante conservée", async () => {
    const me = await user();
    const a = await createSession(db, me.id);
    const b = await createSession(db, me.id);
    await expect(changePassword(db, me, { current: "mauvais-mot-de-passe", next: "nouveau-secret-123" }, a.token)).rejects.toMatchObject({ status: 401 });
    await expect(changePassword(db, me, { current: PW, next: "court" }, a.token)).rejects.toMatchObject({ status: 400 });
    expect(await changePassword(db, me, { current: PW, next: "nouveau-secret-123" }, a.token)).toEqual({ closedSessions: 1 });
    expect(await userFromToken(db, a.token)).not.toBeNull();
    expect(await userFromToken(db, b.token)).toBeNull();
    await expect(login(db, { login: me.username, password: PW })).rejects.toMatchObject({ status: 401 });
    expect((await login(db, { login: me.username, password: "nouveau-secret-123" })).id).toBe(me.id);
  });

  it("déconnexion de tous les appareils", async () => {
    const me = await user();
    await createSession(db, me.id);
    await createSession(db, me.id);
    expect(await countSessions(db, me)).toBe(2);
    expect(await logoutEverywhere(db, me)).toBe(2);
    expect(await countSessions(db, me)).toBe(0);
  });

  it("réinitialisation par e-mail : lien à usage unique, sessions fermées, aucune fuite d'existence", async () => {
    const me = await user("Oublieux");
    const s = await createSession(db, me.id);
    await requestPasswordReset(db, "OUBLIEUX@exemple.test");
    expect(smtp.mails).toHaveLength(1);
    expect(smtp.mails[0]!.to[0]).toContain("oublieux@exemple.test");
    const token = linkToken();
    await expect(confirmPasswordReset(db, token, "abc")).rejects.toMatchObject({ status: 400 });
    await confirmPasswordReset(db, token, "secret-tout-neuf-42");
    expect(await userFromToken(db, s.token)).toBeNull();
    expect((await login(db, { login: "Oublieux", password: "secret-tout-neuf-42" })).id).toBe(me.id);
    // Usage unique
    await expect(confirmPasswordReset(db, token, "encore-un-autre-42")).rejects.toMatchObject({ code: "invalid_token" });
    await expect(confirmPasswordReset(db, "jeton-invente-de-toutes-pieces", "encore-un-autre-42")).rejects.toMatchObject({ code: "invalid_token" });
    // Adresse inconnue : même réponse, aucun e-mail
    await requestPasswordReset(db, "personne@exemple.test");
    expect(smtp.mails).toHaveLength(1);
    // Anti-rafale : une seule demande par minute et par compte
    await requestPasswordReset(db, "oublieux@exemple.test");
    expect(smtp.mails).toHaveLength(1);
  });

  it("lien expiré refusé", async () => {
    const me = await user();
    await requestPasswordReset(db, `${me.username.toLowerCase()}@exemple.test`);
    const token = linkToken();
    await db.query("UPDATE password_resets SET expires_at = now() - interval '1 second' WHERE user_id = $1", [me.id]);
    await expect(confirmPasswordReset(db, token, "secret-tout-neuf-42")).rejects.toMatchObject({ code: "invalid_token" });
  });

  it("route HTTP et état : disponible seulement si le SMTP est configuré", async () => {
    expect(await (await statusRoute()).json()).toMatchObject({ passwordReset: true });
    const res = await requestRoute(new Request("http://localhost/api/auth/password-reset/request", { method: "POST", body: JSON.stringify({ email: "inconnu@exemple.test" }), headers: { "x-arcana-request": "1" } }));
    expect(res.status).toBe(200);
    const saved = process.env.SMTP_URL;
    delete process.env.SMTP_URL;
    try {
      expect(await (await statusRoute()).json()).toMatchObject({ passwordReset: false });
      await expect(requestPasswordReset(db, "x@exemple.test")).rejects.toMatchObject({ status: 503, code: "mail_not_configured" });
    } finally {
      process.env.SMTP_URL = saved;
    }
  });
});
