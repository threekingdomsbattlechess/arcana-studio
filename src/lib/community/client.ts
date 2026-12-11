"use client";
/** Appels au serveur communautaire depuis le navigateur (cookie de session, en-tête anti-CSRF). */
import type { CommunityError } from "./types";

export class CommunityRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    /** Corps complet de la réponse d'erreur (ex. version en ligne courante en cas de conflit) */
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? (init.body === undefined ? "GET" : "POST");
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: { ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...(method !== "GET" ? { "x-arcana-request": "1" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new CommunityRequestError("Serveur injoignable. Vérifiez votre connexion.", 0, "network");
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* réponse non JSON */
  }
  if (!res.ok) {
    const e = data as Partial<CommunityError> | null;
    throw new CommunityRequestError(e?.error ?? `Erreur ${res.status}`, res.status, e?.code ?? "error", (data ?? undefined) as Record<string, unknown> | undefined);
  }
  return data as T;
}

export const previewUrl = (frameId: string) => `/api/frames/${frameId}/preview`;
export const avatarUrl = (userId: string, bust = "") => `/api/avatars/${userId}${bust ? `?v=${bust}` : ""}`;
