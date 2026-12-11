/**
 * Historique linéaire à instantanés immuables (partage structurel via immer).
 * entries[pointer] est l'état courant ; entries[0] l'état d'ouverture.
 */
import type { Project } from "../document/types";

export interface HistoryEntry {
  label: string;
  project: Project;
  coalesceKey?: string;
  at: number;
}

export interface History {
  entries: HistoryEntry[];
  pointer: number;
}

export const HISTORY_LIMIT = 200;
export const COALESCE_WINDOW_MS = 1200;

export function createHistory(project: Project, label = "Ouverture du projet"): History {
  return { entries: [{ label, project, at: Date.now() }], pointer: 0 };
}

export function currentProject(h: History): Project {
  return h.entries[h.pointer]!.project;
}

export function commit(h: History, project: Project, label: string, coalesceKey?: string, now = Date.now()): History {
  const cur = h.entries[h.pointer]!;
  const isTip = h.pointer === h.entries.length - 1;
  if (coalesceKey && isTip && h.pointer > 0 && cur.coalesceKey === coalesceKey && now - cur.at < COALESCE_WINDOW_MS) {
    const entries = h.entries.slice();
    entries[h.pointer] = { ...cur, project, at: now };
    return { entries, pointer: h.pointer };
  }
  let entries = h.entries.slice(0, h.pointer + 1);
  entries.push({ label, project, coalesceKey, at: now });
  if (entries.length > HISTORY_LIMIT) entries = entries.slice(entries.length - HISTORY_LIMIT);
  return { entries, pointer: entries.length - 1 };
}

export const canUndo = (h: History) => h.pointer > 0;
export const canRedo = (h: History) => h.pointer < h.entries.length - 1;

export function undo(h: History): History {
  return canUndo(h) ? { ...h, pointer: h.pointer - 1 } : h;
}

export function redo(h: History): History {
  return canRedo(h) ? { ...h, pointer: h.pointer + 1 } : h;
}

export function jumpTo(h: History, index: number): History {
  if (index < 0 || index >= h.entries.length) return h;
  return { ...h, pointer: index };
}

/** Interrompt la fusion en cours (ex. fin d'un glissement de curseur). */
export function sealCoalescing(h: History): History {
  const cur = h.entries[h.pointer]!;
  if (!cur.coalesceKey) return h;
  const entries = h.entries.slice();
  entries[h.pointer] = { ...cur, coalesceKey: undefined };
  return { entries, pointer: h.pointer };
}
