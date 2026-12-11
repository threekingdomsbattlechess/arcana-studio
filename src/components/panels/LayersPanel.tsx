"use client";
import { useState } from "react";
import { ChevronRight, Eye, EyeOff, Lock, Unlock, Folder, Square, Circle, Hexagon, Star, Spline, Type, Image as ImageIcon, Copy, Trash2, Group, Ungroup, SquareDashed } from "lucide-react";
import { createMaskFromSelection } from "@/store/library-actions";
import { getState, useEditor, useLayers } from "@/store/editor";
import type { Id, Layer } from "@/lib/document/types";
import { findLayer, isDescendantOf } from "@/lib/document/tree";
import { deleteSelection, duplicateSelection, groupSelection, moveLayerTo, renameLayer, toggleLayerFlag, ungroupSelection } from "@/store/actions";
import { cx, IconButton } from "../ui/primitives";

const ICONS: Record<Layer["type"], typeof Square> = {
  rect: Square, ellipse: Circle, polygon: Hexagon, star: Star, path: Spline, text: Type, image: ImageIcon, group: Folder,
};

type DropPos = "before" | "after" | "inside";

/** Liste hiérarchique des calques (le haut de la liste = premier plan). */
export function LayersPanel() {
  const layers = useLayers();
  const selected = useEditor((s) => s.selectedIds);
  const [dragId, setDragId] = useState<Id | null>(null);
  const [drop, setDrop] = useState<{ id: Id; pos: DropPos } | null>(null);

  const onDrop = () => {
    if (!dragId || !drop || dragId === drop.id) return;
    if (isDescendantOf(layers, drop.id, dragId)) return;
    const target = findLayer(layers, drop.id);
    if (!target) return;
    if (drop.pos === "inside" && target.layer.type === "group") {
      moveLayerTo(dragId, target.layer.id, target.layer.children.length);
    } else {
      // La liste est inversée : « avant » (au-dessus) = indice supérieur
      const src = findLayer(layers, dragId)!;
      const sameParent = (src.parent?.id ?? null) === (target.parent?.id ?? null);
      let index = drop.pos === "before" ? target.index + 1 : target.index;
      if (sameParent && src.index < index) index -= 1;
      moveLayerTo(dragId, target.parent?.id ?? null, index);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="layers-panel">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-2 py-1.5">
        <h2 className="text-xs font-semibold">Calques</h2>
        <div className="flex">
          <IconButton label="Grouper" shortcut="Ctrl+G" disabled={!selected.length} onClick={groupSelection}><Group size={14} /></IconButton>
          <IconButton label="Dissocier" shortcut="Ctrl+Maj+G" disabled={!selected.length} onClick={ungroupSelection}><Ungroup size={14} /></IconButton>
          <IconButton label="Créer un masque (forme du dessus)" disabled={selected.length < 2} onClick={createMaskFromSelection}><SquareDashed size={14} /></IconButton>
          <IconButton label="Dupliquer" shortcut="Ctrl+D" disabled={!selected.length} onClick={() => duplicateSelection()}><Copy size={14} /></IconButton>
          <IconButton label="Supprimer" shortcut="Suppr" disabled={!selected.length} onClick={deleteSelection}><Trash2 size={14} /></IconButton>
        </div>
      </div>
      <ul role="tree" aria-label="Calques" className="scroll-thin min-h-0 flex-1 overflow-y-auto py-1" onDragEnd={() => { setDragId(null); setDrop(null); }}>
        {layers.length === 0 && <li className="px-3 py-4 text-xs text-[var(--muted)]">Aucun calque. Utilisez les outils à gauche pour ajouter des formes, du texte ou des images.</li>}
        {[...layers].reverse().map((l) => (
          <LayerRow key={l.id} layer={l} depth={0} selected={selected} dragId={dragId} drop={drop} setDragId={setDragId} setDrop={setDrop} onDrop={onDrop} />
        ))}
      </ul>
    </div>
  );
}

interface RowProps {
  layer: Layer;
  depth: number;
  selected: Id[];
  dragId: Id | null;
  drop: { id: Id; pos: DropPos } | null;
  setDragId: (id: Id | null) => void;
  setDrop: (d: { id: Id; pos: DropPos } | null) => void;
  onDrop: () => void;
}

function LayerRow({ layer, depth, selected, dragId, drop, setDragId, setDrop, onDrop }: RowProps) {
  const [editing, setEditing] = useState(false);
  const Icon = ICONS[layer.type];
  const isSel = selected.includes(layer.id);
  const isGroup = layer.type === "group";
  const expanded = isGroup && layer.expanded;
  const st = getState;
  return (
    <li role="treeitem" aria-selected={isSel} aria-expanded={isGroup ? expanded : undefined}>
      <div
        data-testid={`layer-row-${layer.name}`}
        draggable={!editing}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", layer.id);
          setDragId(layer.id);
        }}
        onDragOver={(e) => {
          if (!dragId) return;
          e.preventDefault();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const rel = (e.clientY - r.top) / r.height;
          const pos: DropPos = isGroup && rel > 0.3 && rel < 0.7 ? "inside" : rel < 0.5 ? "before" : "after";
          setDrop({ id: layer.id, pos });
        }}
        onDrop={(e) => {
          e.preventDefault();
          onDrop();
          setDragId(null);
          setDrop(null);
        }}
        onClick={(e) => {
          const s = st();
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            s.setSelection(isSel ? s.selectedIds.filter((x) => x !== layer.id) : [...s.selectedIds, layer.id]);
          } else s.setSelection([layer.id]);
        }}
        className={cx(
          "group relative flex h-7 cursor-pointer items-center gap-1 pr-1 text-xs select-none",
          isSel ? "bg-[var(--accent)]/25" : "hover:bg-[var(--panel-3)]",
          !layer.visible && "opacity-50",
          dragId === layer.id && "opacity-40",
          drop?.id === layer.id && drop.pos === "inside" && "outline outline-1 outline-[var(--accent)]",
        )}
        style={{ paddingLeft: 6 + depth * 14 }}
      >
        {drop?.id === layer.id && drop.pos !== "inside" && <span className={cx("pointer-events-none absolute right-0 left-0 h-0.5 bg-[var(--accent)]", drop.pos === "before" ? "top-0" : "bottom-0")} />}
        {isGroup ? (
          <button type="button" aria-label={expanded ? "Replier" : "Déplier"} className="flex h-5 w-4 items-center justify-center" onClick={(e) => {
            e.stopPropagation();
            st().dispatch([{ type: "set_property", targetId: layer.id, property: "expanded", value: !expanded }], expanded ? "Replier le groupe" : "Déplier le groupe");
          }}>
            <ChevronRight size={12} className={cx("transition-transform", expanded && "rotate-90")} />
          </button>
        ) : (
          <span className="w-4" />
        )}
        <Icon size={13} className="shrink-0 text-[var(--muted)]" />
        {editing ? (
          <input
            autoFocus
            aria-label="Renommer le calque"
            defaultValue={layer.name}
            className="h-5 min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--panel-2)] px-1 text-xs"
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              renameLayer(layer.id, e.target.value);
              setEditing(false);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setEditing(false);
            }}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate" onDoubleClick={() => setEditing(true)} title="Double-cliquez pour renommer">
            {layer.name}
          </span>
        )}
        <button type="button" aria-label={layer.locked ? `Déverrouiller ${layer.name}` : `Verrouiller ${layer.name}`} className={cx("flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--panel-3)]", !layer.locked && "opacity-0 group-hover:opacity-60")} onClick={(e) => { e.stopPropagation(); toggleLayerFlag(layer.id, "locked"); }}>
          {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
        </button>
        <button type="button" aria-label={layer.visible ? `Masquer ${layer.name}` : `Afficher ${layer.name}`} className="flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--panel-3)]" onClick={(e) => { e.stopPropagation(); toggleLayerFlag(layer.id, "visible"); }}>
          {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
        </button>
      </div>
      {isGroup && expanded && (
        <ul role="group">
          {[...layer.children].reverse().map((c) => (
            <LayerRow key={c.id} layer={c} depth={depth + 1} selected={selected} dragId={dragId} drop={drop} setDragId={setDragId} setDrop={setDrop} onDrop={onDrop} />
          ))}
        </ul>
      )}
    </li>
  );
}
