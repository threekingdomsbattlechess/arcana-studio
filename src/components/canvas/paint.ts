import type { Paint, Shadow, Stroke } from "@/lib/document/types";
import { toCss } from "@/lib/color/color";

export interface LocalBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Propriétés Konva de remplissage pour une peinture, dans le repère local de la forme. */
export function fillProps(paint: Paint, box: LocalBox): Record<string, unknown> {
  switch (paint.kind) {
    case "none":
      return { fillEnabled: false, fill: undefined };
    case "solid":
      return { fillEnabled: true, fill: toCss(paint.color), fillPriority: "color" };
    case "linear": {
      const a = (paint.angle * Math.PI) / 180;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const half = (Math.abs(box.width * dx) + Math.abs(box.height * dy)) / 2;
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      return {
        fillEnabled: true,
        fillPriority: "linear-gradient",
        fillLinearGradientStartPoint: { x: cx - dx * half, y: cy - dy * half },
        fillLinearGradientEndPoint: { x: cx + dx * half, y: cy + dy * half },
        fillLinearGradientColorStops: stops(paint.stops),
      };
    }
    case "radial": {
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      return {
        fillEnabled: true,
        fillPriority: "radial-gradient",
        fillRadialGradientStartPoint: { x: cx, y: cy },
        fillRadialGradientEndPoint: { x: cx, y: cy },
        fillRadialGradientStartRadius: 0,
        fillRadialGradientEndRadius: Math.max(box.width, box.height) / 2,
        fillRadialGradientColorStops: stops(paint.stops),
      };
    }
  }
}

function stops(s: { offset: number; color: string }[]): (string | number)[] {
  return [...s].sort((a, b) => a.offset - b.offset).flatMap((st) => [st.offset, toCss(st.color)]);
}

export function strokeProps(stroke: Stroke): Record<string, unknown> {
  if (!stroke.enabled || stroke.width <= 0) return { strokeEnabled: false, strokeWidth: 0 };
  return {
    strokeEnabled: true,
    stroke: toCss(stroke.color),
    strokeWidth: stroke.width,
    dash: stroke.dash.length ? stroke.dash : undefined,
    dashEnabled: stroke.dash.length > 0,
  };
}

export function shadowProps(shadow: Shadow): Record<string, unknown> {
  if (!shadow.enabled) return { shadowEnabled: false };
  return {
    shadowEnabled: true,
    shadowColor: toCss(shadow.color),
    shadowBlur: shadow.blur,
    shadowOffsetX: shadow.offsetX,
    shadowOffsetY: shadow.offsetY,
    shadowOpacity: shadow.opacity,
    shadowForStrokeEnabled: true,
  };
}
