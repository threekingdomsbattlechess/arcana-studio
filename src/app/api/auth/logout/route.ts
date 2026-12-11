import { clearSessionCookie, deleteSession, readCookie, SESSION_COOKIE } from "@/server/community/auth";
import { cookieSecure } from "@/server/community/config";
import { handle, ok } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(req, "déconnexion", async ({ db }) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) await deleteSession(db, token);
    return ok({ ok: true }, { headers: { "set-cookie": clearSessionCookie(cookieSecure(req)) } });
  });
}
