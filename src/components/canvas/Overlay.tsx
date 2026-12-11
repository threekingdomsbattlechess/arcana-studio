"use client";
import { Group, Line, Rect } from "react-konva";
import type Konva from "konva";
import type { Guide } from "@/lib/document/types";
import { mmToDoc } from "@/lib/geometry/units";

export interface DraftShape {
  kind: "box" | "ellipse" | "line" | "pen";
  x: number;
  y: number;
  width: number;
  height: number;
  points?: number[];
}

interface Props {
  W: number;
  H: number;
  zoom: number;
  showGrid: boolean;
  gridMm: number;
  showMargins: boolean;
  bleedMm: number;
  safeMarginMm: number;
  showGuides: boolean;
  guides: Guide[];
  snapLines: { orientation: "vertical" | "horizontal"; position: number }[];
  marquee: { x: number; y: number; width: number; height: number } | null;
  draft: DraftShape | null;
  previewGuide: { orientation: "horizontal" | "vertical"; position: number } | null;
  onGuideMoved: (id: string, position: number, removed: boolean) => void;
  onGuideRemove: (id: string) => void;
  guidesInteractive: boolean;
}

const ACCENT = "#7C5CFF";
const GUIDE = "#00B8D9";

/** Éléments d'aide à l'édition : jamais exportés (hors de la racine de la carte). */
export function Overlay(p: Props) {
  const hair = 1 / p.zoom;
  const big = 100000;
  const grid: React.ReactNode[] = [];
  if (p.showGrid && p.gridMm > 0) {
    const step = mmToDoc(p.gridMm);
    for (let x = step, i = 0; x < p.W; x += step, i++) {
      grid.push(<Line key={`gx${i}`} points={[x, 0, x, p.H]} stroke="rgba(124,92,255,0.25)" strokeWidth={hair} listening={false} />);
    }
    for (let y = step, i = 0; y < p.H; y += step, i++) {
      grid.push(<Line key={`gy${i}`} points={[0, y, p.W, y]} stroke="rgba(124,92,255,0.25)" strokeWidth={hair} listening={false} />);
    }
  }
  const safe = mmToDoc(p.safeMarginMm);
  const bleed = mmToDoc(p.bleedMm);
  return (
    <>
      <Group listening={false}>{grid}</Group>
      {p.showMargins && (
        <Group listening={false}>
          {safe > 0 && (
            <Rect x={safe} y={safe} width={p.W - safe * 2} height={p.H - safe * 2} stroke="#22C55E" strokeWidth={hair} dash={[6 * hair, 4 * hair]} />
          )}
          {bleed > 0 && (
            <Rect x={-bleed} y={-bleed} width={p.W + bleed * 2} height={p.H + bleed * 2} stroke="#EF4444" strokeWidth={hair} dash={[6 * hair, 4 * hair]} />
          )}
        </Group>
      )}
      {p.showGuides &&
        p.guides.map((g) => (
          <Line
            key={g.id}
            name="guide"
            x={g.orientation === "vertical" ? g.position : 0}
            y={g.orientation === "horizontal" ? g.position : 0}
            points={g.orientation === "vertical" ? [0, -big, 0, big] : [-big, 0, big, 0]}
            stroke={GUIDE}
            strokeWidth={hair}
            hitStrokeWidth={8 * hair}
            listening={p.guidesInteractive}
            draggable={p.guidesInteractive}
            dragBoundFunc={function (this: Konva.Node, pos) {
              const abs = this.absolutePosition();
              return g.orientation === "vertical" ? { x: pos.x, y: abs.y } : { x: abs.x, y: pos.y };
            }}
            onMouseEnter={(e) => {
              const c = e.target.getStage()?.container();
              if (c) c.style.cursor = g.orientation === "vertical" ? "ew-resize" : "ns-resize";
            }}
            onMouseLeave={(e) => {
              const c = e.target.getStage()?.container();
              if (c) c.style.cursor = "";
            }}
            onDragEnd={(e) => {
              const stage = e.target.getStage();
              const ptr = stage?.getPointerPosition();
              const removed = !!ptr && (g.orientation === "vertical" ? ptr.x < 2 : ptr.y < 2);
              p.onGuideMoved(g.id, g.orientation === "vertical" ? e.target.x() : e.target.y(), removed);
            }}
            onDblClick={() => p.onGuideRemove(g.id)}
          />
        ))}
      {p.previewGuide && (
        <Line
          listening={false}
          x={p.previewGuide.orientation === "vertical" ? p.previewGuide.position : 0}
          y={p.previewGuide.orientation === "horizontal" ? p.previewGuide.position : 0}
          points={p.previewGuide.orientation === "vertical" ? [0, -big, 0, big] : [-big, 0, big, 0]}
          stroke={GUIDE}
          strokeWidth={hair}
          dash={[4 * hair, 4 * hair]}
        />
      )}
      {p.snapLines.map((l, i) => (
        <Line
          key={`s${i}`}
          listening={false}
          points={l.orientation === "vertical" ? [l.position, -big, l.position, big] : [-big, l.position, big, l.position]}
          stroke="#FF3D9A"
          strokeWidth={hair}
        />
      ))}
      {p.marquee && (
        <Rect listening={false} {...p.marquee} fill="rgba(124,92,255,0.12)" stroke={ACCENT} strokeWidth={hair} />
      )}
      {p.draft && p.draft.kind === "box" && (
        <Rect listening={false} {...p.draft} stroke={ACCENT} strokeWidth={hair * 1.5} dash={[4 * hair, 3 * hair]} />
      )}
      {p.draft && p.draft.kind === "ellipse" && (
        <Rect listening={false} {...p.draft} stroke={ACCENT} strokeWidth={hair * 1.5} dash={[4 * hair, 3 * hair]} cornerRadius={Math.min(Math.abs(p.draft.width), Math.abs(p.draft.height)) / 2} />
      )}
      {p.draft && (p.draft.kind === "line" || p.draft.kind === "pen") && p.draft.points && (
        <Line listening={false} points={p.draft.points} stroke={ACCENT} strokeWidth={hair * 2} lineCap="round" lineJoin="round" tension={p.draft.kind === "pen" ? 0.4 : 0} />
      )}
    </>
  );
}
