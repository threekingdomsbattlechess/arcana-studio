"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getState, useEditor, useLayers } from "@/store/editor";
import { findLayer } from "@/lib/document/tree";
import type { TextLayer } from "@/lib/document/types";
import { canvasRegistry } from "../canvas/registry";
import { updateLayers } from "@/store/actions";
import { toCss } from "@/lib/color/color";

/** Zone de saisie HTML superposée au texte Konva pendant l'édition directe. */
export function TextEditorOverlay() {
  const editingId = useEditor((s) => s.editingTextId);
  const view = useEditor((s) => s.view);
  const layers = useLayers();
  const layer = editingId ? (findLayer(layers, editingId)?.layer as TextLayer | undefined) : undefined;
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const [value, setValue] = useState("");
  const [pos, setPos] = useState<{ x: number; y: number; rot: number; scale: number } | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    if (layer) {
      setValue(layer.text);
      cancelled.current = false;
      requestAnimationFrame(() => {
        if (document.activeElement !== ref.current) {
          ref.current?.focus();
          ref.current?.select();
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  useLayoutEffect(() => {
    if (!layer) return setPos(null);
    const node = canvasRegistry.node(layer.id);
    if (!node) return setPos(null);
    const t = node.getAbsoluteTransform();
    const p = t.point({ x: 0, y: 0 });
    const scale = node.getAbsoluteScale();
    setPos({ x: p.x, y: p.y, rot: node.getAbsoluteRotation(), scale: Math.abs(scale.y) });
  }, [layer, view]);

  if (!layer || layer.type !== "text" || !pos) return null;

  const commit = () => {
    if (!cancelled.current && value !== layer.text) {
      // Un texte encore nommé par défaut prend le nom de son contenu
      const auto = layer.name === "Texte" || layer.name === layer.text.slice(0, 40).trim();
      const name = value.split("\n")[0]!.slice(0, 40).trim();
      updateLayers([layer.id], auto && name ? { text: value, name } : { text: value }, "Modification du texte");
    }
    getState().setEditingText(null);
  };

  const color = layer.fill.kind === "solid" ? toCss(layer.fill.color) : "#111";
  return (
    <textarea
      ref={(el) => {
        // Focus dès le montage pour ne perdre aucune frappe
        if (el && ref.current !== el) {
          ref.current = el;
          el.focus();
          el.select();
        }
      }}
      data-testid="text-editor"
      aria-label="Édition du texte"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          cancelled.current = true;
          (e.target as HTMLTextAreaElement).blur();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          (e.target as HTMLTextAreaElement).blur();
        }
      }}
      spellCheck
      className="absolute z-20 resize-none overflow-hidden border border-dashed border-[var(--accent)] bg-white/70 outline-none"
      style={{
        left: pos.x,
        top: pos.y,
        width: layer.width * pos.scale,
        minHeight: layer.fontSize * layer.lineHeight * pos.scale,
        height: Math.max(layer.height, layer.fontSize * layer.lineHeight) * pos.scale + 4,
        transformOrigin: "top left",
        transform: `rotate(${pos.rot}deg) scale(${layer.flipX ? -1 : 1}, ${layer.flipY ? -1 : 1})`,
        fontFamily: layer.fontFamily,
        fontSize: layer.fontSize * pos.scale,
        fontWeight: layer.bold ? 700 : 400,
        fontStyle: layer.italic ? "italic" : "normal",
        textDecoration: layer.underline ? "underline" : "none",
        lineHeight: layer.lineHeight,
        letterSpacing: layer.letterSpacing * pos.scale,
        textAlign: layer.align,
        padding: layer.padding * pos.scale,
        color,
      }}
    />
  );
}
