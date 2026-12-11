import { defineConfig } from "vitest/config";
import path from "node:path";

const here = import.meta.dirname;

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(here, "src"),
      // « server-only » refuse d'être importé hors du serveur Next ; neutralisé pour les tests unitaires.
      "server-only": path.resolve(here, "src/server/test-server-only.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Démarre un PostgreSQL temporaire pour les tests de la communauté (voir test/pg-global-setup.ts)
    globalSetup: ["./test/pg-global-setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
