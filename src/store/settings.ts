"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "dark" | "light";
export type Unit = "mm" | "px";

export interface Settings {
  theme: Theme;
  unit: Unit;
  showGrid: boolean;
  gridMm: number;
  showRulers: boolean;
  showGuides: boolean;
  showMargins: boolean;
  snapToGrid: boolean;
  snapToGuides: boolean;
  snapToObjects: boolean;
  autosave: boolean;
  showLeftPanel: boolean;
  showRightPanel: boolean;
  favoriteColors: string[];
  recentColors: string[];
  /** Panneau de l'assistant IA affiché */
  showAiPanel: boolean;
  /** Code d'accès IA exigé par le serveur (AI_ACCESS_CODE), gardé dans ce navigateur */
  aiAccessCode: string;
}

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
  toggle: (key: BooleanKeys<Settings>) => void;
  addRecentColor: (c: string) => void;
  toggleFavoriteColor: (c: string) => void;
}

type BooleanKeys<T> = { [K in keyof T]: T[K] extends boolean ? K : never }[keyof T];

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  unit: "mm",
  showGrid: false,
  gridMm: 5,
  showRulers: true,
  showGuides: true,
  showMargins: true,
  snapToGrid: false,
  snapToGuides: true,
  snapToObjects: true,
  autosave: true,
  showLeftPanel: true,
  showRightPanel: true,
  favoriteColors: [],
  recentColors: [],
  showAiPanel: false,
  aiAccessCode: "",
};

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
      toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<Settings>),
      addRecentColor: (c) =>
        set((s) => ({ recentColors: [c, ...s.recentColors.filter((x) => x !== c)].slice(0, 12) })),
      toggleFavoriteColor: (c) =>
        set((s) => ({
          favoriteColors: s.favoriteColors.includes(c)
            ? s.favoriteColors.filter((x) => x !== c)
            : [...s.favoriteColors, c].slice(0, 48),
        })),
    }),
    { name: "arcana:settings", version: 1 },
  ),
);
