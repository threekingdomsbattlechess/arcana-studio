/** Limites de la sauvegarde en ligne (variables d'environnement, côté serveur uniquement). */
import "server-only";

function positive(name: string, def: number): number {
  const n = Number(process.env[name] ?? "");
  return Number.isFinite(n) && n > 0 ? n : def;
}

/** Taille maximale d'un projet (images comprises), en Mo (défaut 20). */
export const maxProjectBytes = () => Math.floor(positive("CLOUD_MAX_PROJECT_MB", 20) * 1024 * 1024);
/** Espace total par compte, en Mo (défaut 200). */
export const maxUserBytes = () => Math.floor(positive("CLOUD_QUOTA_MB", 200) * 1024 * 1024);
/** Nombre maximal de projets en ligne par compte (défaut 100). */
export const maxProjects = () => Math.floor(positive("CLOUD_MAX_PROJECTS", 100));
/** Révisions conservées par projet (défaut 20). */
export const keptRevisions = () => Math.floor(positive("CLOUD_REVISIONS", 20));
