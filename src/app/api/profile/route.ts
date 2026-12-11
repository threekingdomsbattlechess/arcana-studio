import { profileUpdateSchema } from "@/lib/community/types";
import { handle, ok, readJson } from "@/server/community/http";
import { updateProfile } from "@/server/community/users";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request) {
  return handle(req, "profil", async ({ db, requireMe }) => {
    const me = requireMe();
    const body = await readJson(req, profileUpdateSchema, 1_200_000);
    return ok({ me: await updateProfile(db, me, body) });
  }, { rate: "action" });
}
