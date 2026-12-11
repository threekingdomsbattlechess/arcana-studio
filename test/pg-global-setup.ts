/**
 * Mise en place des tests d'intégration PostgreSQL (vitest globalSetup).
 * - TEST_DATABASE_URL défini : ce serveur est utilisé (une base jetable par fichier de test y est créée).
 * - sinon : un cluster PostgreSQL temporaire est démarré avec les binaires installés (scripts/pg-temp.mjs).
 * - si aucun PostgreSQL n'est disponible, les tests de la communauté sont IGNORÉS et le signalent.
 */
import type { TestProject } from "vitest/node";
import { startTempPostgres } from "../scripts/pg-temp.mjs";

let stop: (() => Promise<void>) | null = null;

export default async function setup(project: TestProject) {
  let url: string | null = process.env.TEST_DATABASE_URL ?? null;
  let reason = "";
  if (!url) {
    try {
      const pg = await startTempPostgres({ port: Number(process.env.PG_TEMP_PORT ?? 55433) });
      url = pg.url;
      stop = pg.stop;
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
      console.warn(`\n⚠ Tests de la communauté ignorés : aucun PostgreSQL disponible (${reason}).\n  Définissez TEST_DATABASE_URL ou installez PostgreSQL.\n`);
    }
  }
  project.provide("pgUrl", url ?? "");
  return async () => {
    await stop?.();
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    pgUrl: string;
  }
}
