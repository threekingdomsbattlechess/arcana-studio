"use client";
/**
 * Export PDF : chaque face est intégrée en image 300 DPI (ou plus) aux dimensions exactes en mm.
 * Le contenu n'est donc pas vectoriel dans le PDF (utilisez l'export SVG pour cela).
 */
import { jsPDF } from "jspdf";

export interface PdfPage {
  /** Image PNG (data URL) de la face, à la résolution choisie */
  image: string;
  /** Dimensions physiques de l'image en mm */
  widthMm: number;
  heightMm: number;
}

/** Convertit tout de suite le rendu en PNG pour libérer le canvas (exports de nombreuses cartes). */
export function pdfPage(canvas: HTMLCanvasElement, widthMm: number, heightMm: number): PdfPage {
  const image = canvas.toDataURL("image/png");
  canvas.width = canvas.height = 0;
  return { image, widthMm, heightMm };
}

/** Une page par face, au format exact de la carte. */
export function cardsPdf(pages: PdfPage[]): Blob {
  const first = pages[0]!;
  const doc = new jsPDF({ unit: "mm", format: [first.widthMm, first.heightMm], orientation: first.widthMm > first.heightMm ? "landscape" : "portrait", compress: true });
  pages.forEach((p, i) => {
    if (i > 0) doc.addPage([p.widthMm, p.heightMm], p.widthMm > p.heightMm ? "landscape" : "portrait");
    doc.addImage(p.image, "PNG", 0, 0, p.widthMm, p.heightMm, undefined, "FAST");
  });
  return doc.output("blob");
}

export interface SheetLayout {
  cols: number;
  rows: number;
  originX: number;
  originY: number;
  perPage: number;
}

/** Disposition en grille centrée sur une feuille. */
export function sheetLayout(sheetW: number, sheetH: number, cardW: number, cardH: number, gap: number, margin: number): SheetLayout {
  const cols = Math.max(0, Math.floor((sheetW - 2 * margin + gap) / (cardW + gap)));
  const rows = Math.max(0, Math.floor((sheetH - 2 * margin + gap) / (cardH + gap)));
  const usedW = cols * cardW + Math.max(0, cols - 1) * gap;
  const usedH = rows * cardH + Math.max(0, rows - 1) * gap;
  return { cols, rows, originX: (sheetW - usedW) / 2, originY: (sheetH - usedH) / 2, perPage: cols * rows };
}

export interface SheetItem {
  front: PdfPage;
  back?: PdfPage;
  /** Nombre d'exemplaires de cette carte */
  copies: number;
}

export interface SheetOptions {
  items: SheetItem[];
  sheet: "A4" | "Letter";
  gapMm: number;
  cropMarks: boolean;
  /** Fond perdu inclus dans les images (mm) : les traits de coupe sont placés à la carte finie */
  bleedMm: number;
}

const SHEETS = { A4: [210, 297], Letter: [215.9, 279.4] } as const;

/** Répartition des exemplaires : index de carte par emplacement, découpé en feuilles. */
export function sheetSlots(copies: number[], perPage: number): number[][] {
  if (perPage <= 0) return [];
  const slots = copies.flatMap((n, i) => Array.from({ length: Math.max(0, Math.floor(n)) }, () => i));
  const sheets: number[][] = [];
  for (let k = 0; k < slots.length; k += perPage) sheets.push(slots.slice(k, k + perPage));
  return sheets;
}

/** Toutes les cartes d'une planche doivent avoir le même format (grille unique). */
export function sameSize(pages: { widthMm: number; heightMm: number }[]): boolean {
  const f = pages[0];
  return !f || pages.every((p) => Math.abs(p.widthMm - f.widthMm) < 0.01 && Math.abs(p.heightMm - f.heightMm) < 0.01);
}

/**
 * Planches imprimables : rectos sur une page, versos (colonnes en miroir pour le recto-verso, bord long) sur la suivante.
 * Plusieurs cartes différentes peuvent partager une planche si elles ont le même format.
 */
export function sheetPdf(o: SheetOptions): { blob: Blob; layout: SheetLayout; pages: number } {
  if (o.items.length === 0) throw new Error("Aucune carte à imprimer");
  if (!sameSize(o.items.map((i) => i.front))) throw new Error("Les cartes d'une planche doivent avoir le même format");
  const [SW, SH] = SHEETS[o.sheet];
  const cw = o.items[0]!.front.widthMm, ch = o.items[0]!.front.heightMm;
  const layout = sheetLayout(SW, SH, cw, ch, o.gapMm, 8);
  if (layout.perPage === 0) throw new Error("La carte est trop grande pour cette feuille");
  const doc = new jsPDF({ unit: "mm", format: o.sheet === "A4" ? "a4" : "letter", compress: true });
  const anyBack = o.items.some((i) => i.back);
  const sheets = sheetSlots(o.items.map((i) => i.copies), layout.perPage);
  if (sheets.length === 0) throw new Error("Aucun exemplaire à imprimer");
  let pages = 0;
  for (const slots of sheets) {
    for (const side of anyBack ? (["front", "back"] as const) : (["front"] as const)) {
      if (pages > 0) doc.addPage();
      pages++;
      slots.forEach((itemIndex, i) => {
        const item = o.items[itemIndex]!;
        const page = side === "front" ? item.front : item.back;
        if (!page) return;
        const r = Math.floor(i / layout.cols);
        let c = i % layout.cols;
        if (side === "back") c = layout.cols - 1 - c;
        const x = layout.originX + c * (cw + o.gapMm);
        const y = layout.originY + r * (ch + o.gapMm);
        // L'alias évite d'intégrer plusieurs fois la même image
        doc.addImage(page.image, "PNG", x, y, cw, ch, `${side}-${itemIndex}`, "FAST");
        if (o.cropMarks) drawCropMarks(doc, x + o.bleedMm, y + o.bleedMm, cw - 2 * o.bleedMm, ch - 2 * o.bleedMm);
      });
    }
  }
  return { blob: doc.output("blob"), layout, pages };
}

function drawCropMarks(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const L = 3, off = 1;
  doc.setLineWidth(0.1);
  doc.setDrawColor(0);
  for (const [cx, cy, sx, sy] of [[x, y, -1, -1], [x + w, y, 1, -1], [x, y + h, -1, 1], [x + w, y + h, 1, 1]] as const) {
    doc.line(cx + sx * off, cy, cx + sx * (off + L), cy);
    doc.line(cx, cy + sy * off, cx, cy + sy * (off + L));
  }
}
