-- Suivi des coûts IA : chaque appel réel au fournisseur, avec les jetons facturés
-- rapportés par son API, et le crédit de départ saisi par l'administrateur.
-- (Idempotent : le serveur crée aussi ces tables au premier usage si la migration n'a pas été lancée.)
CREATE TABLE IF NOT EXISTS ai_usage (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  provider text NOT NULL,
  model text NOT NULL,
  task text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  image_input_tokens integer NOT NULL DEFAULT 0,
  cache_read_tokens integer NOT NULL DEFAULT 0,
  cache_write_tokens integer NOT NULL DEFAULT 0,
  images integer NOT NULL DEFAULT 0,
  cost_usd numeric(12, 6)
);
CREATE INDEX IF NOT EXISTS ai_usage_provider_time_idx ON ai_usage (provider, created_at);

CREATE TABLE IF NOT EXISTS ai_budget (
  provider text PRIMARY KEY,
  credit_usd numeric(12, 4) NOT NULL,
  set_at timestamptz NOT NULL DEFAULT now()
);
