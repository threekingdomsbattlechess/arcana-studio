import { z } from "zod";
import type { Me } from "@/lib/community/types";
import { handle, ok, readJson } from "@/server/community/http";
import { forbidden } from "@/server/community/errors";
import { setBudget, usageSummary, USAGE_PROVIDERS } from "@/server/ai/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function requireAdmin(me: Me): void {
  if (me.role !== "admin") throw forbidden("Réservé à l'administrateur du site.");
}

/** Consommation IA enregistrée et solde estimé (administrateur uniquement). */
export function GET(req: Request) {
  return handle(req, "ai.usage", async ({ db, requireMe }) => {
    requireAdmin(requireMe());
    return ok(await usageSummary(db));
  });
}

const budgetSchema = z.object({
  provider: z.enum(USAGE_PROVIDERS),
  /** Crédit disponible chez le fournisseur, en dollars US ; null pour retirer */
  creditUsd: z.number().min(0).max(100_000).nullable(),
});

/** Saisit le crédit de départ d'un fournisseur : le solde estimé repart de maintenant. */
export function PUT(req: Request) {
  return handle(
    req,
    "ai.usage.budget",
    async ({ db, requireMe }) => {
      requireAdmin(requireMe());
      const body = await readJson(req, budgetSchema);
      await setBudget(db, body.provider, body.creditUsd);
      return ok(await usageSummary(db));
    },
    { rate: "action" },
  );
}
