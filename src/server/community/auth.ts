/** Comptes et sessions : mots de passe hachés (scrypt), jetons de session aléatoires (cookie httpOnly). */
import "server-only";
import crypto from "node:crypto";
import { promisify } from "node:util";
import { EMAIL_RE, passwordError, usernameError, usernameKey } from "@/lib/community/rules";
import type { Me, Role } from "@/lib/community/types";
import { tx, type Db, type Queryable } from "./db";
import { CommunityError, conflict, invalid, unauthorized } from "./errors";

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number, opts: crypto.ScryptOptions) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_COOKIE = "arcana_session";
export const SESSION_DAYS = 30;

export async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const key = await scrypt(pw, Buffer.from(salt, "base64"), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem });
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

interface UserRow {
  id: string;
  email: string;
  username: string;
  role: Role;
  created_at: Date;
  avatar_mime: string | null;
  bio: string;
}

export function toMe(u: UserRow): Me {
  return { id: u.id, email: u.email, username: u.username, role: u.role, createdAt: u.created_at.toISOString(), hasAvatar: !!u.avatar_mime, bio: u.bio };
}

const USER_COLS = "id, email, username, role, created_at, avatar_mime, bio";

export async function register(db: Db, input: { email: string; username: string; password: string }): Promise<Me> {
  const email = input.email.trim().toLowerCase();
  const username = input.username.trim().normalize("NFC");
  if (!EMAIL_RE.test(email)) throw invalid("Adresse e-mail invalide.");
  const ue = usernameError(username);
  if (ue) throw invalid(ue);
  const pe = passwordError(input.password);
  if (pe) throw invalid(pe);
  const hash = await hashPassword(input.password);
  return tx(db, async (c) => {
    const taken = await c.query("SELECT 1 FROM usernames WHERE name_key = $1", [usernameKey(username)]);
    if (taken.rowCount) throw conflict("username_taken", "Ce pseudonyme est déjà utilisé (ou l'a été par un autre compte).");
    const dupe = await c.query("SELECT 1 FROM users WHERE lower(email) = $1", [email]);
    if (dupe.rowCount) throw conflict("email_taken", "Un compte existe déjà avec cette adresse e-mail.");
    try {
      const { rows } = await c.query<UserRow>(`INSERT INTO users (email, username, password_hash) VALUES ($1, $2, $3) RETURNING ${USER_COLS}`, [email, username, hash]);
      const u = rows[0]!;
      await c.query("INSERT INTO usernames (name_key, user_id, name) VALUES ($1, $2, $3)", [usernameKey(username), u.id, username]);
      await c.query("INSERT INTO audit_log (actor_id, action, details) VALUES ($1, 'register', $2)", [u.id, { username }]);
      return toMe(u);
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw conflict("username_taken", "Ce pseudonyme ou cette adresse e-mail est déjà utilisé.");
      throw e;
    }
  });
}

/** Vérifie les identifiants (e-mail ou pseudonyme). Message identique dans tous les cas d'échec. */
export async function login(db: Db, input: { login: string; password: string }): Promise<Me> {
  const l = input.login.trim();
  const { rows } = await db.query<UserRow & { password_hash: string }>(
    `SELECT ${USER_COLS}, password_hash FROM users WHERE lower(email) = lower($1) OR lower(username) = $2 LIMIT 1`,
    [l, usernameKey(l)],
  );
  const u = rows[0];
  // Calcul effectué même sans compte, pour ne pas révéler son existence par le temps de réponse.
  const ok = await verifyPassword(input.password, u?.password_hash ?? "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
  if (!u || !ok) throw new CommunityError(401, "bad_credentials", "Identifiant ou mot de passe incorrect.");
  return toMe(u);
}

export async function createSession(db: Queryable, userId: string): Promise<{ token: string; expires: Date }> {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [sha256(token), userId, expires]);
  // Nettoyage opportuniste des sessions expirées
  await db.query("DELETE FROM sessions WHERE expires_at < now()");
  return { token, expires };
}

export async function deleteSession(db: Queryable, token: string): Promise<void> {
  await db.query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
}

export async function userFromToken(db: Queryable, token: string | null | undefined): Promise<Me | null> {
  if (!token || token.length > 200) return null;
  const { rows } = await db.query<UserRow>(
    `SELECT u.id, u.email, u.username, u.role, u.created_at, u.avatar_mime, u.bio FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ? toMe(rows[0]) : null;
}

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

export function sessionCookie(token: string, expires: Date, secure: boolean): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Expires=${expires.toUTCString()}${secure ? "; Secure" : ""}`;
}

export function clearSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export async function requireUser(db: Queryable, req: Request): Promise<Me> {
  const me = await userFromToken(db, readCookie(req, SESSION_COOKIE));
  if (!me) throw unauthorized();
  return me;
}
