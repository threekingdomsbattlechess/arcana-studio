"use client";
import { Minus, Plus, Maximize, Grid3x3, Ruler as RulerIcon, Frame } from "lucide-react";
import { useEditor } from "@/store/editor";
import { useSettings } from "@/store/settings";
import { IconButton } from "../ui/primitives";
import { fitCurrentView, zoomAroundCenter } from "./Workspace";

const PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

export function ZoomControls() {
  const zoom = useEditor((s) => s.view.zoom);
  const s = useSettings();
  return (
    <div className="absolute right-3 bottom-3 z-10 flex items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--panel)]/95 p-1 shadow-lg">
      <IconButton label="Grille" active={s.showGrid} onClick={() => s.toggle("showGrid")}><Grid3x3 size={15} /></IconButton>
      <IconButton label="Règles" active={s.showRulers} onClick={() => s.toggle("showRulers")}><RulerIcon size={15} /></IconButton>
      <IconButton label="Marges d'impression" active={s.showMargins} onClick={() => s.toggle("showMargins")}><Frame size={15} /></IconButton>
      <span className="mx-1 h-5 w-px bg-[var(--border)]" />
      <IconButton label="Zoom arrière" shortcut="-" onClick={() => zoomAroundCenter(zoom / 1.25)}><Minus size={15} /></IconButton>
      <select aria-label="Niveau de zoom" data-testid="zoom-select" className="h-7 rounded bg-transparent px-1 text-xs tabular-nums" value="" onChange={(e) => e.target.value === "fit" ? fitCurrentView() : zoomAroundCenter(parseFloat(e.target.value))}>
        <option value="" hidden>{Math.round(zoom * 100)} %</option>
        {PRESETS.map((p) => <option key={p} value={p}>{p * 100} %</option>)}
        <option value="fit">Ajuster à l&apos;écran</option>
      </select>
      <IconButton label="Zoom avant" shortcut="+" onClick={() => zoomAroundCenter(zoom * 1.25)}><Plus size={15} /></IconButton>
      <IconButton label="Ajuster à l'écran" shortcut="Ctrl+0" onClick={fitCurrentView}><Maximize size={15} /></IconButton>
    </div>
  );
}
