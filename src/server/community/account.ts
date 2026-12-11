/** Sécurité du compte : changement de mot de passe, déconnexion de tous les appareils, réinitialisation par e-mail. */
import "server-only";
import crypto from "node:crypto";
import { passwordError } from "@/lib/community/rules";
import type { Me } from "@/lib/community/types";
import { mailConfig, sendMail } from "../mail";
import { hashPassword, verifyPassword } from "./auth";
import { tx, type Db, type Queryable } from "./db";
import { CommunityError, invalid } from "./errors";

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const RESET_MINUTES = 60;

export async function changePassword(db: Db, me: Me, input: { current: string; next: string }, currentToken: string | null): Promise<{ closedSessions: number }> {
  const err = passwordError(input.next);
  if (err) throw invalid(err);
  const row = (await db.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [me.id])).rows[0];
  if (!row || !(await verifyPassword(input.current, row.password_hash))) throw new CommunityError(401, "bad_credentials", "Mot de passe actuel incorrect.");
  const hash = await hashPassword(input.next);
  return tx(db, async (c) => {
    await c.query("UPDATE users SET password_hash = $2 WHERE id = $1", [me.id, hash]);
    // Les autres appareils sont déconnectés ; la session courante reste ouverte.
    const res = await c.query("DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2", [me.id, currentToken ? sha256(currentToken) : ""]);
    await c.query("DELETE FROM password_resets WHERE user_id = $1", [me.id]);
    return { closedSessions: res.rowCount ?? 0 };
  });
}

/** Ferme toutes les sessions du compte (y compris celle-ci). */
export async function logoutEverywhere(db: Queryable, me: Me): Promise<number> {
  const res = await db.query("DELETE FROM sessions WHERE user_id = $1", [me.id]);
  return res.rowCount ?? 0;
}

export async function countSessions(db: Queryable, me: Me): Promise<number> {
  const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM sessions WHERE user_id = $1 AND expires_at > now()", [me.id]);
  return rows[0]!.n;
}

export const passwordResetAvailable = () => !!mailConfig();

/**
 * Demande de réinitialisation : envoie un lien à usage unique (valable 1 h) si l'adresse correspond à un compte.
 * La réponse est identique dans tous les cas pour ne pas révéler l'existence d'un compte.
 */
export async function requestPasswordReset(db: Db, email: string): Promise<void> {
  const cfg = mailConfig();
  if (!cfg) throw new CommunityError(503, "mail_not_configured", "La réinitialisation par e-mail n'est pas configurée sur ce serveur.");
  const user = (await db.query<{ id: string; email: string; username: string }>("SELECT id, email, username FROM users WHERE lower(email) = lower($1)", [email.trim()])).rows[0];
  if (!user) return;
  // Pas plus d'une demande par minute et par compte
  const recent = await db.query("SELECT 1 FROM password_resets WHERE user_id = $1 AND created_at > now() - interval '1 minute'", [user.id]);
  if (recent.rowCount) return;
  const token = crypto.randomBytes(32).toString("base64url");
  await db.query("DELETE FROM password_resets WHERE user_id = $1 AND (used_at IS NOT NULL OR expires_at < now())", [user.id]);
  await db.query("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))", [sha256(token), user.id, RESET_MINUTES]);
  const link = `${cfg.appUrl}/?reset=${encodeURIComponent(token)}`;
  try {
    await sendMail(
      user.email,
      "Arcana Studio — réinitialisation du mot de passe",
      `Bonjour ${user.username},\n\nUne réinitialisation du mot de passe de votre compte Arcana Studio a été demandée.\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable ${RESET_MINUTES} minutes, utilisable une seule fois) :\n\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe actuel reste valable.\n`,
    );
  } catch (e) {
    console.error(`[mail] envoi impossible : ${e instanceof Error ? e.message : String(e)}`);
    throw new CommunityError(502, "mail_failed", "L'e-mail n'a pas pu être envoyé. Réessayez plus tard.");
  }
}

/** Applique un nouveau mot de passe avec un jeton valide ; ferme toutes les sessions du compte. */
export async function confirmPasswordReset(db: Db, token: string, next: string): Promise<void> {
  const err = passwordError(next);
  if (err) throw invalid(err);
  const hash = await hashPassword(next);
  await tx(db, async (c) => {
    const row = (await c.query<{ user_id: string }>("SELECT user_id FROM password_resets WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE", [sha256(token)])).rows[0];
    if (!row) throw new CommunityError(400, "invalid_token", "Lien de réinitialisation invalide ou expiré. Faites une nouvelle demande.");
    await c.query("UPDATE password_resets SET used_at = now() WHERE token_hash = $1", [sha256(token)]);
    await c.query("UPDATE users SET password_hash = $2 WHERE id = $1", [row.user_id, hash]);
    await c.query("DELETE FROM sessions WHERE user_id = $1", [row.user_id]);
  });
}
