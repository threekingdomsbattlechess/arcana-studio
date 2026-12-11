/**
 * Accès au site : « public » (défaut) ou « private » (seul le propriétaire, compte administrateur, peut l'utiliser).
 * Réglages : SITE_ACCESS=private et SITE_ADMIN_EMAIL=<adresse du compte propriétaire>. Pour rouvrir : SITE_ACCESS=public.
 */
import "server-only";
import type { Me } from "@/lib/community/types";
import type { Queryable } from "../community/db";

export const siteAccess = (): "public" | "private" => (process.env.SITE_ACCESS?.trim().toLowerCase() === "private" ? "private" : "public");
export const isPrivate = () => siteAccess() === "private";

const ownerEmail = () => process.env.SITE_ADMIN_EMAIL?.trim().toLowerCase() || null;
export const isOwnerEmail = (email: string | null | undefined) => !!email && !!ownerEmail() && email.trim().toLowerCase() === ownerEmail();

/** Le compte peut-il utiliser le site en mode privé ? (administrateur, ou adresse du propriétaire) */
export const hasSiteAccess = (me: Me | null) => !!me && (me.role === "admin" || isOwnerEmail(me.email));

/** Le compte du propriétaire (SITE_ADMIN_EMAIL) devient administrateur à l'inscription ou à la connexion. */
export async function promoteOwner(db: Queryable, me: Me): Promise<Me> {
  if (me.role === "admin" || !isOwnerEmail(me.email)) return me;
  await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [me.id]);
  return { ...me, role: "admin" };
}

/** Chemins toujours accessibles en mode privé (connexion, état, ressources de la page de connexion). */
export function isPublicPath(path: string): boolean {
  return (
    path === "/acces-prive" ||
    path === "/api/health" ||
    path === "/api/community/status" ||
    path === "/api/auth/login" ||
    path === "/api/auth/logout" ||
    path === "/api/auth/me" ||
    path === "/api/auth/register" || // refusée dans la route sauf pour l'adresse du propriétaire
    path.startsWith("/api/auth/password-reset/") ||
    path.startsWith("/_next/") ||
    path === "/favicon.ico" ||
    path === "/robots.txt"
  );
}
