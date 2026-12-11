"use client";
import { getState } from "@/store/editor";
import { updateLayers } from "@/store/actions";
import type { Id } from "@/lib/document/types";

export type SetMode = "commit" | "live" | "end";

/**
 * Applique un patch aux calques. Les gestes continus (« live ») sont fusionnés
 * en une seule entrée d'historique, scellée par « end ».
 */
export function makeSetter(ids: Id[]) {
  return (patch: Record<string, unknown>, label: string, mode: SetMode = "commit") => {
    const key = mode === "commit" ? undefined : `${label}|${ids.join(",")}`;
    updateLayers(ids, patch, label, key);
    if (mode === "end") getState().sealHistory();
  };
}
