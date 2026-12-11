import { handle, ok } from "@/server/community/http";
import { deleteCloudProject, getCloudProject } from "@/server/cloud/projects";
import { invalid } from "@/server/community/errors";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Contenu d'un projet en ligne (dernière révision, ou ?revision=N). */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "ouverture en ligne", async ({ db, requireMe }) => {
    const r = new URL(req.url).searchParams.get("revision");
    const revision = r === null ? undefined : Number(r);
    if (revision !== undefined && (!Number.isInteger(revision) || revision < 1)) throw invalid("Révision invalide.");
    return ok(await getCloudProject(db, requireMe(), (await params).id, revision));
  });
}

export function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, "suppression en ligne", async ({ db, requireMe }) => {
    await deleteCloudProject(db, requireMe(), (await params).id);
    return ok({ ok: true });
  }, { rate: "action" });
}
