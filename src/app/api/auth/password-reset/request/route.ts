import { z } from "zod";
import { requestPasswordReset } from "@/server/community/account";
import { handle, ok, readJson } from "@/server/community/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ email: z.string().trim().min(3).max(320) });

/** Envoie un lien de réinitialisation. Réponse identique que le compte existe ou non. */
export function POST(req: Request) {
  return handle(req, "demande de réinitialisation", async ({ db }) => {
    const { email } = await readJson(req, schema);
    await requestPasswordReset(db, email);
    return ok({ ok: true });
  }, { rate: "auth" });
}
