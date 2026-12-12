"use client";
import Konva from "konva";
import type { TextLayer } from "@/lib/document/types";
import { hasInlineSymbols } from "@/lib/iconset/layout";
import { richLayout } from "./richText";

let probe: Konva.Text | null = null;

export function fontStyleOf(l: Pick<TextLayer, "bold" | "italic">): string {
  return [l.italic ? "italic" : "", l.bold ? "bold" : ""].filter(Boolean).join(" ") || "normal";
}

/** Hauteur réelle d'un texte (pour l'ajustement automatique). */
export function measureTextHeight(l: TextLayer): number {
  if (typeof window === "undefined") return l.height;
  if (hasInlineSymbols(l.text, l.symbols)) return Math.max(1, richLayout(l).height);
  probe ??= new Konva.Text({});
  probe.setAttrs({
    text: l.text || " ",
    width: l.width,
    height: undefined,
    fontFamily: l.fontFamily,
    fontSize: l.fontSize,
    fontStyle: fontStyleOf(l),
    lineHeight: l.lineHeight,
    letterSpacing: l.letterSpacing,
    padding: l.padding,
    wrap: "word",
  });
  return Math.max(1, probe.height());
}
