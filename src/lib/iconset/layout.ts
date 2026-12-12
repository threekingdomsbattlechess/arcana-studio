/**
 * Mise en page d'un texte contenant des symboles (icônes) en ligne.
 * Pure : la mesure du texte est fournie par l'appelant (canvas en navigateur, approximation en test).
 */
import { splitSymbolText } from "./codes";

export interface RichTextOptions {
  text: string;
  width: number;
  padding: number;
  fontSize: number;
  lineHeight: number;
  align: "left" | "center" | "right" | "justify";
  /** Codes disponibles */
  has: (code: string) => boolean;
  /** Largeur d'un morceau de texte sans retour à la ligne */
  measure: (s: string) => number;
  /** Taille des icônes (1 = normale) */
  symbolScale?: number;
}

export type RichItem = { kind: "text"; text: string; x: number; width: number } | { kind: "sym"; code: string; x: number; width: number };

export interface RichLine {
  items: RichItem[];
  width: number;
  /** Haut de la ligne (sans le décalage vertical) */
  y: number;
}

/** Taille d'une icône par rapport à la taille de police. */
export const SYMBOL_SCALE = 0.92;

type Piece = { kind: "text"; text: string } | { kind: "sym"; code: string };
type Word = { pieces: Piece[]; width: number };

export function layoutRichText(o: RichTextOptions): { lines: RichLine[]; height: number; symbolSize: number } {
  const size = o.fontSize * SYMBOL_SCALE * Math.min(2, Math.max(0.4, o.symbolScale ?? 1));
  const symW = size + o.fontSize * 0.08;
  const maxW = Math.max(1, o.width - 2 * o.padding);
  const lh = o.fontSize * o.lineHeight;
  const spaceW = o.measure(" ");
  const lines: RichLine[] = [];

  const paragraphs = o.text.split("\n");
  for (const para of paragraphs) {
    // Mots : suites sans espace, qui peuvent mêler texte et symboles (« {T}: »)
    const words: Word[] = [];
    let cur: Piece[] = [];
    const flush = () => {
      if (cur.length) words.push({ pieces: cur, width: cur.reduce((s, p) => s + (p.kind === "sym" ? symW : o.measure(p.text)), 0) });
      cur = [];
    };
    for (const seg of splitSymbolText(para, o.has)) {
      if (seg.kind === "sym") {
        cur.push(seg);
        continue;
      }
      const parts = seg.text.split(/( +)/);
      parts.forEach((p, i) => {
        if (i % 2 === 1) flush();
        else if (p) cur.push({ kind: "text", text: p });
      });
    }
    flush();

    let line: Word[] = [];
    let lineW = 0;
    const emit = () => {
      const items: RichItem[] = [];
      let x = 0;
      line.forEach((w, i) => {
        if (i > 0) x += spaceW;
        w.pieces.forEach((p, k) => {
          const width = p.kind === "sym" ? symW : o.measure(p.text);
          const prev = items[items.length - 1];
          if (p.kind === "text" && prev?.kind === "text") {
            // Même nœud de texte que le morceau précédent (séparé d'un espace en début de mot)
            prev.text += (k === 0 && i > 0 ? " " : "") + p.text;
            prev.width = x + width - prev.x;
          } else items.push(p.kind === "sym" ? { kind: "sym", code: p.code, x, width } : { kind: "text", text: p.text, x, width });
          x += width;
        });
      });
      lines.push({ items, width: x, y: o.padding + lines.length * lh });
      line = [];
      lineW = 0;
    };
    for (const w of words) {
      const add = line.length ? spaceW + w.width : w.width;
      if (line.length && lineW + add > maxW + 0.01) emit();
      lineW += line.length ? spaceW + w.width : w.width;
      line.push(w);
    }
    emit();
  }

  for (const l of lines) {
    const off = o.align === "center" ? (maxW - l.width) / 2 : o.align === "right" ? maxW - l.width : 0;
    for (const it of l.items) it.x += o.padding + off;
  }
  return { lines, height: lines.length * lh + 2 * o.padding, symbolSize: size };
}

/** Le texte contient-il au moins un symbole disponible ? */
export function hasInlineSymbols(text: string, symbols: Record<string, string> | undefined): boolean {
  if (!symbols || !text.includes("{")) return false;
  return splitSymbolText(text, (c) => !!symbols[c]).some((s) => s.kind === "sym");
}
