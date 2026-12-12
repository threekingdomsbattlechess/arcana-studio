"use client";
import { useEffect, useRef, useState } from "react";
import { FilePlus2, LayoutTemplate, Upload, Sparkles, Users, History, Frame, Library, ScanSearch, Cloud, ListOrdered, WandSparkles, Layers, ArrowRight, Plus } from "lucide-react";
import { useAi } from "@/store/ai";
import { openCloud, openCommunity, useCommunity } from "@/store/community";
import { useEditor } from "@/store/editor";
import { useSpace } from "@/store/space";
import { lastProjectId, listProjects, type ProjectSummary } from "@/lib/storage/db";
import { listQuickCards, type QuickCard } from "@/lib/forge/quickCards";
import { createCard, createProject } from "@/lib/document/factory";
import { importProjectFile, openStoredProject, startNewProject } from "@/store/persistence";
import { importImageFiles } from "@/store/actions";
import { NewProjectDialog } from "./dialogs/NewProjectDialog";
import { cx } from "./ui/primitives";
import { openWizard } from "@/store/wizard";

function Choice({ icon: Icon, title, desc, onClick, disabled, testId }: { icon: typeof FilePlus2; title: string; desc: string; onClick?: () => void; disabled?: boolean; testId?: string }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} data-testid={testId} className={cx("group flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--panel)] p-3.5 text-left transition", disabled ? "cursor-not-allowed opacity-45" : "hover:border-[var(--accent)] hover:bg-[var(--panel-2)]")}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--panel-2)] text-[var(--accent)] transition group-hover:bg-[var(--panel-3)]"><Icon size={18} /></span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block text-xs leading-snug text-[var(--muted)]">{desc}</span>
      </span>
    </button>
  );
}

function SpaceCard({ icon: Icon, kicker, title, desc, points, cta, onClick, testId, accent }: { icon: typeof FilePlus2; kicker: string; title: string; desc: string; points: string[]; cta: string; onClick: () => void; testId: string; accent: "violet" | "pink" }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} className="group relative flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--panel)] p-6 text-left transition hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-[0_18px_40px_-18px_rgba(139,108,255,.55)]">
      <span aria-hidden className={cx("pointer-events-none absolute -top-24 -right-20 size-64 rounded-full opacity-25 blur-3xl transition group-hover:opacity-40", accent === "violet" ? "bg-[#8b6cff]" : "bg-[#ff7ac6]")} />
      <span className="relative flex items-center gap-2 text-[11px] font-semibold tracking-[.14em] text-[var(--muted)] uppercase"><Icon size={14} className="text-[var(--accent)]" /> {kicker}</span>
      <span className="relative mt-3 text-2xl font-bold tracking-tight">{title}</span>
      <span className="relative mt-2 max-w-md text-sm text-[var(--muted)]">{desc}</span>
      <ul className="relative mt-4 space-y-1.5 text-[13px]">
        {points.map((p) => (
          <li key={p} className="flex items-start gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-gradient-to-r from-[#a58dff] to-[#ff7ac6]" />{p}</li>
        ))}
      </ul>
      <span className="relative mt-6 inline-flex items-center gap-1.5 self-start rounded-lg bg-gradient-to-r from-[#a58dff] to-[#ff7ac6] px-4 py-2 text-sm font-semibold text-[#160d2a]">
        {cta} <ArrowRight size={16} className="transition group-hover:translate-x-0.5" />
      </span>
    </button>
  );
}

/**
 * Tableau de bord (variant « home ») et accueil de l'Atelier sans projet ouvert (variant « atelier »).
 * Les boutons de démarrage gardent leurs identifiants de test historiques.
 */
export function StartScreen({ variant = "home" }: { variant?: "home" | "atelier" }) {
  const communityConfigured = useCommunity((s) => s.status?.configured ?? false);
  const [recent, setRecent] = useState<ProjectSummary[]>([]);
  const [quick, setQuick] = useState<QuickCard[]>([]);
  const [lastId, setLastId] = useState<string | null>(null);
  const [newDialog, setNewDialog] = useState<null | "blank" | "starter" | "frame">(null);
  const openDialog = useEditor((s) => s.openDialog);
  const go = useSpace((s) => s.go);
  const openQuickCard = useSpace((s) => s.openQuickCard);
  const importRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    listProjects().then(setRecent).catch(() => setRecent([]));
    listQuickCards(10).then(setQuick).catch(() => setQuick([]));
    setLastId(lastProjectId());
  }, []);
  const last = recent.find((r) => r.id === lastId);
  const home = variant === "home";

  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl px-6 pt-10 pb-16">
        {home ? (
          <header>
            <h1 className="bg-gradient-to-r from-[#a58dff] to-[#ff7ac6] bg-clip-text text-4xl font-bold tracking-tight text-transparent">Arcana Studio</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">Créez vos cartes à collectionner : en quelques clics, ou calque par calque.</p>
          </header>
        ) : (
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-[.14em] text-[var(--muted)] uppercase">Atelier</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight">Commencer un projet à calques</h1>
              <p className="mt-2 text-sm text-[var(--muted)]">Tout est modifiable : cadre, zones, textes, illustration, effets. Recto, verso et collections.</p>
            </div>
            <button type="button" onClick={() => go("create")} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-sm hover:border-[var(--accent)] hover:bg-[var(--panel-2)]">
              <WandSparkles size={15} className="text-[var(--accent)]" /> Plutôt une carte rapide ?
            </button>
          </header>
        )}

        {last && (
          <button type="button" data-testid="resume-last" className="mt-6 flex items-center gap-2 rounded-lg border border-[var(--accent)] bg-[var(--panel)] px-4 py-2 text-sm hover:bg-[var(--panel-2)]" onClick={() => void openStoredProject(last.id)}>
            <History size={16} className="text-[var(--accent)]" /> Reprendre « {last.title} »
          </button>
        )}

        {home && (
          <section className="mt-8 grid gap-4 md:grid-cols-2" aria-label="Les deux espaces">
            <SpaceCard
              icon={WandSparkles}
              accent="violet"
              kicker="Créer"
              title="Une carte en quelques minutes"
              desc="Remplis la carte et elle se dessine en direct : 10 mises en page, mana hybride, cartes double face."
              points={["1000 modèles de cadres classés, 100 motifs, 100 dégradés, 100 formes", "Cadres inédits dessinés par l'IA, retouchables", "Symboles d'extension, dont ceux de Three Kingdoms Battle Chess", "Export PNG jusqu'à 1200 ppp et planche PDF"]}
              cta="Ouvrir Créer"
              onClick={() => go("create")}
              testId="space-create"
            />
            <SpaceCard
              icon={Layers}
              accent="pink"
              kicker="Atelier"
              title="L'éditeur à calques complet"
              desc="Chaque élément est un calque : position, effets, polices, recto-verso, collections et projets en ligne."
              points={["Assistant pas à pas, 22 familles × 20 styles de modèles", "Éditeur de cadres et cadres de la communauté", "IA : carte complète, cadres vectoriels, analyse d'une référence", "Une carte de Créer s'ouvre ici en calques modifiables"]}
              cta="Ouvrir l'Atelier"
              onClick={() => go("atelier")}
              testId="space-atelier"
            />
          </section>
        )}

        {home && (
          <section className="mt-10" aria-labelledby="quick-h">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 id="quick-h" className="text-xs font-semibold tracking-wide text-[var(--muted)] uppercase">Mes cartes rapides</h2>
              <button type="button" onClick={() => go("create")} className="text-xs text-[var(--accent)] hover:underline">Tout voir dans Créer</button>
            </div>
            {quick.length ? (
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
                <li>
                  <button type="button" onClick={() => go("create")} className="grid aspect-[63/88] w-full place-items-center rounded-lg border border-dashed border-[var(--border)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)]">
                    <span className="flex flex-col items-center gap-1 text-xs"><Plus size={20} /> Nouvelle</span>
                  </button>
                </li>
                {quick.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => openQuickCard(c.id)} title={c.type ? `${c.name} — ${c.type}` : c.name} className="group w-full text-left">
                      <span className="block aspect-[63/88] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--panel-2)] transition group-hover:border-[var(--accent)]">
                        {c.thumb ? <img src={c.thumb} alt="" className="size-full object-cover" /> : null}
                      </span>
                      <span className="mt-1 block truncate text-xs">{c.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-5 text-sm text-[var(--muted)]">
                Aucune carte rapide pour l'instant. <button type="button" onClick={() => go("create")} className="text-[var(--accent)] hover:underline">Crée la première dans Créer</button> : elle apparaîtra ici une fois enregistrée.
              </p>
            )}
          </section>
        )}

        <section className="mt-10" aria-labelledby="start-h">
          <h2 id="start-h" className="mb-3 text-xs font-semibold tracking-wide text-[var(--muted)] uppercase">{home ? "Atelier : démarrer un projet" : "Démarrer"}</h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            <Choice icon={ListOrdered} title="Créer une carte pas à pas" desc="5 étapes guidées avec aperçu : cadre, textes, illustration, symbole d'extension, infos de collection." onClick={() => openWizard()} testId="start-wizard" />
            <Choice icon={FilePlus2} title="Créer une carte vierge" desc="Format standard 63 × 88 mm ou dimensions personnalisées." onClick={() => setNewDialog("blank")} testId="start-blank" />
            <Choice icon={LayoutTemplate} title="Utiliser un modèle" desc="22 familles de cartes × 20 styles originaux, en calques éditables." onClick={() => openDialog("templates")} testId="start-templates" />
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
        </section>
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
          <section className="mt-10" aria-labelledby="recent-h">
            <h2 id="recent-h" className="mb-3 text-xs font-semibold tracking-wide text-[var(--muted)] uppercase">Projets récents de l'Atelier</h2>
            <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--panel)]">
              {recent.slice(0, 8).map((p) => (
                <li key={p.id}>
                  <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[var(--panel-2)]" onClick={() => void openStoredProject(p.id)}>
                    <span className="flex min-w-0 items-center gap-2 text-sm"><Layers size={14} className="shrink-0 text-[var(--muted)]" /><span className="truncate">{p.title}</span></span>
                    <span className="shrink-0 text-[11px] text-[var(--muted)]">{new Date(p.updatedAt).toLocaleString("fr-FR")} · {p.layerCount} calque(s)</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {newDialog && <NewProjectDialog initialStart={newDialog === "frame" ? "blank" : newDialog} initialKind={newDialog === "frame" ? "frame" : "card"} onClose={() => setNewDialog(null)} />}
    </main>
  );
}
