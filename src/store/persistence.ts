"use client";
/** Sauvegarde manuelle/automatique, ouverture, versions et fichiers de projet. */
import { useEffect } from "react";
import { getState, selectProject, useEditor } from "./editor";
import { useSettings } from "./settings";
import * as db from "@/lib/storage/db";
import { parseProjectFile, serializeProjectFile } from "@/lib/document/serialize";
import type { Project } from "@/lib/document/types";
import { downloadBlob, safeFilename } from "@/lib/export/raster";
import { newId } from "@/lib/document/ids";

export async function saveNow(opts: { manual: boolean }): Promise<boolean> {
  const st = getState();
  const project = selectProject(st);
  if (!project) return false;
  st.setSaveStatus("saving");
  try {
    // Les images sont déjà enregistrées à l'import ; on s'assure qu'elles existent toutes
    const assets = st.assets;
    await Promise.all(Object.keys(project.assets).map((id) => (assets[id] ? db.saveAsset(id, assets[id]) : undefined)));
    await db.saveProject(project);
    if (opts.manual) await db.addVersion(project, "Enregistrement manuel");
    db.rememberLastProject(project.id);
    getState().markSaved(project);
    if (opts.manual) st.toast("Projet enregistré", "success");
    return true;
  } catch (e) {
    getState().setSaveStatus("error");
    st.toast(`Échec de l'enregistrement : ${e instanceof Error ? e.message : String(e)}`, "error");
    return false;
  }
}

/** Retour à l'écran d'accueil : enregistre d'abord le projet ; en cas d'échec, on reste dans l'éditeur. */
export async function backToMenu(): Promise<boolean> {
  const st = getState();
  if (!selectProject(st)) return true;
  if (st.saveStatus !== "saved" && !(await saveNow({ manual: false }))) {
    getState().toast("Retour au menu annulé : le projet n'a pas pu être enregistré.", "error");
    return false;
  }
  getState().closeProject();
  getState().toast("Projet enregistré. Retrouvez-le avec « Reprendre » ou « Ouvrir ».", "success");
  return true;
}

export async function openStoredProject(id: string): Promise<boolean> {
  try {
    const project = await db.loadProject(id);
    if (!project) {
      getState().toast("Projet introuvable", "error");
      return false;
    }
    const assets = await db.loadAssets(Object.keys(project.assets));
    getState().openProject(project, assets, { saved: true });
    db.rememberLastProject(project.id);
    const missing = Object.keys(project.assets).filter((a) => !assets[a]);
    if (missing.length) getState().toast(`${missing.length} image(s) introuvable(s) dans le stockage local`, "error");
    return true;
  } catch (e) {
    getState().toast(`Ouverture impossible : ${e instanceof Error ? e.message : String(e)}`, "error");
    return false;
  }
}

export async function startNewProject(project: Project, assets: Record<string, string> = {}) {
  getState().openProject(project, assets, { saved: false });
  db.rememberLastProject(project.id);
  await saveNow({ manual: false });
}

/** « Enregistrer sous » : copie du projet sous un nouveau nom et un nouvel identifiant. */
export async function saveAs(title: string) {
  const st = getState();
  const project = selectProject(st);
  if (!project) return;
  const now = new Date().toISOString();
  const copy: Project = { ...structuredClone(project), id: newId("p"), title: title.trim() || `${project.title} (copie)`, createdAt: now, updatedAt: now };
  st.openProject(copy, st.assets, { saved: false });
  await saveNow({ manual: true });
}

export async function restoreVersion(v: db.ProjectVersion) {
  const st = getState();
  const assets = await db.loadAssets(Object.keys(v.project.assets));
  st.openProject({ ...v.project, updatedAt: new Date().toISOString() }, { ...st.assets, ...assets }, { saved: false });
  await saveNow({ manual: false });
  st.toast(`Version du ${new Date(v.savedAt).toLocaleString("fr-FR")} restaurée`, "success");
}

export function downloadProjectFile() {
  const st = getState();
  const project = selectProject(st);
  if (!project) return;
  const text = serializeProjectFile(project, st.assets);
  downloadBlob(new Blob([text], { type: "application/json" }), `${safeFilename(project.title)}.arcana.json`);
}

export async function importProjectFile(file: File) {
  try {
    const text = await file.text();
    const { project, assetData } = parseProjectFile(text);
    // Un projet importé portant le même id qu'un projet local reçoit un nouvel id
    const existing = await db.loadProject(project.id).catch(() => null);
    const p = existing ? { ...project, id: newId("p") } : project;
    await Promise.all(Object.entries(assetData).map(([id, d]) => db.saveAsset(id, d)));
    getState().openProject(p, assetData, { saved: false });
    await saveNow({ manual: false });
    getState().toast(`Projet « ${p.title} » importé`, "success");
  } catch (e) {
    getState().toast(e instanceof Error ? e.message : String(e), "error");
  }
}

/** Sauvegarde automatique : 1,5 s après la dernière modification. */
export function useAutosave() {
  const project = useEditor(selectProject);
  const lastSaved = useEditor((s) => s.lastSavedProject);
  const autosave = useSettings((s) => s.autosave);
  useEffect(() => {
    if (!project || !autosave || project === lastSaved) return;
    const t = setTimeout(() => void saveNow({ manual: false }), 1500);
    return () => clearTimeout(t);
  }, [project, lastSaved, autosave]);

  // Avertit avant fermeture si des modifications ne sont pas enregistrées
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      const s = getState();
      if (s.history && s.saveStatus !== "saved") {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);
}
