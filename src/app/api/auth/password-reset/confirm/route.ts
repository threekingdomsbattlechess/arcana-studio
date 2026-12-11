import { z } from "zod";
import { confirmPasswordReset } from "@/server/community/account";
import { handle, ok, readJson } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ token: z.string().min(20).max(200), password: z.string().max(200) });

export function POST(req: Request) {
  return handle(req, "réinitialisation", async ({ db }) => {
    const { token, password } = await readJson(req, schema);
    await confirmPasswordReset(db, token, password);
    return ok({ ok: true });
  }, { rate: "auth" });
}
