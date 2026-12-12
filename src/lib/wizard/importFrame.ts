/**
 * Import d'un cadre dans le créateur pas à pas : image de cadre (PNG/WebP/SVG,
 * idéalement avec une fenêtre transparente) ou fichier de cadre Arcana (.json).
 * Fonctions pures, testées unitairement.
 */
import { createImage, createRect } from "../document/factory";
import type { AssetMeta, Layer } from "../document/types";
import { mmToDoc } from "../geometry/units";
import type { FramePayload } from "../library/types";

export interface FracBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Fenêtre d'illustration d'une image de cadre : la plus grande zone transparente
 * qui ne touche pas le bord (les coins arrondis transparents sont ignorés).
 * `alpha` : canal alpha d'une version réduite de l'image (w × h). Résultat en fractions 0..1.
 */
export function findTransparentWindow(alpha: ArrayLike<number>, w: number, h: number, threshold = 40): FracBox | null {
  const seen = new Uint8Array(w * h);
  let best: { n: number; x0: number; y0: number; x1: number; y1: number } | null = null;
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || alpha[start]! > threshold) continue;
    let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, touches = false;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nb) {
        if (j >= 0 && !seen[j] && alpha[j]! <= threshold) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (!touches && n >= w * h * 0.02 && (!best || n > best.n)) best = { n, x0, y0, x1, y1 };
  }
  if (!best) return null;
  // Une cellule de marge : l'illustration déborde sous le cadre opaque plutôt que de laisser un liseré vide
  const x0 = Math.max(0, best.x0 - 1), y0 = Math.max(0, best.y0 - 1), x1 = Math.min(w - 1, best.x1 + 1), y1 = Math.min(h - 1, best.y1 + 1);
  return { x: x0 / w, y: y0 / h, width: (x1 - x0 + 1) / w, height: (y1 - y0 + 1) / h };
}

/** Cadre en image : l'image couvre la carte, la fenêtre (si trouvée) devient la zone d'illustration. */
export function framePayloadFromImage(meta: AssetMeta, dataUrl: string, window: FracBox | null, widthMm = 63, heightMm = 88): FramePayload {
  const W = mmToDoc(widthMm), H = mmToDoc(heightMm);
  const layers: Layer[] = [];
  if (window) {
    const zone = createRect({ name: "Fenêtre d'illustration", x: window.x * W, y: window.y * H, width: window.width * W, height: window.height * H, fill: { kind: "none" } });
    zone.role = "art";
    layers.push(zone);
  }
  const img = createImage({ assetId: meta.id, name: `Cadre : ${meta.name}`.slice(0, 120), x: 0, y: 0, width: W, height: H });
  layers.push(img);
  return {
    widthMm,
    heightMm,
    cornerRadiusMm: 3,
    layers,
    assets: { [meta.id]: meta },
    assetData: { [meta.id]: dataUrl },
  };
}
