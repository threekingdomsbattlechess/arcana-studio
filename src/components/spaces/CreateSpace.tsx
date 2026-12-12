"use client";
import { useEffect, useRef } from "react";
import { getState } from "@/store/editor";
import { useSpace } from "@/store/space";
import { saveNow, startNewProject } from "@/store/persistence";
import { wizardImageFromDataUrl } from "@/store/wizard";
import { FORGE_MESSAGE, forgeCardSchema, forgeCardToProject, loadForgeFonts } from "@/lib/forge/toProject";
import { formatZodError } from "@/lib/document/schema";

/** Page de création rapide (statique, même origine) : isolée dans une iframe pour garder son style et son moteur. */
export const FORGE_URL = "/forge/index.html";

/**
 * Espace « Créer ». L'iframe reste montée une fois ouverte (la carte en cours est conservée quand on change d'espace).
 * Elle envoie « Ouvrir dans l'Atelier » : la carte devient un projet à calques.
 */
export function CreateSpace({ active }: { active: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const pending = useSpace((s) => s.pendingQuickCard);

  // Carte rapide demandée depuis le tableau de bord
  useEffect(() => {
    if (!pending || !ready.current) return;
    ref.current?.contentWindow?.postMessage({ type: "arcana-forge:open", id: pending }, window.location.origin);
    useSpace.getState().clearPending();
  }, [pending]);

  useEffect(() => {
    let busy = false;
    const onMessage = async (e: MessageEvent) => {
      if (e.origin !== window.location.origin || !ref.current || e.source !== ref.current.contentWindow) return;
      const data = e.data as { type?: unknown; card?: unknown } | null;
      if (!data || typeof data !== "object") return;
      if (data.type === "arcana-forge:ready") {
        ready.current = true;
        const id = useSpace.getState().pendingQuickCard;
        if (id) {
          ref.current.contentWindow?.postMessage({ type: "arcana-forge:open", id }, window.location.origin);
          useSpace.getState().clearPending();
        }
        return;
      }
      if (data.type !== FORGE_MESSAGE || busy) return;
      const parsed = forgeCardSchema.safeParse(data.card);
      if (!parsed.success) {
        getState().toast(`Carte illisible pour l'Atelier — ${formatZodError(parsed.error)}`, "error");
        return;
      }
      busy = true;
      try {
        const st = getState();
        if (st.history && st.saveStatus !== "saved" && !(await saveNow({ manual: false }))) {
          getState().toast("Le projet ouvert n'a pas pu être enregistré : la carte n'a pas été ouverte dans l'Atelier.", "error");
          return;
        }
        await loadForgeFonts();
        const { project, assetData } = await forgeCardToProject(parsed.data, async (url, name) => wizardImageFromDataUrl(url, name));
        await startNewProject(project, assetData);
        useSpace.getState().go("atelier");
        getState().toast("Carte ouverte dans l'Atelier : chaque texte est un calque modifiable.", "success");
      } catch (err) {
        getState().toast(`Ouverture dans l'Atelier impossible : ${err instanceof Error ? err.message : String(err)}`, "error");
      } finally {
        busy = false;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Le titre de l'onglet suit l'espace
  useEffect(() => {
    if (!active) return;
    const before = document.title;
    document.title = "Créer une carte · Arcana Studio";
    return () => {
      document.title = before;
    };
  }, [active]);

  return (
    <iframe
      ref={ref}
      src={FORGE_URL}
      title="Créer une carte"
      data-testid="create-frame"
      className={active ? "block min-h-0 w-full flex-1 border-0 bg-[var(--bg)]" : "hidden"}
      allow="clipboard-write"
    />
  );
}
