"use client";
import type { TextLayer } from "@/lib/document/types";
import { layoutRichText } from "@/lib/iconset/layout";
import { fontStyleOf } from "./measure";

let ctx: CanvasRenderingContext2D | null = null;

/** Mesure de texte identique à celle de Konva (police + espacement des lettres). */
export function textMeasurer(l: Pick<TextLayer, "bold" | "italic" | "fontFamily" | "fontSize" | "letterSpacing">): (s: string) => number {
  ctx ??= document.createElement("canvas").getContext("2d");
  const font = `${fontStyleOf(l)} ${l.fontSize}px ${l.fontFamily}`;
  return (s: string) => {
    if (!ctx) return s.length * l.fontSize * 0.5;
    ctx.font = font;
    return ctx.measureText(s).width + l.letterSpacing * [...s].length;
  };
}

/** Mise en page d'un texte à icônes en ligne. */
export function richLayout(l: TextLayer) {
  const symbols = l.symbols ?? {};
  return layoutRichText({
    text: l.text,
    width: l.width,
    padding: l.padding,
    fontSize: l.fontSize,
    lineHeight: l.lineHeight,
    align: l.align,
    has: (c) => !!symbols[c],
    measure: textMeasurer(l),
    symbolScale: l.symbolScale,
  });
}
