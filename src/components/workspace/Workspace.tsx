"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { getState, useCard, useEditor } from "@/store/editor";
import { useSettings } from "@/store/settings";
import { mmToDoc } from "@/lib/geometry/units";
import { newId } from "@/lib/document/ids";
import { importImageFiles } from "@/store/actions";
import { Ruler, RULER_SIZE } from "./Ruler";
import { TextEditorOverlay } from "./TextEditorOverlay";
import { ZoomControls } from "./ZoomControls";
import { FaceBar } from "./FaceBar";

const CardStage = dynamic(() => import("../canvas/CardStage"), { ssr: false });

/** Ajuste la vue pour afficher toute la carte. */
export function fitView(containerW: number, containerH: number) {
  const card = getState().activeCardId ? getState().history?.entries[getState().history!.pointer]?.project.cards.find((c) => c.id === getState().activeCardId) : null;
  if (!card || containerW <= 0 || containerH <= 0) return;
  const W = mmToDoc(card.widthMm);
  const H = mmToDoc(card.heightMm);
  const zoom = Math.min(8, Math.max(0.1, Math.min((containerW - 80) / W, (containerH - 80) / H)));
  getState().setView({ zoom, x: (containerW - W * zoom) / 2, y: (containerH - H * zoom) / 2 });
}

let lastSize = { w: 0, h: 0 };
export function fitCurrentView() {
  fitView(lastSize.w, lastSize.h);
}
export function zoomAroundCenter(zoom: number) {
  const { view } = getState();
  const z = Math.min(8, Math.max(0.1, zoom));
  const cx = lastSize.w / 2;
  const cy = lastSize.h / 2;
  const px = (cx - view.x) / view.zoom;
  const py = (cy - view.y) / view.zoom;
  getState().setView({ zoom: z, x: cx - px * z, y: cy - py * z });
}

export function Workspace() {
  const card = useCard();
  const view = useEditor((s) => s.view);
  const theme = useSettings((s) => s.theme);
  const showRulers = useSettings((s) => s.showRulers);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [spaceDown, setSpaceDown] = useState(false);
  const [pendingGuide, setPendingGuide] = useState<{ orientation: "horizontal" | "vertical"; position: number | null } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fittedFor = useRef<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.floor(r.width), h: Math.floor(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [showRulers]);

  useEffect(() => {
    const prev = lastSize;
    lastSize = size;
    if (card && size.w > 0 && fittedFor.current !== card.id) {
      fittedFor.current = card.id;
      fitView(size.w, size.h);
    } else if (prev.w > 0 && size.w > 0 && (prev.w !== size.w || prev.h !== size.h)) {
      // Redimensionnement de la fenêtre : on garde la carte au même endroit relatif
      const v = getState().view;
      getState().setView({ x: v.x + (size.w - prev.w) / 2, y: v.y + (size.h - prev.h) / 2 });
    }
  }, [card, size]);

  // Barre d'espace : déplacement temporaire de la vue
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTyping(e)) {
        e.preventDefault();
        setSpaceDown(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Création d'un repère en glissant depuis une règle
  const toCardCoord = useCallback(
    (clientX: number, clientY: number, orientation: "horizontal" | "vertical") => {
      const r = containerRef.current?.getBoundingClientRect();
      if (!r) return null;
      const x = clientX - r.left;
      const y = clientY - r.top;
      const inside = x >= 0 && y >= 0 && x <= r.width && y <= r.height;
      const pos = orientation === "horizontal" ? (y - view.y) / view.zoom : (x - view.x) / view.zoom;
      return { pos, inside };
    },
    [view],
  );

  useEffect(() => {
    if (!pendingGuide) return;
    const move = (e: MouseEvent) => {
      const c = toCardCoord(e.clientX, e.clientY, pendingGuide.orientation);
      setPendingGuide((g) => (g ? { ...g, position: c?.inside ? c.pos : null } : g));
    };
    const up = (e: MouseEvent) => {
      const c = toCardCoord(e.clientX, e.clientY, pendingGuide.orientation);
      if (c?.inside) {
        getState().dispatch([{ type: "add_guide", guide: { id: newId("gd"), orientation: pendingGuide.orientation, position: c.pos } }], "Ajout d'un repère");
      }
      setPendingGuide(null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [pendingGuide, toCardCoord]);

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--workspace)]">
      <FaceBar />
      {showRulers && (
        <div className="flex shrink-0" style={{ height: RULER_SIZE }}>
          <div style={{ width: RULER_SIZE }} className="shrink-0 bg-[var(--panel)]" />
          <Ruler orientation="horizontal" length={size.w} offset={view.x} zoom={view.zoom} theme={theme} onStartGuide={(o) => setPendingGuide({ orientation: o === "horizontal" ? "horizontal" : "vertical", position: null })} />
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        {showRulers && (
          <div className="shrink-0" style={{ width: RULER_SIZE }}>
            <Ruler orientation="vertical" length={size.h} offset={view.y} zoom={view.zoom} theme={theme} onStartGuide={() => setPendingGuide({ orientation: "vertical", position: null })} />
          </div>
        )}
        <div
          ref={containerRef}
          data-testid="workspace"
          className={`relative min-h-0 min-w-0 flex-1 overflow-hidden ${dragOver ? "outline-2 outline-dashed outline-[var(--accent)]" : ""}`}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const files = [...e.dataTransfer.files];
            if (!files.length) return;
            const r = containerRef.current!.getBoundingClientRect();
            const at = { x: (e.clientX - r.left - view.x) / view.zoom, y: (e.clientY - r.top - view.y) / view.zoom };
            void importImageFiles(files, at);
          }}
        >
          {size.w > 0 && card && (
            <CardStage
              width={size.w}
              height={size.h}
              spaceDown={spaceDown}
              previewGuide={pendingGuide && pendingGuide.position !== null ? { orientation: pendingGuide.orientation, position: pendingGuide.position } : null}
            />
          )}
          <TextEditorOverlay />
          <ZoomControls />
        </div>
      </div>
    </div>
  );
}

export function isTyping(e: Event): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  const tag = t.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable;
}
