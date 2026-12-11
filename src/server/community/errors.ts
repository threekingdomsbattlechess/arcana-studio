/** Erreur métier traduite en réponse HTTP (message en français, code stable). */
export class CommunityError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    /** Informations complémentaires renvoyées au client (sans donnée sensible) */
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const notConfigured = () =>
  new CommunityError(503, "not_configured", "La communauté n'est pas configurée sur ce serveur (DATABASE_URL manquant). L'éditeur reste utilisable.");
export const unauthorized = () => new CommunityError(401, "unauthorized", "Connectez-vous pour effectuer cette action.");
export const forbidden = (msg = "Action non autorisée.") => new CommunityError(403, "forbidden", msg);
export const notFound = (msg = "Élément introuvable.") => new CommunityError(404, "not_found", msg);
export const conflict = (code: string, msg: string) => new CommunityError(409, code, msg);
export const invalid = (msg: string) => new CommunityError(400, "invalid_request", msg);
