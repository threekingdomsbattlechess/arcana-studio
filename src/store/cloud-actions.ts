"use client";
/** Sauvegarde en ligne côté navigateur : lien projet local ↔ copie en ligne, conflits, ouverture d'une révision. */
import { api, CommunityRequestError } from "@/lib/community/client";
import type { CloudListResponse, CloudProjectSummary, CloudRevision } from "@/lib/cloud/types";
import { parseProjectFile, serializeProjectFile } from "@/lib/document/serialize";
import * as db from "@/lib/storage/db";
import { getState, selectProject } from "./editor";
import { saveNow } from "./persistence";
import { useCommunity } from "./community";

const KEY = "arcana-cloud-links";
export interface CloudLink {
  cloudId: string;
  revision: number;
  userId: string;
}

function links(): Record<string, CloudLink> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, CloudLink>;
  } catch {
    return {};
  }
}
/** Révision en ligne connue de ce navigateur pour un projet (et pour le compte connecté). */
export function cloudLink(projectId: string): CloudLink | null {
  const l = links()[projectId];
  const me = useCommunity.getState().me;
  return l && me && l.userId === me.id ? l : null;
}
function setLink(projectId: string, link: CloudLink | null) {
  const all = links();
  if (link) all[projectId] = link;
  else delete all[projectId];
  localStorage.setItem(KEY, JSON.stringify(all));
}

export const listCloud = () => api<CloudListResponse>("/api/cloud/projects");
export const listCloudRevisions = (id: string) => api<{ revisions: CloudRevision[] }>(`/api/cloud/projects/${encodeURIComponent(id)}/revisions`).then((r) => r.revisions);

export type SaveOnlineResult = { ok: true; project: CloudProjectSummary } | { ok: false; conflict: CloudProjectSummary } | { ok: false; error: string };

/** Enregistre le projet ouvert en ligne. Sans `force`, refuse d'écraser une version modifiée ailleurs. */
export async function saveOnline(force = false): Promise<SaveOnlineResult> {
  const st = getState();
  const project = selectProject(st);
  const me = useCommunity.getState().me;
  if (!project || !me) return { ok: false, error: "Ouvrez un projet et connectez-vous." };
  await saveNow({ manual: false });
  const link = cloudLink(project.id);
  try {
    const r = await api<{ project: CloudProjectSummary }>("/api/cloud/projects", { body: { file: serializeProjectFile(project, st.assets), baseRevision: link?.revision ?? null, force } });
    setLink(project.id, { cloudId: r.project.id, revision: r.project.revision, userId: me.id });
    st.toast(`Projet enregistré en ligne (révision ${r.project.revision})`, "success");
    return { ok: true, project: r.project };
  } catch (e) {
    if (e instanceof CommunityRequestError && e.code === "revision_conflict" && e.details?.current) return { ok: false, conflict: e.details.current as CloudProjectSummary };
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Ouvre un projet en ligne (ou une révision). La copie locale du même projet, si elle existe,
 * est d'abord gardée dans les versions locales : rien n'est perdu.
 */
export async function openOnline(summary: CloudProjectSummary, revision?: number): Promise<boolean> {
  const st = getState();
  const me = useCommunity.getState().me;
  if (!me) return false;
  try {
    const q = revision ? `?revision=${revision}` : "";
    const r = await api<{ summary: CloudProjectSummary; revision: number; file: string }>(`/api/cloud/projects/${encodeURIComponent(summary.id)}${q}`);
    const { project, assetData } = parseProjectFile(r.file);
    const local = await db.loadProject(project.id).catch(() => null);
    if (local && JSON.stringify(local) !== JSON.stringify(project)) await db.addVersion(local, "Copie locale avant ouverture de la version en ligne");
    await Promise.all(Object.entries(assetData).map(([id, d]) => db.saveAsset(id, d)));
    st.openProject(project, assetData, { saved: false });
    await saveNow({ manual: false });
    // La prochaine sauvegarde en ligne part de la dernière révision (restaurer une ancienne révision crée une nouvelle révision)
    setLink(project.id, { cloudId: r.summary.id, revision: r.summary.revision, userId: me.id });
    st.toast(revision && revision !== r.summary.revision ? `Révision ${revision} ouverte : enregistrez en ligne pour en faire la version courante` : `« ${project.title} » ouvert depuis le serveur`, "success");
    return true;
  } catch (e) {
    st.toast(`Ouverture impossible : ${e instanceof Error ? e.message : String(e)}`, "error");
    return false;
  }
}

export async function deleteOnline(summary: CloudProjectSummary): Promise<void> {
  await api(`/api/cloud/projects/${encodeURIComponent(summary.id)}`, { method: "DELETE" });
  const all = links();
  for (const [pid, l] of Object.entries(all)) if (l.cloudId === summary.id) setLink(pid, null);
}
