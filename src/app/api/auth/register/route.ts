import { registerSchema } from "@/lib/community/types";
import { createSession, register, sessionCookie } from "@/server/community/auth";
import { cookieSecure } from "@/server/community/config";
import { handle, ok, readJson } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(req, "inscription", async ({ db }) => {
    const body = await readJson(req, registerSchema);
    const me = await register(db, body);
    const s = await createSession(db, me.id);
    return ok({ me }, { status: 201, headers: { "set-cookie": sessionCookie(s.token, s.expires, cookieSecure(req)) } });
  }, { rate: "auth" });
}
