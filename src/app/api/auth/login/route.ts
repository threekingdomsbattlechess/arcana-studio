import { loginSchema } from "@/lib/community/types";
import { createSession, login, sessionCookie } from "@/server/community/auth";
import { cookieSecure } from "@/server/community/config";
import { handle, ok, readJson } from "@/server/community/http";
import { promoteOwner } from "@/server/site/access";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(req, "connexion", async ({ db }) => {
    const body = await readJson(req, loginSchema);
    const me = await promoteOwner(db, await login(db, body));
    const s = await createSession(db, me.id);
    return ok({ me }, { headers: { "set-cookie": sessionCookie(s.token, s.expires, cookieSecure(req)) } });
  }, { rate: "auth" });
}
