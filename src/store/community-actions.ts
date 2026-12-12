"use client";
/** Liens entre la communauté et l'éditeur : utiliser un cadre publié, proposer un cadre. */
import { api } from "@/lib/community/client";
import type { FrameSummary } from "@/lib/community/types";
import { createCard, createProject } from "@/lib/document/factory";
import type { FramePayload, LibraryItem } from "@/lib/library/types";
import { getState, selectProject } from "./editor";
import { startNewProject } from "./persistence";
import { applyFramePayload, currentFramePayload, framePreview, openFramePayloadInEditor } from "./library-actions";
import { openSubmit, requireLogin, useCommunity } from "./community";
import { openWizard } from "./wizard";

/**
 * « Utiliser ce cadre » : récupère une copie des données éditables (l'original publié n'est jamais modifié).
 * - card : ajoute le cadre à la carte ouverte (ou à une nouvelle carte) ;
 * - variant : ouvre une copie dans l'éditeur de cadres, liée au cadre d'origine (création dérivée).
 */
export async function adoptCommunityFrame(frame: FrameSummary, mode: "card" | "variant"): Promise<boolean> {
  if (!requireLogin(() => void adoptCommunityFrame(frame, mode))) return false;
  const st = getState();
  try {
    const { payload, name } = await api<{ payload: FramePayload; name: string }>(`/api/frames/${frame.id}/use`, { body: {} });
    useCommunity.getState().set({ open: null });
    if (mode === "variant") {
      await openFramePayloadInEditor(payload, `${name} (variante)`, { communityOriginId: frame.id, communityOriginName: name });
      getState().toast(`Variante de « ${name} » ouverte dans l'éditeur de cadres. Modifiez-la puis proposez-la : elle aura ses propres votes.`, "success");
      return true;
    }
    const project = selectProject(st);
    if (!project || project.kind !== "card") {
      await startNewProject(createProject(`Carte avec ${name}`, createCard()));
    }
    return applyFramePayload(payload, name);
  } catch (e) {
    getState().toast(e instanceof Error ? e.message : String(e), "error");
    return false;
  }
}

/** « Créer pas à pas » : ouvre le créateur de carte avec une copie du cadre publié. */
export async function wizardWithCommunityFrame(frame: FrameSummary): Promise<boolean> {
  if (!requireLogin(() => void wizardWithCommunityFrame(frame))) return false;
  try {
    const { payload, name } = await api<{ payload: FramePayload; name: string }>(`/api/frames/${frame.id}/use`, { body: {} });
    useCommunity.getState().set({ open: null });
    openWizard({ kind: "frame", origin: "community", name, payload, communityId: frame.id });
    return true;
  } catch (e) {
    getState().toast(e instanceof Error ? e.message : String(e), "error");
    return false;
  }
}

export function proposeCurrentFrame() {
  const payload = currentFramePayload();
  const project = selectProject(getState());
  if (!payload) return getState().toast("Le cadre est vide : rien à proposer.", "error");
  openSubmit({ payload, defaultTitle: project?.title ?? "Mon cadre" });
}

export function proposeLibraryItem(item: LibraryItem) {
  if (item.payload.kind !== "frame") return;
  openSubmit({ payload: item.payload.data, defaultTitle: item.name });
}

export async function submitFrame(payload: FramePayload, form: { title: string; description: string; style: string; tags: string[] }): Promise<FrameSummary> {
  const preview = await framePreview(payload, 360);
  const { frame } = await api<{ frame: FrameSummary }>("/api/frames", { body: { ...form, payload, preview } });
  return frame;
}
