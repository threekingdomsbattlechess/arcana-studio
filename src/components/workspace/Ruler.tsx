"use client";
import { useEffect, useRef } from "react";
import { DOC_DPI } from "@/lib/document/types";

export const RULER_SIZE = 20;

interface Props {
  orientation: "horizontal" | "vertical";
  length: number;
  /** Décalage écran de l'origine de la carte */
  offset: number;
  zoom: number;
  theme: "dark" | "light";
  onStartGuide: (orientation: "horizontal" | "vertical") => void;
}

/** Règle graduée en millimètres. Glisser depuis la règle crée un repère. */
export function Ruler({ orientation, length, offset, zoom, theme, onStartGuide }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const horiz = orientation === "horizontal";
    const w = horiz ? length : RULER_SIZE;
    const h = horiz ? RULER_SIZE : length;
    c.width = Math.max(1, w * dpr);
    c.height = Math.max(1, h * dpr);
    c.style.width = `${w}px`;
    c.style.height = `${h}px`;
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    const fg = theme === "dark" ? "#8B8BA3" : "#6B6B80";
    ctx.fillStyle = theme === "dark" ? "#17171F" : "#F1F1F6";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.fillStyle = fg;
    ctx.font = "9px system-ui, sans-serif";
    ctx.lineWidth = 1;
    const pxPerMm = (DOC_DPI / 25.4) * zoom;
    // Pas des graduations adapté au zoom
    const steps = [1, 2, 5, 10, 20, 50, 100];
    const minor = steps.find((s) => s * pxPerMm >= 6) ?? 100;
    const major = minor * (minor === 1 || minor === 10 || minor === 100 ? 10 : 5);
    const startMm = Math.floor(-offset / pxPerMm / minor) * minor;
    const endMm = (length - offset) / pxPerMm;
    ctx.beginPath();
    for (let mm = startMm; mm <= endMm; mm += minor) {
      const pos = Math.round(offset + mm * pxPerMm) + 0.5;
      const isMajor = Math.abs(mm % major) < 1e-6;
      const len = isMajor ? RULER_SIZE : RULER_SIZE * 0.35;
      if (horiz) {
        ctx.moveTo(pos, RULER_SIZE);
        ctx.lineTo(pos, RULER_SIZE - len);
      } else {
        ctx.moveTo(RULER_SIZE, pos);
        ctx.lineTo(RULER_SIZE - len, pos);
      }
      if (isMajor) {
        const label = String(Math.round(mm));
        if (horiz) ctx.fillText(label, pos + 2, 9);
        else {
          ctx.save();
          ctx.translate(9, pos + 2);
          ctx.rotate(Math.PI / 2);
          ctx.fillText(label, 0, 0);
          ctx.restore();
        }
      }
    }
    ctx.stroke();
  }, [orientation, length, offset, zoom, theme]);

  return (
    <canvas
      ref={ref}
      className={orientation === "horizontal" ? "cursor-ns-resize" : "cursor-ew-resize"}
      title="Glissez vers la carte pour créer un repère"
      aria-label={orientation === "horizontal" ? "Règle horizontale (mm)" : "Règle verticale (mm)"}
      onMouseDown={(e) => {
        e.preventDefault();
        onStartGuide(orientation);
      }}
    />
  );
}
