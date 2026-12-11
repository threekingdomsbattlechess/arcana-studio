/** Base PostgreSQL jetable pour un fichier de test (créée sur le serveur de test, migrée, supprimée à la fin). */
import { inject } from "vitest";
import pg from "pg";
import { migrate } from "../db/migrate.mjs";

export const PG_URL = inject("pgUrl");
export const hasPg = !!PG_URL;

export async function createTestDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `arcana_t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = new pg.Client({ connectionString: PG_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const u = new URL(PG_URL);
  u.pathname = `/${name}`;
  const url = u.toString();
  await migrate(url);
  return {
    url,
    drop: async () => {
      const a = new pg.Client({ connectionString: PG_URL });
      await a.connect();
      await a.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await a.end();
    },
  };
}
