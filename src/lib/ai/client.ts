"use client";
/** Appels du navigateur vers les routes IA du serveur (aucune clé côté client). */
import { useSettings } from "@/store/settings";
import type { AiErrorBody, AiStatus } from "./protocol";

export class AiRequestError extends Error {
  constructor(
    message: string,
    public readonly code: AiErrorBody["code"] | "network",
    public readonly status: number,
  ) {
    super(message);
    this.name = "AiRequestError";
  }
}

export const AI_CALL_EVENT = "arcana:ai-call";

function headers(): Record<string, string> {
  const code = useSettings.getState().aiAccessCode.trim();
  return { "content-type": "application/json", ...(code ? { "x-arcana-access": code } : {}) };
}

export async function aiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/ai/${path}`, { method: "POST", headers: headers(), body: JSON.stringify(body), signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new AiRequestError("Requête annulée.", "network", 0);
    throw new AiRequestError("Serveur injoignable : vérifiez votre connexion.", "network", 0);
  }
  const data = (await res.json().catch(() => null)) as (T & Partial<AiErrorBody>) | null;
  if (!res.ok || !data) {
    throw new AiRequestError(data?.error ?? `Erreur ${res.status}`, data?.code ?? "provider_error", res.status);
  }
  // Prévient le suivi des coûts (administrateur) qu'un appel facturé vient d'avoir lieu.
  window.dispatchEvent(new Event(AI_CALL_EVENT));
  return data;
}

export async function fetchAiStatus(): Promise<AiStatus> {
  const res = await fetch("/api/ai/status", { cache: "no-store" });
  if (!res.ok) throw new AiRequestError(`État de l'IA indisponible (${res.status})`, "network", res.status);
  return (await res.json()) as AiStatus;
}

/** data URL → { base64, mime } */
export function splitDataUrl(dataUrl: string): { data: string; mime: string } {
  const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(dataUrl);
  if (!m) throw new Error("Image illisible");
  if (!m[2]) return { mime: m[1]!, data: btoa(decodeURIComponent(m[3]!)) };
  return { mime: m[1]!, data: m[3]! };
}

/** Convertit n'importe quelle image (data URL) en PNG, en limitant le plus grand côté. */
export async function toPng(dataUrl: string, maxSide = 1536): Promise<{ data: string; width: number; height: number; canvas: HTMLCanvasElement }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Image illisible"));
    i.src = dataUrl;
  });
  const w0 = img.naturalWidth || 512;
  const h0 = img.naturalHeight || 512;
  const k = Math.min(1, maxSide / Math.max(w0, h0));
  const width = Math.max(1, Math.round(w0 * k));
  const height = Math.max(1, Math.round(h0 * k));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
  return { data: canvas.toDataURL("image/png").split(",")[1]!, width, height, canvas };
}
