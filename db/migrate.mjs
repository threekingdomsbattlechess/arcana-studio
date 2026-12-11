#!/usr/bin/env node
/**
 * Applique les migrations SQL de db/migrations (dans l'ordre, une seule fois chacune).
 * Usage : DATABASE_URL=postgres://… node db/migrate.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

/** @param {string} url */
export async function migrate(url) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    // Verrou consultatif : deux migrations simultanées ne peuvent pas se chevaucher.
    await client.query("SELECT pg_advisory_lock(424242)");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const done = new Set((await client.query("SELECT id FROM schema_migrations")).rows.map((r) => r.id));
    const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
    const applied = [];
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = fs.readFileSync(path.join(DIR, f), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [f]);
        await client.query("COMMIT");
        applied.push(f);
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${f} échouée : ${e instanceof Error ? e.message : e}`);
      }
    }
    return applied;
  } finally {
    await client.query("SELECT pg_advisory_unlock(424242)").catch(() => undefined);
    await client.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL n'est pas défini. Exemple : DATABASE_URL=postgres://arcana:motdepasse@localhost:5432/arcana");
    process.exit(1);
  }
  migrate(url)
    .then((a) => console.log(a.length ? `Migrations appliquées : ${a.join(", ")}` : "Base déjà à jour."))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
