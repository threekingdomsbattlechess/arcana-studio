import { z } from "zod";
import { readCookie, SESSION_COOKIE } from "@/server/community/auth";
import { changePassword } from "@/server/community/account";
import { handle, ok, readJson } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ current: z.string().min(1).max(200), next: z.string().max(200) });

/** Changement de mot de passe : les autres sessions du compte sont fermées. */
export function POST(req: Request) {
  return handle(req, "mot de passe", async ({ db, requireMe }) => {
    const me = requireMe();
    const input = await readJson(req, schema);
    return ok(await changePassword(db, me, input, readCookie(req, SESSION_COOKIE)));
  }, { rate: "auth" });
}
