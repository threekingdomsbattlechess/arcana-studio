"use client";
/** Export matriciel (PNG/JPEG/WebP) d'une face, via le rendu hors écran. */
import type { Card, CardFace } from "../document/types";
import { renderFace } from "@/components/canvas/offscreen";

export type RasterFormat = "png" | "jpeg" | "webp";

export interface RasterExportOptions {
  card: Card;
  face: CardFace;
  assets: Record<string, string>;
  format: RasterFormat;
  dpi: number;
  /** Masque le fond : les zones sans calque restent transparentes */
  transparentBackground: boolean;
  includeBleed: boolean;
  /** Qualité JPEG/WebP 0..1 */
  quality: number;
  /** Couleur de fond pour JPEG (pas de canal alpha) */
  matte: string;
}

export async function renderFaceCanvas(opts: Pick<RasterExportOptions, "card" | "face" | "assets" | "dpi" | "transparentBackground" | "includeBleed">) {
  return renderFace({ card: opts.card, face: opts.face, assets: opts.assets, dpi: opts.dpi, hideBackground: opts.transparentBackground, includeBleed: opts.includeBleed });
}

export function flatten(canvas: HTMLCanvasElement, matte: string): HTMLCanvasElement {
  const flat = document.createElement("canvas");
  flat.width = canvas.width;
  flat.height = canvas.height;
  const ctx = flat.getContext("2d")!;
  ctx.fillStyle = matte;
  ctx.fillRect(0, 0, flat.width, flat.height);
  ctx.drawImage(canvas, 0, 0);
  return flat;
}

export async function canvasToBlob(canvas: HTMLCanvasElement, format: RasterFormat, quality: number): Promise<Blob> {
  const mime = `image/${format}`;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
  if (!blob) throw new Error("Le navigateur n'a pas pu encoder l'image");
  if (blob.type !== mime) throw new Error(`Ce navigateur ne sait pas encoder le format ${format.toUpperCase()}`);
  return blob;
}

export async function exportFaceRaster(opts: RasterExportOptions): Promise<Blob> {
  let canvas = await renderFaceCanvas(opts);
  if (opts.format === "jpeg") canvas = flatten(canvas, opts.matte);
  return canvasToBlob(canvas, opts.format, opts.quality);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function safeFilename(name: string): string {
  return (name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9-_ ]+/g, "").trim().replace(/\s+/g, "-") || "carte").slice(0, 80);
}
