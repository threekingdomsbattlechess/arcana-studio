import { handle, ok, readJson } from "@/server/community/http";
import { listCloudProjects, saveCloudProject, saveSchema } from "@/server/cloud/projects";
import { maxProjectBytes } from "@/server/cloud/config";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Projets en ligne du compte connecté et espace utilisé. */
export function GET(req: Request) {
  return handle(req, "projets en ligne", async ({ db, requireMe }) => ok(await listCloudProjects(db, requireMe())));
}

/** Enregistre (ou met à jour) un projet en ligne. Corps : { file, baseRevision, force }. */
export function POST(req: Request) {
  return handle(
    req,
    "enregistrement en ligne",
    async ({ db, requireMe }) => {
      const me = requireMe();
      // Le fichier est une chaîne JSON dans un JSON : marge pour l'échappement des guillemets
      const input = await readJson(req, saveSchema, Math.ceil(maxProjectBytes() * 1.25) + 4096);
      return ok({ project: await saveCloudProject(db, me, input) });
    },
    { rate: "action" },
  );
}
