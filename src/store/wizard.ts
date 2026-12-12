"use client";
/** Créateur de carte pas à pas : ouverture, cadre présélectionné et création de la carte finale. */
import { create } from "zustand";
import { createProject } from "@/lib/document/factory";
import { newId } from "@/lib/document/ids";
import type { AssetMeta } from "@/lib/document/types";
import { loadImage, readAsDataUrl, validateImageFile, guessType } from "@/lib/assets/import";
import { saveAsset } from "@/lib/storage/db";
import { buildWizardCard, type WizardFrame, type WizardImage, type WizardState } from "@/lib/wizard/build";
import { getState, selectProject } from "./editor";
import { startNewProject } from "./persistence";

interface WizardStore {
  open: boolean;
  /** Cadre choisi avant l'ouverture (bibliothèque, communauté) */
  initialFrame: WizardFrame | null;
  set: (p: Partial<Omit<WizardStore, "set">>) => void;
}

export const useWizard = create<WizardStore>()((set) => ({
  open: false,
  initialFrame: null,
  set: (p) => set(p),
}));

export function openWizard(initialFrame: WizardFrame | null = null) {
  useWizard.getState().set({ open: true, initialFrame });
}

export function closeWizard() {
  useWizard.getState().set({ open: false, initialFrame: null });
}

/** Image choisie dans l'assistant (fichier, IA, bibliothèque) : data URL + dimensions réelles. */
export async function wizardImageFromDataUrl(dataUrl: string, name: string, bytes?: number): Promise<WizardImage> {
  const img = await loadImage(dataUrl);
  const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? "image/png";
  const id = newId("a");
  const meta: AssetMeta = {
    id,
    name: name.slice(0, 300) || "Image",
    mime,
    width: img.naturalWidth || img.width || 512,
    height: img.naturalHeight || img.height || 512,
    bytes: bytes ?? Math.round((dataUrl.length * 3) / 4),
  };
  return { assetId: id, dataUrl, meta };
}

export async function wizardImageFromFile(file: File): Promise<WizardImage> {
  const err = validateImageFile(file);
  if (err) throw new Error(err);
  let dataUrl = await readAsDataUrl(file);
  const type = file.type || guessType(file.name);
  if (type === "image/svg+xml" && !dataUrl.startsWith("data:image/svg+xml")) dataUrl = dataUrl.replace(/^data:[^;]*;/, "data:image/svg+xml;");
  return wizardImageFromDataUrl(dataUrl, file.name, file.size);
}

/** Peut-on ajouter la carte à la collection ouverte ? */
export function canAddToCurrent(): boolean {
  const p = selectProject(getState());
  return !!p && p.kind === "card";
}

/**
 * Termine l'assistant : la carte devient une carte normale, ouverte dans l'éditeur.
 * - new : nouveau projet (les informations d'extension deviennent celles de la collection) ;
 * - add : carte ajoutée à la collection ouverte.
 */
export async function finishWizard(state: WizardState, mode: "new" | "add"): Promise<boolean> {
  const { card, assets, assetData } = buildWizardCard(state);
  for (const [id, d] of Object.entries(assetData)) await saveAsset(id, d);
  if (mode === "add" && canAddToCurrent()) {
    const st = getState();
    const p = selectProject(st)!;
    const ops = [
      ...Object.values(assets).filter((a) => !p.assets[a.id]).map((asset) => ({ type: "add_asset" as const, asset })),
      { type: "add_card" as const, card, index: p.cards.findIndex((c) => c.id === st.activeCardId) + 1 },
    ];
    for (const [id, d] of Object.entries(assetData)) st.addAssetData(id, d);
    if (!st.dispatch(ops, `Créateur pas à pas : « ${card.name} »`)) return false;
    getState().setActiveCard(card.id);
  } else {
    const project = createProject(card.name.slice(0, 120), card);
    project.assets = assets;
    const c = state.collector;
    if (c.enabled) project.collection = { name: c.setName.trim().slice(0, 120), code: c.setCode.trim().toUpperCase().slice(0, 12), description: "" };
    await startNewProject(project, assetData);
  }
  closeWizard();
  getState().toast(`Carte « ${card.name} » créée : chaque élément reste modifiable dans l'éditeur.`, "success");
  return true;
}
