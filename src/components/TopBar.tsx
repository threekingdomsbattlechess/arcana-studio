"use client";
import { useRef } from "react";
import { Cloud,
  FilePlus2, FolderOpen, Save, SaveAll, Upload, Download, Undo2, Redo2, LayoutTemplate, Library, Users, Sparkles, Settings, UserCircle,
  Sun, Moon, Maximize2, Keyboard, History, FileJson, House,
  ListOrdered, LayoutDashboard, WandSparkles, Layers,
} from "lucide-react";
import { useSpace, type Space } from "@/store/space";
import { openWizard } from "@/store/wizard";
import { getState, useEditor, useProject } from "@/store/editor";
import { useSettings } from "@/store/settings";
import { canRedo, canUndo } from "@/lib/history/history";
import { saveNow, importProjectFile, downloadProjectFile, backToMenu } from "@/store/persistence";
import { importImageFiles } from "@/store/actions";
import { cx, IconButton } from "./ui/primitives";
import { NotificationsButton } from "./community/NotificationsButton";
import { openCloud, openCommunity, openProfile, useCommunity } from "@/store/community";

const STATUS: Record<string, { label: string; cls: string }> = {
  saved: { label: "Enregistré", cls: "text-[var(--success)]" },
  dirty: { label: "Modifications non enregistrées", cls: "text-amber-400" },
  saving: { label: "Enregistrement…", cls: "text-[var(--muted)]" },
  error: { label: "Échec de l'enregistrement", cls: "text-[var(--danger)]" },
  new: { label: "Jamais enregistré", cls: "text-[var(--muted)]" },
};

export function TopBar() {
  const project = useProject();
  const history = useEditor((s) => s.history);
  const saveStatus = useEditor((s) => s.saveStatus);
  const openDialog = useEditor((s) => s.openDialog);
  const theme = useSettings((s) => s.theme);
  const setSettings = useSettings((s) => s.set);
  const showAi = useSettings((s) => s.showAiPanel);
  const importRef = useRef<HTMLInputElement>(null);
  const st = STATUS[saveStatus]!;
  const me = useCommunity((s) => s.me);
  const space = useSpace((s) => s.space);
  const go = useSpace((s) => s.go);
  const tools = space !== "create";
  const tabs: { id: Space; label: string; icon: typeof House }[] = [
    { id: "home", label: "Accueil", icon: LayoutDashboard },
    { id: "create", label: "Créer", icon: WandSparkles },
    { id: "atelier", label: "Atelier", icon: Layers },
  ];

  return (
    <header className="flex h-11 shrink-0 items-center gap-1 border-b border-[var(--border)] bg-[var(--panel)] px-2" role="toolbar" aria-label="Barre principale">
      <button type="button" onClick={() => go("home")} className="mr-2 bg-gradient-to-r from-[#a58dff] to-[#ff7ac6] bg-clip-text text-sm font-bold tracking-wide text-transparent" title="Tableau de bord">ARCANA STUDIO</button>
      <nav aria-label="Espaces" className="mr-2 flex items-center gap-0.5 rounded-lg bg-[var(--panel-2)] p-0.5">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-current={space === id ? "page" : undefined} data-testid={`nav-${id}`} onClick={() => go(id)}
            className={cx("flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition", space === id ? "bg-[var(--panel)] text-[var(--text)] shadow-sm ring-1 ring-[var(--border)]" : "text-[var(--muted)] hover:text-[var(--text)]")}>
            <Icon size={14} className={space === id ? "text-[var(--accent)]" : ""} />{label}
          </button>
        ))}
      </nav>
      {tools && (<>
      {project && space === "atelier" && (
        <button type="button" onClick={() => void backToMenu()} data-testid="btn-home" title="Enregistre le projet puis revient à l'écran d'accueil" className="mr-1 flex h-7 items-center gap-1 rounded border border-[var(--border)] px-2 text-xs hover:bg-[var(--panel-3)]">
          <House size={14} /> Retour au menu
        </button>
      )}
      <IconButton label="Nouveau projet" shortcut="Ctrl+Alt+N" onClick={() => openDialog("new")} data-testid="btn-new"><FilePlus2 size={16} /></IconButton>
      <IconButton label="Créer une carte pas à pas" onClick={() => openWizard()} data-testid="btn-wizard"><ListOrdered size={16} /></IconButton>
      <IconButton label="Ouvrir" shortcut="Ctrl+O" onClick={() => openDialog("open")} data-testid="btn-open"><FolderOpen size={16} /></IconButton>
      <IconButton label="Enregistrer" shortcut="Ctrl+S" disabled={!project} onClick={() => void saveNow({ manual: true })} data-testid="btn-save"><Save size={16} /></IconButton>
      <IconButton label="Enregistrer sous" shortcut="Ctrl+Maj+S" disabled={!project} onClick={() => openDialog("saveAs")}><SaveAll size={16} /></IconButton>
      <IconButton label="Importer (image ou fichier de projet)" onClick={() => importRef.current?.click()} data-testid="btn-import"><Upload size={16} /></IconButton>
      <input ref={importRef} type="file" hidden multiple accept=".json,.arcana.json,.png,.jpg,.jpeg,.webp,.svg" data-testid="import-input" onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        const projectFile = files.find((f) => f.name.endsWith(".json"));
        if (projectFile) void importProjectFile(projectFile);
        const images = files.filter((f) => !f.name.endsWith(".json"));
        if (images.length) {
          if (!getState().history) getState().toast("Créez ou ouvrez d'abord un projet pour importer une image.", "error");
          else void importImageFiles(images);
        }
      }} />
      <IconButton label="Exporter" shortcut="Ctrl+E" disabled={!project} onClick={() => openDialog("export")} data-testid="btn-export"><Download size={16} /></IconButton>
      <IconButton label="Télécharger le fichier de projet (.arcana.json)" disabled={!project} onClick={downloadProjectFile} data-testid="btn-download-project"><FileJson size={16} /></IconButton>
      <span className="mx-1 h-5 w-px bg-[var(--border)]" />
      <IconButton label="Annuler" shortcut="Ctrl+Z" disabled={!history || !canUndo(history)} onClick={() => getState().undo()} data-testid="btn-undo"><Undo2 size={16} /></IconButton>
      <IconButton label="Rétablir" shortcut="Ctrl+Maj+Z" disabled={!history || !canRedo(history)} onClick={() => getState().redo()} data-testid="btn-redo"><Redo2 size={16} /></IconButton>
      <IconButton label="Versions enregistrées" disabled={!project} onClick={() => openDialog("versions")}><History size={16} /></IconButton>

      </>)}

      <div className="mx-3 flex min-w-0 flex-1 items-center justify-center gap-2">
        {project && space === "atelier" && (
          <>
            <input
              aria-label="Nom du projet"
              data-testid="project-title"
              key={project.id + project.title}
              defaultValue={project.title}
              onBlur={(e) => e.target.value.trim() && e.target.value !== project.title && getState().dispatch([{ type: "set_title", title: e.target.value }], "Renommer le projet")}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              className="h-7 max-w-64 min-w-0 truncate rounded bg-transparent px-2 text-center text-sm font-medium hover:bg-[var(--panel-2)] focus:bg-[var(--panel-2)]"
            />
            <span className={cx("shrink-0 text-[11px]", st.cls)} data-testid="save-status" aria-live="polite">{st.label}</span>
          </>
        )}
      </div>

      {space === "create" && <span className="mr-2 hidden text-[11px] text-[var(--muted)] lg:inline">Création rapide · la collection reste dans ce navigateur</span>}
      {tools && (<>
      <IconButton label="Modèles" onClick={() => openDialog("templates")} data-testid="btn-templates"><LayoutTemplate size={16} /></IconButton>
      <IconButton label="Ma bibliothèque" onClick={() => openDialog("library")} data-testid="btn-library"><Library size={16} /></IconButton>
      <IconButton label="Cadres de la communauté" onClick={() => openCommunity()} data-testid="btn-community"><Users size={16} /></IconButton>
      <IconButton label="Projets en ligne (enregistrer, ouvrir, révisions)" disabled={!project} onClick={() => openCloud()} data-testid="btn-cloud"><Cloud size={16} /></IconButton>
      <IconButton label="Assistant IA" active={showAi} disabled={!project} onClick={() => setSettings({ showAiPanel: !showAi })} data-testid="btn-ai"><Sparkles size={16} /></IconButton>
      </>)}
      <span className="mx-1 h-5 w-px bg-[var(--border)]" />
      <IconButton label={theme === "dark" ? "Thème clair" : "Thème sombre"} onClick={() => setSettings({ theme: theme === "dark" ? "light" : "dark" })}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</IconButton>
      <IconButton label="Plein écran" shortcut="F11" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}><Maximize2 size={16} /></IconButton>
      <IconButton label="Raccourcis clavier" shortcut="?" onClick={() => openDialog("shortcuts")} data-testid="btn-shortcuts"><Keyboard size={16} /></IconButton>
      <IconButton label="Paramètres" onClick={() => openDialog("settings")} data-testid="btn-settings"><Settings size={16} /></IconButton>
      <NotificationsButton />
      <IconButton label={me ? `Profil de ${me.username}` : "Se connecter / créer un compte"} onClick={() => (me ? openProfile() : useCommunity.getState().set({ open: "auth" }))} data-testid="btn-profile">
        <UserCircle size={16} />
      </IconButton>
      {me && <span className="max-w-24 truncate text-[11px] text-[var(--muted)]" data-testid="topbar-username">{me.username}</span>}
    </header>
  );
}
