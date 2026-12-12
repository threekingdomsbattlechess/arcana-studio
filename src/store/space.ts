"use client";
import { create } from "zustand";

/** Les trois espaces d'Arcana Studio : tableau de bord, création rapide, Atelier à calques. */
export type Space = "home" | "create" | "atelier";

interface SpaceState {
  space: Space;
  /** La page « Créer » a déjà été ouverte (l'iframe reste montée pour garder la carte en cours). */
  createMounted: boolean;
  /** Carte rapide à ouvrir dans « Créer » (identifiant de la collection locale). */
  pendingQuickCard: string | null;
  go: (space: Space) => void;
  openQuickCard: (id: string) => void;
  clearPending: () => void;
}

export const useSpace = create<SpaceState>((set) => ({
  space: "home",
  createMounted: false,
  pendingQuickCard: null,
  go: (space) => set((s) => ({ space, createMounted: s.createMounted || space === "create" })),
  openQuickCard: (id) => set({ space: "create", createMounted: true, pendingQuickCard: id }),
  clearPending: () => set({ pendingQuickCard: null }),
}));

export const goSpace = (space: Space) => useSpace.getState().go(space);
