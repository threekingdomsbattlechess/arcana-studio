/** Configuration de la communauté (variables d'environnement, côté serveur uniquement). */
import "server-only";

export function databaseUrl(): string | null {
  const u = process.env.DATABASE_URL?.trim();
  return u ? u : null;
}

/** manual (défaut) : un modérateur valide chaque cadre ayant atteint 20 votes. auto : validation automatique si aucun signalement ouvert. */
export function moderationMode(): "manual" | "auto" {
  return process.env.COMMUNITY_MODERATION?.trim() === "auto" ? "auto" : "manual";
}

/** Âge minimal d'un compte (heures) pour que ses votes soient acceptés (défaut 0). */
export function minVoterAccountAgeHours(): number {
  const n = Number(process.env.COMMUNITY_MIN_ACCOUNT_AGE_HOURS ?? "0");
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Tentatives d'inscription/connexion par minute et par adresse IP (défaut 10). */
export function authRateLimitPerMinute(): number {
  const n = Number(process.env.AUTH_RATE_LIMIT_PER_MINUTE ?? "10");
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
}

/** Actions communautaires (votes, propositions, signalements) par minute et par adresse IP (défaut 120). */
export function actionRateLimitPerMinute(): number {
  const n = Number(process.env.COMMUNITY_RATE_LIMIT_PER_MINUTE ?? "120");
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 120;
}

/** Cookie « Secure » : auto (selon le protocole de la requête), ou forcé par COOKIE_SECURE=true/false. */
export function cookieSecure(req: Request): boolean {
  const v = process.env.COOKIE_SECURE?.trim();
  if (v === "true") return true;
  if (v === "false") return false;
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return proto === "https";
}
