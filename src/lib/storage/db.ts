/**
 * Sauvegarde locale dans IndexedDB (navigateur).
 * - projects : projet courant de chaque id (sauvegarde automatique + manuelle)
 * - versions : instantanés créés à chaque sauvegarde manuelle (restauration)
 * - assets   : données des images (data URL), partagées entre projets
 */
import { createStore, del, entries, get, set, type UseStore } from "idb-keyval";
import { migrateProject } from "../document/serialize";
import type { Id, Project } from "../document/types";

export const MAX_VERSIONS_PER_PROJECT = 30;

let stores: { projects: UseStore; versions: UseStore; assets: UseStore } | null = null;
function db() {
  if (!stores) {
    stores = {
      projects: createStore("arcana-projects", "projects"),
      versions: createStore("arcana-versions", "versions"),
      assets: createStore("arcana-assets", "assets"),
    };
  }
  return stores;
}

export interface ProjectSummary {
  id: Id;
  title: string;
  updatedAt: string;
  createdAt: string;
  cardCount: number;
  layerCount: number;
}

export interface ProjectVersion {
  id: string;
  projectId: Id;
  savedAt: string;
  label: string;
  project: Project;
}

function summarize(p: Project): ProjectSummary {
  let layerCount = 0;
  const count = (ls: Project["cards"][number]["faces"][number]["layers"]): void => {
    for (const l of ls) {
      layerCount++;
      if (l.type === "group") count(l.children);
    }
  };
  p.cards.forEach((c) => c.faces.forEach((f) => count(f.layers)));
  return { id: p.id, title: p.title, updatedAt: p.updatedAt, createdAt: p.createdAt, cardCount: p.cards.length, layerCount };
}

export async function saveProject(project: Project): Promise<void> {
  await set(project.id, project, db().projects);
}

export async function loadProject(id: Id): Promise<Project | null> {
  const raw = await get<unknown>(id, db().projects);
  return raw ? migrateProject(raw) : null;
}

export async function deleteProject(id: Id): Promise<void> {
  await del(id, db().projects);
  const all = await entries<string, ProjectVersion>(db().versions);
  await Promise.all(all.filter(([, v]) => v.projectId === id).map(([k]) => del(k, db().versions)));
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const all = await entries<string, unknown>(db().projects);
  const out: ProjectSummary[] = [];
  for (const [, raw] of all) {
    try {
      out.push(summarize(migrateProject(raw)));
    } catch {
      // projet illisible : ignoré dans la liste
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function addVersion(project: Project, label: string): Promise<ProjectVersion> {
  const savedAt = new Date().toISOString();
  const v: ProjectVersion = { id: `${project.id}:${savedAt}`, projectId: project.id, savedAt, label, project };
  await set(v.id, v, db().versions);
  const versions = await listVersions(project.id);
  await Promise.all(versions.slice(MAX_VERSIONS_PER_PROJECT).map((old) => del(old.id, db().versions)));
  return v;
}

export async function listVersions(projectId: Id): Promise<ProjectVersion[]> {
  const all = await entries<string, ProjectVersion>(db().versions);
  return all
    .map(([, v]) => v)
    .filter((v) => v.projectId === projectId)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function saveAsset(id: Id, dataUrl: string): Promise<void> {
  await set(id, dataUrl, db().assets);
}

export async function loadAssets(ids: Id[]): Promise<Record<Id, string>> {
  const out: Record<Id, string> = {};
  await Promise.all(
    ids.map(async (id) => {
      const d = await get<string>(id, db().assets);
      if (d) out[id] = d;
    }),
  );
  return out;
}

const LAST_KEY = "arcana:lastProjectId";
export function rememberLastProject(id: Id | null) {
  try {
    if (id) localStorage.setItem(LAST_KEY, id);
    else localStorage.removeItem(LAST_KEY);
  } catch {
    /* stockage indisponible */
  }
}
export function lastProjectId(): Id | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}
