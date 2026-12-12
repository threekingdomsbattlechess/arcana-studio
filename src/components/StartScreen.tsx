"use client";
import { useEffect, useRef, useState } from "react";
import { FilePlus2, LayoutTemplate, Upload, Sparkles, Users, History, Frame, Library, ScanSearch, Cloud, ListOrdered } from "lucide-react";
import { useAi } from "@/store/ai";
import { openCloud, openCommunity, useCommunity } from "@/store/community";
import { useEditor } from "@/store/editor";
import { lastProjectId, listProjects, type ProjectSummary } from "@/lib/storage/db";
import { createCard, createProject } from "@/lib/document/factory";
import { importProjectFile, openStoredProject, startNewProject } from "@/store/persistence";
import { importImageFiles } from "@/store/actions";
import { NewProjectDialog } from "./dialogs/NewProjectDialog";
import { cx } from "./ui/primitives";
import { openWizard } from "@/store/wizard";

function Choice({ icon: Icon, title, desc, onClick, disabled, testId }: { icon: typeof FilePlus2; title: string; desc: string; onClick?: () => void; disabled?: boolean; testId?: string }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} data-testid={testId} className={cx("flex flex-col items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4 text-left transition", disabled ? "cursor-not-allowed opacity-45" : "hover:border-[var(--accent)] hover:bg-[var(--panel-2)]")}>
      <Icon size={22} className="text-[var(--accent)]" />
      <span className="text-sm font-semibold">{title}</span>
      <span className="text-xs text-[var(--muted)]">{desc}</span>
    </button>
  );
}

/** Écran d'accueil (premier lancement ou aucun projet ouvert). */
export function StartScreen() {
  const communityConfigured = useCommunity((s) => s.status?.configured ?? false);
  const [recent, setRecent] = useState<ProjectSummary[]>([]);
  const [lastId, setLastId] = useState<string | null>(null);
  const [newDialog, setNewDialog] = useState<null | "blank" | "starter" | "frame">(null);
  const openDialog = useEditor((s) => s.openDialog);
  const importRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    listProjects().then(setRecent).catch(() => setRecent([]));
    setLastId(lastProjectId());
  }, []);
  const last = recent.find((r) => r.id === lastId);

  return (
    <main className="flex h-full flex-col items-center overflow-y-auto px-6 py-12">
      <h1 className="bg-gradient-to-r from-[#a58dff] to-[#ff7ac6] bg-clip-text text-3xl font-bold text-transparent">Arcana Studio</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Créez et personnalisez entièrement vos cartes à collectionner.</p>
      {last && (
        <button type="button" data-testid="resume-last" className="mt-6 flex items-center gap-2 rounded-lg border border-[var(--accent)] px-4 py-2 text-sm hover:bg-[var(--panel-2)]" onClick={() => void openStoredProject(last.id)}>
          <History size={16} /> Reprendre « {last.title} »
        </button>
      )}
      <div className="mt-8 grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Choice icon={ListOrdered} title="Créer une carte pas à pas" desc="5 étapes guidées avec aperçu : cadre, textes, illustration, symbole d'extension, infos de collection." onClick={() => openWizard()} testId="start-wizard" />
        <Choice icon={FilePlus2} title="Créer une carte vierge" desc="Format standard 63 × 88 mm ou dimensions personnalisées." onClick={() => setNewDialog("blank")} testId="start-blank" />
        <Choice icon={LayoutTemplate} title="Utiliser un modèle" desc="14 familles de cartes × 20 styles originaux, en calques éditables." onClick={() => openDialog("templates")} testId="start-templates" />
        <Choice icon={FilePlus2} title="Partir du cadre de base" desc="Un cadre simple en 9 calques éditables." onClick={() => setNewDialog("starter")} testId="start-template" />
        <Choice icon={Frame} title="Créer un cadre" desc="Éditeur de cadres : zones, ornements, ouvertures transparentes, enregistrement dans la bibliothèque." onClick={() => setNewDialog("frame")} testId="start-frame" />
        <Choice icon={Library} title="Ma bibliothèque" desc="Cadres, modèles, éléments, images et palettes enregistrés." onClick={() => openDialog("library")} testId="start-library" />
        <Choice icon={Upload} title="Importer" desc="Un fichier de projet .arcana.json, ou une image placée sur une nouvelle carte." onClick={() => importRef.current?.click()} testId="start-import" />
        <Choice icon={Sparkles} title="Créer avec l'IA" desc="Décrivez la carte : l'IA la construit en calques éditables (nécessite une API configurée côté serveur)." onClick={() => useAi.getState().openAiDialog("create")} testId="start-ai" />
        <Choice icon={Frame} title="Générer un cadre avec l'IA" desc="Plusieurs propositions de cadres vectoriels éditables, avec zones transparentes." onClick={() => useAi.getState().openAiDialog("frames")} testId="start-ai-frames" />
        <Choice icon={ScanSearch} title="Analyser une carte de référence" desc="L'IA relève la mise en page d'une image et la recrée en calques originaux." onClick={() => useAi.getState().openAiDialog("analyze")} testId="start-ai-analyze" />
        {communityConfigured && <Choice icon={Cloud} title="Ouvrir un projet en ligne" desc="Vos projets enregistrés sur le serveur (connexion requise), avec leurs révisions." onClick={() => openCloud()} testId="start-cloud" />}
        <Choice icon={Users} title="Explorer les cadres communautaires" desc="Cadres validés par la communauté, propositions à voter, vos propositions." onClick={() => openCommunity()} testId="start-community" />
      </div>
      <input ref={importRef} type="file" hidden accept=".json,.png,.jpg,.jpeg,.webp,.svg" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        if (f.name.endsWith(".json")) return void importProjectFile(f);
        await startNewProject(createProject(f.name.replace(/\.[^.]+$/, "") || "Carte importée", createCard()));
        // Laisse le temps à l'espace de travail de s'afficher avant l'import
        setTimeout(() => void importImageFiles([f]), 50);
      }} />
      {recent.length > 0 && (
        <section className="mt-10 w-full max-w-4xl">
          <h2 className="mb-2 text-xs font-semibold tracking-wide text-[var(--muted)] uppercase">Projets récents</h2>
          <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--panel)]">
            {recent.slice(0, 8).map((p) => (
              <li key={p.id}>
                <button type="button" className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-[var(--panel-2)]" onClick={() => void openStoredProject(p.id)}>
                  <span className="text-sm">{p.title}</span>
                  <span className="text-[11px] text-[var(--muted)]">{new Date(p.updatedAt).toLocaleString("fr-FR")} · {p.layerCount} calque(s)</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {newDialog && <NewProjectDialog initialStart={newDialog === "frame" ? "blank" : newDialog} initialKind={newDialog === "frame" ? "frame" : "card"} onClose={() => setNewDialog(null)} />}
    </main>
  );
}
