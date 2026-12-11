import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Image Docker autonome (voir Dockerfile, qui définit ARCANA_STANDALONE=1)
  ...(process.env.ARCANA_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(process.env.NODE_ENV !== "production") }];
  },
  // Konva tente de charger le module « canvas » côté serveur : on l'exclut.
  turbopack: {
    resolveAlias: { canvas: "./src/lib/empty-module.ts" },
  },
  webpack: (config) => {
    config.externals = [...(config.externals ?? []), { canvas: "canvas" }];
    return config;
  },
};

export default nextConfig;
