import { DOC_DPI } from "../document/types";

export const MM_PER_INCH = 25.4;

export function mmToDoc(mm: number): number {
  return (mm / MM_PER_INCH) * DOC_DPI;
}

export function docToMm(units: number): number {
  return (units / DOC_DPI) * MM_PER_INCH;
}

/** Facteur de rendu pour exporter à un DPI donné. */
export function pixelRatioForDpi(dpi: number): number {
  return dpi / DOC_DPI;
}

/** Dimensions en pixels d'un export, arrondies à l'entier. */
export function exportPixelSize(widthMm: number, heightMm: number, dpi: number) {
  return {
    width: Math.round((widthMm / MM_PER_INCH) * dpi),
    height: Math.round((heightMm / MM_PER_INCH) * dpi),
  };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function round(v: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}
