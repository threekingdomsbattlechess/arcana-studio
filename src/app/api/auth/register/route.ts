import { registerSchema } from "@/lib/community/types";
import { createSession, register, sessionCookie } from "@/server/community/auth";
import { cookieSecure } from "@/server/community/config";
import { handle, ok, readJson } from "@/server/community/http";
import { forbidden } from "@/server/community/errors";
import { isOwnerEmail, isPrivate, promoteOwner } from "@/server/site/access";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(req, "inscription", async ({ db }) => {
    const body = await readJson(req, registerSchema);
    // Site privé : seules les inscriptions de l'adresse du propriétaire sont acceptées
    if (isPrivate() && !isOwnerEmail(body.email)) throw forbidden("Les inscriptions sont fermées : le site est privé pour l'instant.");
    const me = await promoteOwner(db, await register(db, body));
    const s = await createSession(db, me.id);
    return ok({ me }, { status: 201, headers: { "set-cookie": sessionCookie(s.token, s.expires, cookieSecure(req)) } });
  }, { rate: "auth" });
}
