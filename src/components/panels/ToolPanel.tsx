"use client";
import { useEffect, useRef, useState } from "react";
import { MousePointer2, Hand, Type, Square, Circle, Hexagon, Star, Minus, PenTool, ImagePlus, LayoutPanelTop, Shapes } from "lucide-react";
import { ZONE_PRESETS, addZone } from "@/store/library-actions";
import { useEditor, type ToolId } from "@/store/editor";
import { importImageFiles } from "@/store/actions";
import { ACCEPT_ATTR } from "@/lib/assets/import";
import { IconButton } from "../ui/primitives";

export const TOOLS: { id: ToolId; label: string; key: string; icon: typeof Square }[] = [
  { id: "select", label: "Sélection et déplacement", key: "V", icon: MousePointer2 },
  { id: "hand", label: "Main (déplacer la vue)", key: "H", icon: Hand },
  { id: "text", label: "Texte", key: "T", icon: Type },
  { id: "rect", label: "Rectangle", key: "R", icon: Square },
  { id: "ellipse", label: "Ellipse", key: "E", icon: Circle },
  { id: "polygon", label: "Polygone", key: "Y", icon: Hexagon },
  { id: "star", label: "Étoile", key: "S", icon: Star },
  { id: "line", label: "Ligne", key: "L", icon: Minus },
  { id: "pen", label: "Tracé libre (vectoriel)", key: "P", icon: PenTool },
];

function ZoneMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <IconButton label="Ajouter une zone de cadre" active={open} onClick={() => setOpen(!open)} data-testid="tool-zones">
        <LayoutPanelTop size={17} />
      </IconButton>
      {open && (
        <div role="menu" className="absolute top-0 left-10 z-30 w-56 rounded-lg border border-[var(--border)] bg-[var(--panel)] p-1 shadow-xl">
          <div className="px-2 py-1 text-[10px] text-[var(--muted)] uppercase">Zones de cadre (facultatives)</div>
          {ZONE_PRESETS.map((z) => (
            <button key={z.role} type="button" role="menuitem" data-testid={`zone-${z.role}`} className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--panel-3)]" onClick={() => { addZone(z.role); setOpen(false); }}>
              {z.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function openImagePicker() {
  document.getElementById("arcana-image-input")?.click();
}

/** Barre d'outils verticale. */
export function ToolPanel() {
  const tool = useEditor((s) => s.tool);
  const setTool = useEditor((s) => s.setTool);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <nav aria-label="Outils" className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-[var(--border)] bg-[var(--panel)] py-2">
      {TOOLS.map((t) => (
        <IconButton key={t.id} label={t.label} shortcut={t.key} active={tool === t.id} onClick={() => setTool(t.id)} data-testid={`tool-${t.id}`}>
          <t.icon size={17} />
        </IconButton>
      ))}
      <div className="my-1 h-px w-6 bg-[var(--border)]" />
      <ZoneMenu />
      <IconButton label="Bibliothèque de formes" onClick={() => useEditor.getState().openDialog("shapes")} data-testid="tool-shapes">
        <Shapes size={17} />
      </IconButton>
      <IconButton label="Importer une image (PNG, JPEG, WebP, SVG)" shortcut="I" onClick={() => inputRef.current?.click()} data-testid="tool-image">
        <ImagePlus size={17} />
      </IconButton>
      <input
        id="arcana-image-input"
        data-testid="image-input"
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          if (files.length) void importImageFiles(files);
          e.target.value = "";
        }}
      />
    </nav>
  );
}
