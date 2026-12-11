/** Accès PostgreSQL : un pool partagé et des transactions avec nouvelle tentative. */
import "server-only";
import pg from "pg";
import { databaseUrl } from "./config";
import { notConfigured } from "./errors";

export type Db = pg.Pool;
export type Tx = pg.PoolClient;
export type Queryable = Pick<pg.Pool, "query">;

const g = globalThis as unknown as { __arcanaPools?: Map<string, pg.Pool> };

export function poolFor(url: string): pg.Pool {
  g.__arcanaPools ??= new Map();
  let p = g.__arcanaPools.get(url);
  if (!p) {
    p = new pg.Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX ?? 10) });
    p.on("error", (e) => console.error("[db] connexion perdue :", e.message));
    g.__arcanaPools.set(url, p);
  }
  return p;
}

/** Pool de l'application (erreur 503 claire si DATABASE_URL n'est pas défini). */
export function getDb(): Db {
  const url = databaseUrl();
  if (!url) throw notConfigured();
  return poolFor(url);
}

const RETRYABLE = new Set(["40001", "40P01"]); // sérialisation, interblocage

/** Exécute `fn` dans une transaction ; annule tout en cas d'erreur, réessaie sur conflit de concurrence. */
export async function tx<T>(db: Db, fn: (c: Tx) => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 0; ; i++) {
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      const out = await fn(c);
      await c.query("COMMIT");
      return out;
    } catch (e) {
      await c.query("ROLLBACK").catch(() => undefined);
      const code = (e as { code?: string }).code;
      if (code && RETRYABLE.has(code) && i < attempts - 1) continue;
      throw e;
    } finally {
      c.release();
    }
  }
}
