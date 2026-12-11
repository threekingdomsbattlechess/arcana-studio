/** Découpe la fenêtre d'illustration d'un cadre généré (PNG) en transparence. */
import "server-only";
import { PNG } from "pngjs";
import type { RelBox } from "@/lib/ai/protocol";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Normalise une fenêtre proposée par le modèle (bornes, taille minimale) ; null si absurde. */
export function sanitizeWindow(w: RelBox): RelBox | null {
  const x = clamp(w.x, 0, 0.9);
  const y = clamp(w.y, 0, 0.9);
  const width = clamp(w.width, 0, 1 - x);
  const height = clamp(w.height, 0, 1 - y);
  if (width < 0.2 || height < 0.15) return null;
  return { x, y, width, height };
}

export function cutWindow(pngBase64: string, w: RelBox): string {
  const img = PNG.sync.read(Buffer.from(pngBase64, "base64"));
  const x0 = Math.round(w.x * img.width);
  const y0 = Math.round(w.y * img.height);
  const x1 = Math.round((w.x + w.width) * img.width);
  const y1 = Math.round((w.y + w.height) * img.height);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) img.data[(y * img.width + x) * 4 + 3] = 0;
  return PNG.sync.write(img).toString("base64");
}
