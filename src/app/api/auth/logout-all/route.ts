import { clearSessionCookie } from "@/server/community/auth";
import { logoutEverywhere } from "@/server/community/account";
import { cookieSecure } from "@/server/community/config";
import { handle, ok } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Déconnexion de tous les appareils (toutes les sessions du compte). */
export function POST(req: Request) {
  return handle(req, "déconnexion globale", async ({ db, requireMe }) => {
    const closed = await logoutEverywhere(db, requireMe());
    return ok({ closed }, { headers: { "set-cookie": clearSessionCookie(cookieSecure(req)) } });
  });
}
