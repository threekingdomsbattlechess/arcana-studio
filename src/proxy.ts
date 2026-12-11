/**
 * Garde d'accès globale (Proxy Next.js, environnement Node.js) : en mode privé, toute page et toute route API
 * (IA comprise) exige la session du propriétaire. Les autres visiteurs voient la page de connexion /acces-prive.
 */
import { NextResponse, type NextRequest } from "next/server";
import { hasSiteAccess, isPrivate, isPublicPath } from "@/server/site/access";
import { SESSION_COOKIE, userFromToken } from "@/server/community/auth";
import { databaseUrl } from "@/server/community/config";
import { getDb } from "@/server/community/db";

export async function proxy(req: NextRequest) {
  if (!isPrivate()) return NextResponse.next();
  const path = req.nextUrl.pathname;
  if (isPublicPath(path)) return NextResponse.next();
  let allowed = false;
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (token && databaseUrl()) {
    try {
      allowed = hasSiteAccess(await userFromToken(getDb(), token));
    } catch (e) {
      console.error(`[accès] vérification impossible : ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (allowed) return NextResponse.next();
  if (path.startsWith("/api/")) {
    return NextResponse.json({ error: "Site privé : connexion du propriétaire requise.", code: "site_private" }, { status: 403, headers: { "cache-control": "no-store" } });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/acces-prive";
  url.search = "";
  return NextResponse.rewrite(url, { headers: { "cache-control": "no-store" } });
}

export const config = {
  // Tout sauf les fichiers statiques compilés
  matcher: ["/((?!_next/static|_next/image).*)"],
};
