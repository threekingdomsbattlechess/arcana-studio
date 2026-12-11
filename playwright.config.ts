import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3210);
/** Second serveur, configuré pour parler au faux fournisseur IA local (tests uniquement). */
const AI_PORT = PORT + 1;
const MOCK_PORT = Number(process.env.MOCK_AI_PORT ?? 3399);
/** Troisième serveur, relié à un PostgreSQL TEMPORAIRE (tests de la communauté uniquement). */
const COMMUNITY_PORT = PORT + 2;
const PG_PORT = Number(process.env.E2E_PG_PORT ?? 55434);
const E2E_DATABASE_URL = `postgres://postgres@127.0.0.1:${PG_PORT}/postgres`;

// Aucune clé réelle ne doit fuiter dans les tests : on part d'un environnement IA vide.
const noAiEnv: Record<string, string> = {
  ANTHROPIC_API_KEY: "",
  ANTHROPIC_AUTH_TOKEN: "",
  OPENAI_API_KEY: "",
  OPENAI_CHAT_MODEL: "",
  AI_CHAT_PROVIDER: "",
  AI_IMAGE_PROVIDER: "",
  AI_ACCESS_CODE: "",
  DATABASE_URL: "",
};
const mockAiEnv: Record<string, string> = {
  ...noAiEnv,
  ANTHROPIC_API_KEY: "test-key",
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${MOCK_PORT}`,
  OPENAI_API_KEY: "test-key",
  OPENAI_BASE_URL: `http://127.0.0.1:${MOCK_PORT}/v1`,
  AI_RATE_LIMIT_PER_MINUTE: "1000",
};

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    // Utilise Chrome installé si disponible (sinon : npx playwright install chromium)
    channel: process.env.E2E_CHANNEL === "bundled" ? undefined : (process.env.E2E_CHANNEL ?? "chrome"),
  },
  projects: [
    { name: "editeur", testIgnore: /(ai|community|cloud|usage)\.spec\.ts/, use: { baseURL: `http://localhost:${PORT}` } },
    { name: "ia", testMatch: /ai\.spec\.ts/, use: { baseURL: `http://localhost:${AI_PORT}` } },
    { name: "communaute", testMatch: /(community|cloud|usage)\.spec\.ts/, use: { baseURL: `http://localhost:${COMMUNITY_PORT}` } },
  ],
  // Les serveurs démarrent dans l'ordre : le build est fait une fois par le premier.
  webServer: [
    {
      command: `npm run build && npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
      env: noAiEnv,
    },
    {
      command: `node e2e/mock-ai/server.mjs`,
      url: `http://127.0.0.1:${MOCK_PORT}/__log`,
      reuseExistingServer: !process.env.CI,
      env: { MOCK_AI_PORT: String(MOCK_PORT) },
    },
    {
      command: `npx next start -p ${AI_PORT}`,
      url: `http://localhost:${AI_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: mockAiEnv,
    },
    {
      // PostgreSQL jetable (binaires locaux ; en root : PG_RUN_AS=<utilisateur>)
      command: `node scripts/pg-temp.mjs`,
      port: PG_PORT,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { PG_TEMP_PORT: String(PG_PORT), ...(process.env.PG_RUN_AS ? { PG_RUN_AS: process.env.PG_RUN_AS } : {}) },
    },
    {
      command: `npx next start -p ${COMMUNITY_PORT}`,
      url: `http://localhost:${COMMUNITY_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { ...noAiEnv, DATABASE_URL: E2E_DATABASE_URL, AUTH_RATE_LIMIT_PER_MINUTE: "10000", COMMUNITY_RATE_LIMIT_PER_MINUTE: "100000", COMMUNITY_MODERATION: "manual" },
    },
  ],
});
