"use client";
/**
 * Store principal de l'éditeur (Zustand).
 * Toute modification du document passe par `dispatch(operations)`.
 */
import { create } from "zustand";
import { applyOperations } from "@/lib/operations/apply";
import { OperationError, type Operation, type OperationScope } from "@/lib/operations/types";
import * as H from "@/lib/history/history";
import type { Card, CardFace, Id, Layer, Project } from "@/lib/document/types";
import { findLayer } from "@/lib/document/tree";

export type ToolId =
  | "select"
  | "hand"
  | "text"
  | "rect"
  | "ellipse"
  | "polygon"
  | "star"
  | "line"
  | "pen";

export interface View {
  zoom: number;
  x: number;
  y: number;
}

export type SaveStatus = "saved" | "dirty" | "saving" | "error" | "new";

export interface Toast {
  id: number;
  kind: "info" | "success" | "error";
  message: string;
}

export interface StyleClipboard {
  fill?: unknown;
  stroke?: unknown;
  shadow?: unknown;
  opacity?: number;
  blendMode?: string;
  cornerRadius?: number;
  typography?: Record<string, unknown>;
}

interface EditorState {
  history: H.History | null;
  activeCardId: Id | null;
  activeFaceId: Id | null;
  /** assetId → data URL (images chargées en mémoire) */
  assets: Record<Id, string>;
  selectedIds: Id[];
  tool: ToolId;
  view: View;
  editingTextId: Id | null;
  clipboard: Layer[] | null;
  styleClipboard: StyleClipboard | null;
  saveStatus: SaveStatus;
  lastSavedProject: Project | null;
  lastSavedAt: string | null;
  toasts: Toast[];
  /** Fenêtre modale ouverte */
  dialog: DialogId | null;
  /** Cartes choisies pour l'export depuis la collection (null : choix dans la fenêtre d'export) */
  exportCardIds: Id[] | null;

  openProject: (project: Project, assets: Record<Id, string>, opts?: { saved?: boolean }) => void;
  closeProject: () => void;
  dispatch: (ops: Operation[], label: string, opts?: { coalesceKey?: string; select?: Id[] }) => boolean;
  sealHistory: () => void;
  undo: () => void;
  redo: () => void;
  jumpTo: (index: number) => void;
  setSelection: (ids: Id[]) => void;
  setActiveFace: (faceId: Id) => void;
  setActiveCard: (cardId: Id) => void;
  setTool: (tool: ToolId) => void;
  setView: (view: Partial<View>) => void;
  setEditingText: (id: Id | null) => void;
  addAssetData: (id: Id, dataUrl: string) => void;
  setClipboard: (layers: Layer[] | null) => void;
  setStyleClipboard: (s: StyleClipboard | null) => void;
  markSaved: (project: Project) => void;
  setSaveStatus: (s: SaveStatus) => void;
  toast: (message: string, kind?: Toast["kind"]) => void;
  dismissToast: (id: number) => void;
  openDialog: (d: DialogId | null) => void;
  /** Ouvre l'export pour une sélection de cartes */
  exportCards: (ids: Id[]) => void;
}

export type DialogId =
  | "new"
  | "open"
  | "export"
  | "settings"
  | "shortcuts"
  | "versions"
  | "saveAs"
  | "card"
  | "templates"
  | "library"
  | "collection"
  | "saveFrame"
  | "saveTemplate"
  | "saveElement"
  | "savePalette"
  | "shapes";

let toastSeq = 0;

/** Garde une carte et une face actives valides (carte supprimée, annulation, rétablissement). */
function resolveActive(project: Project, cardId: Id | null, faceId: Id | null): { activeCardId: Id; activeFaceId: Id } {
  const card = project.cards.find((c) => c.id === cardId) ?? project.cards[0]!;
  return { activeCardId: card.id, activeFaceId: card.faces.some((f) => f.id === faceId) ? faceId! : card.faces[0]!.id };
}

function pruneSelection(project: Project, cardId: Id | null, faceId: Id | null, ids: Id[]): Id[] {
  const face = project.cards.find((c) => c.id === cardId)?.faces.find((f) => f.id === faceId);
  if (!face) return [];
  return ids.filter((id) => findLayer(face.layers, id));
}

export const useEditor = create<EditorState>()((set, get) => {
  const afterHistoryMove = (h: H.History) => {
    const p = H.currentProject(h);
    const active = resolveActive(p, get().activeCardId, get().activeFaceId);
    set({ ...active, history: h, editingTextId: null, selectedIds: pruneSelection(p, active.activeCardId, active.activeFaceId, get().selectedIds), saveStatus: "dirty" });
  };
  return {
  history: null,
  activeCardId: null,
  activeFaceId: null,
  assets: {},
  selectedIds: [],
  tool: "select",
  view: { zoom: 0.6, x: 0, y: 0 },
  editingTextId: null,
  clipboard: null,
  styleClipboard: null,
  saveStatus: "new",
  lastSavedProject: null,
  lastSavedAt: null,
  toasts: [],
  dialog: null,
  exportCardIds: null,

  openProject: (project, assets, opts) => {
    const card = project.cards[0]!;
    set({
      history: H.createHistory(project),
      activeCardId: card.id,
      activeFaceId: card.faces[0]!.id,
      assets,
      selectedIds: [],
      editingTextId: null,
      tool: "select",
      saveStatus: opts?.saved ? "saved" : "new",
      lastSavedProject: opts?.saved ? project : null,
      lastSavedAt: opts?.saved ? project.updatedAt : null,
      dialog: null,
    });
  },

  closeProject: () =>
    set({ history: null, activeCardId: null, activeFaceId: null, selectedIds: [], assets: {}, saveStatus: "new", lastSavedProject: null }),

  dispatch: (ops, label, opts) => {
    const { history, activeCardId, activeFaceId } = get();
    if (!history || !activeCardId || !activeFaceId) return false;
    const scope: OperationScope = { cardId: activeCardId, faceId: activeFaceId };
    try {
      const next = applyOperations(H.currentProject(history), scope, ops);
      const h = H.commit(history, next, label, opts?.coalesceKey);
      const active = resolveActive(next, activeCardId, activeFaceId);
      if (active.activeCardId !== activeCardId || active.activeFaceId !== activeFaceId) set(active);
      const selectedIds = pruneSelection(next, active.activeCardId, active.activeFaceId, opts?.select ?? get().selectedIds);
      set({ history: h, selectedIds, saveStatus: get().saveStatus === "saving" ? "saving" : "dirty" });
      return true;
    } catch (e) {
      const msg = e instanceof OperationError ? e.message : e instanceof Error ? e.message : String(e);
      get().toast(`Modification refusée : ${msg}`, "error");
      return false;
    }
  },

  sealHistory: () => {
    const h = get().history;
    if (h) set({ history: H.sealCoalescing(h) });
  },

  undo: () => {
    const { history } = get();
    if (!history || !H.canUndo(history)) return;
    const h = H.undo(history);
    afterHistoryMove(h);
  },

  redo: () => {
    const { history } = get();
    if (!history || !H.canRedo(history)) return;
    const h = H.redo(history);
    afterHistoryMove(h);
  },

  jumpTo: (index) => {
    const { history } = get();
    if (!history) return;
    const h = H.jumpTo(history, index);
    afterHistoryMove(h);
  },

  setSelection: (ids) => set({ selectedIds: ids }),
  setActiveFace: (faceId) => set({ activeFaceId: faceId, selectedIds: [], editingTextId: null }),
  setActiveCard: (cardId) => {
    const p = get().history ? H.currentProject(get().history!) : null;
    const card = p?.cards.find((c) => c.id === cardId);
    if (card) set({ activeCardId: card.id, activeFaceId: card.faces[0]!.id, selectedIds: [], editingTextId: null });
  },
  setTool: (tool) => set({ tool, editingTextId: null }),
  setView: (view) => set({ view: { ...get().view, ...view } }),
  setEditingText: (id) => set({ editingTextId: id }),
  addAssetData: (id, dataUrl) => set({ assets: { ...get().assets, [id]: dataUrl } }),
  setClipboard: (layers) => set({ clipboard: layers }),
  setStyleClipboard: (s) => set({ styleClipboard: s }),
  markSaved: (project) => {
    const cur = get().history ? H.currentProject(get().history!) : null;
    set({
      lastSavedProject: project,
      lastSavedAt: new Date().toISOString(),
      saveStatus: cur === project ? "saved" : "dirty",
    });
  },
  setSaveStatus: (s) => set({ saveStatus: s }),
  toast: (message, kind = "info") => {
    const id = ++toastSeq;
    set({ toasts: [...get().toasts, { id, kind, message }].slice(-4) });
    setTimeout(() => get().dismissToast(id), kind === "error" ? 7000 : 3500);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  openDialog: (d) => set({ dialog: d, exportCardIds: null }),
  exportCards: (ids) => set({ dialog: "export", exportCardIds: ids }),
  };
});

/* ---------- Sélecteurs ---------- */

export function selectProject(s: EditorState): Project | null {
  return s.history ? H.currentProject(s.history) : null;
}

export function selectCard(s: EditorState): Card | null {
  const p = selectProject(s);
  return p?.cards.find((c) => c.id === s.activeCardId) ?? null;
}

export function selectFace(s: EditorState): CardFace | null {
  return selectCard(s)?.faces.find((f) => f.id === s.activeFaceId) ?? null;
}

export function selectLayers(s: EditorState): Layer[] {
  return selectFace(s)?.layers ?? EMPTY;
}
const EMPTY: Layer[] = [];

export const useProject = () => useEditor(selectProject);
export const useCard = () => useEditor(selectCard);
export const useFace = () => useEditor(selectFace);
export const useLayers = () => useEditor(selectLayers);

export function getState() {
  return useEditor.getState();
}
