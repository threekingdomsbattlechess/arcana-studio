/**
 * Format de fichier natif « .arcana.json » : versionné, avec migrations.
 * Les images sont embarquées en data URL pour que le fichier soit autonome.
 */
import { formatZodError, projectSchema } from "./schema";
import { FORMAT_VERSION, type Id, type Project } from "./types";

export const FILE_KIND = "arcana-studio-project";
export const MAX_PROJECT_FILE_BYTES = 200 * 1024 * 1024;

export interface ProjectFile {
  kind: typeof FILE_KIND;
  formatVersion: number;
  savedAt: string;
  project: Project;
  /** assetId → data URL */
  assetData: Record<Id, string>;
}

/** Migrations : formatVersion N → N+1. Ajouter une entrée à chaque évolution du format. */
type Migration = (raw: Record<string, unknown>) => Record<string, unknown>;
export const MIGRATIONS: Record<number, Migration> = {
  // v1 → v2 : rôle des calques, groupes isolés, type de projet (carte ou cadre)
  1: (p) => {
    const upLayer = (l: Record<string, unknown>): Record<string, unknown> => {
      const out: Record<string, unknown> = { role: "", ...l };
      if (l.type === "group") {
        out.isolate = l.isolate ?? false;
        out.children = ((l.children as Record<string, unknown>[]) ?? []).map(upLayer);
      }
      return out;
    };
    const cards = ((p.cards as Record<string, unknown>[]) ?? []).map((c) => ({
      ...c,
      faces: ((c.faces as Record<string, unknown>[]) ?? []).map((f) => ({
        ...f,
        layers: ((f.layers as Record<string, unknown>[]) ?? []).map(upLayer),
      })),
    }));
    return { ...p, kind: "card", cards, formatVersion: 2 };
  },
  // v2 → v3 : historique des versions des images (retouches IA)
  2: (p) => {
    const upLayer = (l: Record<string, unknown>): Record<string, unknown> => {
      if (l.type === "image") return { versions: [], ...l };
      if (l.type === "group") return { ...l, children: ((l.children as Record<string, unknown>[]) ?? []).map(upLayer) };
      return l;
    };
    const cards = ((p.cards as Record<string, unknown>[]) ?? []).map((c) => ({
      ...c,
      faces: ((c.faces as Record<string, unknown>[]) ?? []).map((f) => ({
        ...f,
        layers: ((f.layers as Record<string, unknown>[]) ?? []).map(upLayer),
      })),
    }));
    return { ...p, cards, formatVersion: 3 };
  },
  // v3 → v4 : informations de collection (plusieurs cartes par projet)
  3: (p) => ({ collection: { name: "", code: "", description: "" }, ...p, formatVersion: 4 }),
};

/** Migre un calque isolé (ex. cadre de bibliothèque) vers le format courant. */
export function migrateLayers(layers: unknown[], fromVersion: number): unknown[] {
  if (fromVersion >= FORMAT_VERSION) return layers;
  const fake = { formatVersion: fromVersion, cards: [{ faces: [{ layers }] }] } as Record<string, unknown>;
  let p = fake;
  let v = fromVersion;
  while (v < FORMAT_VERSION) {
    p = MIGRATIONS[v]!(p);
    v = p.formatVersion as number;
  }
  return ((p.cards as { faces: { layers: unknown[] }[] }[])[0]!.faces[0]!.layers);
}

export function migrateProject(raw: unknown): Project {
  if (typeof raw !== "object" || raw === null) throw new Error("Projet illisible : objet attendu");
  let p = raw as Record<string, unknown>;
  let version = typeof p.formatVersion === "number" ? p.formatVersion : NaN;
  if (!Number.isInteger(version) || version < 1) throw new Error("Version de format inconnue");
  if (version > FORMAT_VERSION) {
    throw new Error(`Ce projet a été créé avec une version plus récente (format ${version}). Mettez l'application à jour.`);
  }
  while (version < FORMAT_VERSION) {
    const m = MIGRATIONS[version];
    if (!m) throw new Error(`Aucune migration disponible depuis le format ${version}`);
    p = m(p);
    version = p.formatVersion as number;
  }
  const res = projectSchema.safeParse(p);
  if (!res.success) throw new Error(`Projet invalide : ${formatZodError(res.error)}`);
  return res.data as Project;
}

export function serializeProjectFile(project: Project, assetData: Record<Id, string>): string {
  const used: Record<Id, string> = {};
  for (const id of Object.keys(project.assets)) {
    const d = assetData[id];
    if (d) used[id] = d;
  }
  const file: ProjectFile = {
    kind: FILE_KIND,
    formatVersion: FORMAT_VERSION,
    savedAt: new Date().toISOString(),
    project,
    assetData: used,
  };
  return JSON.stringify(file);
}

export function parseProjectFile(text: string): { project: Project; assetData: Record<Id, string> } {
  if (text.length > MAX_PROJECT_FILE_BYTES) throw new Error("Fichier de projet trop volumineux");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Le fichier n'est pas un projet Arcana Studio valide (JSON illisible)");
  }
  if (typeof raw !== "object" || raw === null || (raw as { kind?: unknown }).kind !== FILE_KIND) {
    throw new Error("Le fichier n'est pas un projet Arcana Studio");
  }
  const file = raw as Partial<ProjectFile>;
  const project = migrateProject(file.project);
  const assetData: Record<Id, string> = {};
  const data = file.assetData ?? {};
  for (const [id, url] of Object.entries(data)) {
    if (typeof url === "string" && /^data:image\/(png|jpeg|webp|svg\+xml|gif);base64,/.test(url)) assetData[id] = url;
  }
  return { project, assetData };
}
