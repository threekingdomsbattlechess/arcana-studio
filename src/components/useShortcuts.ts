"use client";
import { useEffect } from "react";
import { getState } from "@/store/editor";
import {
  copySelection, copyStyle, deleteSelection, duplicateSelection, groupSelection, nudgeSelection, paste, pasteStyle,
  reorderSelection, selectAll, ungroupSelection,
} from "@/store/actions";
import { saveNow } from "@/store/persistence";
import { TOOLS, openImagePicker } from "./panels/ToolPanel";
import { fitCurrentView, isTyping, zoomAroundCenter } from "./workspace/Workspace";

/** Raccourcis clavier globaux de l'éditeur. */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = getState();
      if (!st.history || st.dialog || isTyping(e) || st.editingTextId) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const run = (fn: () => void) => {
        e.preventDefault();
        fn();
      };
      if (mod) {
        if (k === "z" && !e.shiftKey) return run(st.undo);
        if ((k === "z" && e.shiftKey) || k === "y") return run(st.redo);
        if (k === "s" && e.shiftKey) return run(() => st.openDialog("saveAs"));
        if (k === "s") return run(() => void saveNow({ manual: true }));
        if (k === "o") return run(() => st.openDialog("open"));
        if (k === "e") return run(() => st.openDialog("export"));
        if (k === "n" && e.altKey) return run(() => st.openDialog("new"));
        if (k === "c" && e.altKey) return run(copyStyle);
        if (k === "v" && e.altKey) return run(pasteStyle);
        if (k === "c") return run(() => copySelection(false));
        if (k === "x") return run(() => copySelection(true));
        if (k === "v") return run(paste);
        if (k === "d") return run(() => duplicateSelection());
        if (k === "g" && e.shiftKey) return run(ungroupSelection);
        if (k === "g") return run(groupSelection);
        if (k === "a") return run(selectAll);
        if (e.key === "]" || e.code === "BracketRight") return run(() => reorderSelection(e.shiftKey ? "front" : "forward"));
        if (e.key === "[" || e.code === "BracketLeft") return run(() => reorderSelection(e.shiftKey ? "back" : "backward"));
        if (k === "0") return run(fitCurrentView);
        if (k === "1") return run(() => zoomAroundCenter(1));
        return;
      }
      if (e.altKey) return;
      if (e.key === "Delete" || e.key === "Backspace") return run(deleteSelection);
      if (e.key === "Escape") return run(() => { st.setSelection([]); st.setTool("select"); });
      if (e.key.startsWith("Arrow")) {
        const step = e.shiftKey ? 10 : 1;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (d && st.selectedIds.length) return run(() => nudgeSelection(d[0]!, d[1]!));
        return;
      }
      if (e.key === "+" || e.key === "=") return run(() => zoomAroundCenter(st.view.zoom * 1.25));
      if (e.key === "-") return run(() => zoomAroundCenter(st.view.zoom / 1.25));
      if (e.key === "?") return run(() => st.openDialog("shortcuts"));
      if (k === "i") return run(openImagePicker);
      const tool = TOOLS.find((t) => t.key.toLowerCase() === k);
      if (tool) return run(() => st.setTool(tool.id));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
