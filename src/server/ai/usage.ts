/**
 * Journal des coûts IA (PostgreSQL). Chaque appel réussi au fournisseur est
 * enregistré avec les jetons que SON API a déclarés ; le solde restant est
 * estimé : crédit saisi par l'administrateur − coûts enregistrés depuis.
 * Sans DATABASE_URL, rien n'est enregistré (et l'interface le dit).
 */
import "server-only";
import type { AiUsageSummary } from "@/lib/ai/usage";
import { databaseUrl } from "../community/config";
import { poolFor, type Db } from "../community/db";
import { estimateCost, type TokenUsage } from "./pricing";

export const USAGE_PROVIDERS = ["anthropic", "openai"] as const;
export type UsageProvider = (typeof USAGE_PROVIDERS)[number];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS ai_usage (
  id bigserial PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
  provider text NOT NULL, model text NOT NULL, task text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0, output_tokens integer NOT NULL DEFAULT 0,
  image_input_tokens integer NOT NULL DEFAULT 0, cache_read_tokens integer NOT NULL DEFAULT 0,
  cache_write_tokens integer NOT NULL DEFAULT 0, images integer NOT NULL DEFAULT 0, cost_usd numeric(12, 6));
CREATE INDEX IF NOT EXISTS ai_usage_provider_time_idx ON ai_usage (provider, created_at);
CREATE TABLE IF NOT EXISTS ai_budget (provider text PRIMARY KEY, credit_usd numeric(12, 4) NOT NULL, set_at timestamptz NOT NULL DEFAULT now());`;

const g = globalThis as unknown as { __arcanaUsageSchema?: Map<string, Promise<void>> };

/** Crée les tables si la migration 004 n'a pas été appliquée (hébergement sans accès console). */
export function ensureUsageSchema(db: Db, url: string): Promise<void> {
  g.__arcanaUsageSchema ??= new Map();
  let p = g.__arcanaUsageSchema.get(url);
  if (!p) {
    p = db.query(SCHEMA).then(() => undefined);
    p.catch(() => g.__arcanaUsageSchema?.delete(url));
    g.__arcanaUsageSchema.set(url, p);
  }
  return p;
}

function usageDb(): Db | null {
  const url = databaseUrl();
  if (!url) return null;
  return poolFor(url);
}

export interface UsageRecord extends TokenUsage {
  provider: string;
  model: string;
  task: string;
  images?: number;
}

const int = (n: number | undefined) => (Number.isFinite(n) && n! > 0 ? Math.round(n!) : 0);

/**
 * Enregistre un appel. N'échoue jamais : une base indisponible ne doit pas faire
 * perdre une génération déjà payée (l'erreur est journalisée côté serveur).
 */
export async function recordUsage(r: UsageRecord): Promise<void> {
  const db = usageDb();
  if (!db) return;
  try {
    await ensureUsageSchema(db, databaseUrl()!);
    const cost = estimateCost(r.model, r);
    await db.query(
      `INSERT INTO ai_usage (provider, model, task, input_tokens, output_tokens, image_input_tokens, cache_read_tokens, cache_write_tokens, images, cost_usd)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [r.provider, r.model, r.task, int(r.inputTokens), int(r.outputTokens), int(r.imageInputTokens), int(r.cacheReadTokens), int(r.cacheWriteTokens), int(r.images), cost],
    );
  } catch (e) {
    console.error(`[ia] suivi des coûts non enregistré : ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Fixe le crédit de départ d'un fournisseur ; le solde repart de cet instant. null = retirer. */
export async function setBudget(db: Db, provider: UsageProvider, creditUsd: number | null): Promise<void> {
  await ensureUsageSchema(db, databaseUrl() ?? "");
  if (creditUsd === null) await db.query("DELETE FROM ai_budget WHERE provider = $1", [provider]);
  else
    await db.query(
      `INSERT INTO ai_budget (provider, credit_usd, set_at) VALUES ($1, $2, now())
       ON CONFLICT (provider) DO UPDATE SET credit_usd = EXCLUDED.credit_usd, set_at = now()`,
      [provider, creditUsd],
    );
}

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

export async function usageSummary(db: Db): Promise<AiUsageSummary> {
  await ensureUsageSchema(db, databaseUrl() ?? "");
  const budgets = await db.query<{ provider: string; credit_usd: string; set_at: Date }>("SELECT provider, credit_usd, set_at FROM ai_budget");
  const providers = await Promise.all(
    USAGE_PROVIDERS.map(async (provider) => {
      const b = budgets.rows.find((r) => r.provider === provider);
      const total = await db.query<{ calls: string; cost: string | null; unpriced: string }>(
        "SELECT count(*) AS calls, sum(cost_usd) AS cost, count(*) FILTER (WHERE cost_usd IS NULL) AS unpriced FROM ai_usage WHERE provider = $1",
        [provider],
      );
      let spentSince = 0;
      let unpricedSince = 0;
      if (b) {
        const s = await db.query<{ cost: string | null; unpriced: string }>(
          "SELECT sum(cost_usd) AS cost, count(*) FILTER (WHERE cost_usd IS NULL) AS unpriced FROM ai_usage WHERE provider = $1 AND created_at >= $2",
          [provider, b.set_at],
        );
        spentSince = num(s.rows[0]?.cost);
        unpricedSince = num(s.rows[0]?.unpriced);
      }
      const credit = b ? num(b.credit_usd) : null;
      return {
        provider,
        creditUsd: credit,
        creditSetAt: b ? b.set_at.toISOString() : null,
        spentSinceCreditUsd: spentSince,
        remainingUsd: credit === null ? null : credit - spentSince,
        unpricedSinceCredit: unpricedSince,
        totalCalls: num(total.rows[0]?.calls),
        totalCostUsd: num(total.rows[0]?.cost),
        totalUnpriced: num(total.rows[0]?.unpriced),
      };
    }),
  );
  const byTask = await db.query<{ provider: string; task: string; calls: string; cost: string | null; avg: string | null }>(
    `SELECT provider, task, count(*) AS calls, sum(cost_usd) AS cost, avg(cost_usd) AS avg
     FROM ai_usage WHERE created_at > now() - interval '30 days' GROUP BY provider, task ORDER BY sum(cost_usd) DESC NULLS LAST`,
  );
  const recent = await db.query<{ created_at: Date; provider: string; model: string; task: string; input_tokens: number; output_tokens: number; image_input_tokens: number; images: number; cost_usd: string | null }>(
    "SELECT created_at, provider, model, task, input_tokens, output_tokens, image_input_tokens, images, cost_usd FROM ai_usage ORDER BY id DESC LIMIT 25",
  );
  return {
    configured: true,
    providers,
    byTask: byTask.rows.map((r) => ({ provider: r.provider, task: r.task, calls: num(r.calls), costUsd: num(r.cost), avgCostUsd: r.avg === null ? null : num(r.avg) })),
    recent: recent.rows.map((r) => ({
      at: r.created_at.toISOString(),
      provider: r.provider,
      model: r.model,
      task: r.task,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      imageInputTokens: r.image_input_tokens,
      images: r.images,
      costUsd: r.cost_usd === null ? null : num(r.cost_usd),
    })),
  };
}
