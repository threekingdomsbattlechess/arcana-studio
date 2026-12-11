"use client";
import { useState } from "react";
import { Plus, Trash2, Frame as FrameIcon, Save, Users, SquarePlus } from "lucide-react";
import { proposeCurrentFrame } from "@/store/community-actions";
import { getState, useCard, useEditor, useProject } from "@/store/editor";
import { addVerso, createCardFromFrame, currentFramePayload, removeVerso } from "@/store/library-actions";
import { STYLES } from "@/lib/templates/styles";
import { cx, IconButton } from "../ui/primitives";

/** Onglets recto/verso et bandeau de l'éditeur de cadres. */
export function FaceBar() {
  const card = useCard();
  const project = useProject();
  const activeFaceId = useEditor((s) => s.activeFaceId);
  const openDialog = useEditor((s) => s.openDialog);
  const [menu, setMenu] = useState(false);
  if (!card || !project) return null;
  const isFrame = project.kind === "frame";
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-[var(--border)] bg-[var(--panel)] px-2" data-testid="face-bar">
      {isFrame && (
        <span className="mr-2 flex items-center gap-1 rounded bg-[var(--accent)]/20 px-2 py-0.5 text-xs font-semibold text-[var(--accent-2)]" data-testid="frame-mode">
          <FrameIcon size={13} /> Éditeur de cadres
        </span>
      )}
      <div role="tablist" aria-label="Faces de la carte" className="flex items-center gap-1">
        {card.faces.map((f) => (
          <button
            key={f.id}
            role="tab"
            type="button"
            aria-selected={f.id === activeFaceId}
            data-testid={`face-tab-${f.label}`}
            onClick={() => getState().setActiveFace(f.id)}
            className={cx("h-7 rounded px-3 text-xs", f.id === activeFaceId ? "bg-[var(--accent)] font-semibold text-[var(--accent-contrast)]" : "hover:bg-[var(--panel-3)]")}
          >
            {f.label}
          </button>
        ))}
      </div>
      {!isFrame && card.faces.length < 2 && (
        <div className="relative">
          <button type="button" data-testid="add-verso" className="flex h-7 items-center gap-1 rounded px-2 text-xs text-[var(--accent)] hover:bg-[var(--panel-3)]" onClick={() => setMenu(!menu)} aria-expanded={menu}>
            <Plus size={13} /> Ajouter un verso
          </button>
          {menu && (
            <div className="absolute top-8 left-0 z-30 w-64 rounded-lg border border-[var(--border)] bg-[var(--panel)] p-1 shadow-xl" role="menu">
              <MenuItem testId="verso-blank" onClick={() => { addVerso("blank"); setMenu(false); }}>Verso vierge</MenuItem>
              <MenuItem testId="verso-copy" onClick={() => { addVerso("copy"); setMenu(false); }}>Copie du recto (carte recto verso)</MenuItem>
              <div className="px-2 pt-2 pb-1 text-[10px] text-[var(--muted)] uppercase">Dos de carte stylé</div>
              <div className="grid max-h-48 grid-cols-2 overflow-y-auto">
                {STYLES.map((s) => (
                  <MenuItem key={s.id} onClick={() => { addVerso("design", s.id); setMenu(false); }}>{s.name}</MenuItem>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {card.faces.length > 1 && (
        <IconButton label="Supprimer le verso" onClick={removeVerso} data-testid="remove-verso"><Trash2 size={14} /></IconButton>
      )}
      <div className="flex-1" />
      {isFrame ? (
        <button
          type="button"
          data-testid="create-card-from-frame"
          className="mr-1 flex h-7 items-center gap-1 rounded border border-[var(--accent)] px-3 text-xs font-medium hover:bg-[var(--panel-3)]"
          title="Ouvre une nouvelle carte avec ce cadre : la fenêtre d'illustration est prête et les textes sont placés dans les zones"
          onClick={() => {
            const payload = currentFramePayload();
            if (!payload) return getState().toast("Le cadre est vide.", "error");
            void createCardFromFrame(payload, project.title);
          }}
        >
          <SquarePlus size={13} /> Créer une carte avec ce cadre
        </button>
      ) : null}
      {isFrame ? (
        <button type="button" data-testid="save-frame" className="flex h-7 items-center gap-1 rounded bg-[var(--accent)] px-3 text-xs font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-2)]" onClick={() => openDialog("saveFrame")}>
          <Save size={13} /> Enregistrer le cadre dans ma bibliothèque
        </button>
      ) : null}
      {isFrame ? (
        <button type="button" data-testid="propose-frame" className="ml-1 flex h-7 items-center gap-1 rounded border border-[var(--accent)] px-3 text-xs font-medium hover:bg-[var(--panel-3)]" onClick={proposeCurrentFrame}>
          <Users size={13} /> Proposer mon cadre à la communauté
        </button>
      ) : (
        <span className="text-[11px] text-[var(--muted)]">{card.widthMm} × {card.heightMm} mm</span>
      )}
    </div>
  );
}

function MenuItem({ children, onClick, testId }: { children: React.ReactNode; onClick: () => void; testId?: string }) {
  return (
    <button type="button" role="menuitem" data-testid={testId} className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--panel-3)]" onClick={onClick}>
      {children}
    </button>
  );
}
