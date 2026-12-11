"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Konva from "konva";
import { Group, Layer as KLayer, Rect, Stage, Transformer } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { getState, useCard, useEditor, useFace } from "@/store/editor";
import { useSettings } from "@/store/settings";
import { mmToDoc } from "@/lib/geometry/units";
import { findLayer, isEffectivelyLocked, isEffectivelyVisible } from "@/lib/document/tree";
import type { Id, Layer } from "@/lib/document/types";
import { newId } from "@/lib/document/ids";
import { createPath } from "@/lib/document/factory";
import { addLayer, createShapeLayer, updateLayers, type ShapeKind } from "@/store/actions";
import { FaceContent, RenderContext } from "./FaceContent";
import { Overlay, type DraftShape } from "./Overlay";
import { canvasRegistry } from "./registry";
import { gridTargets, intersects, snapBox, unionBoxes, type Box } from "./snapping";
import { normalizePath, thinPoints } from "./shapes";

export interface CardStageProps {
  width: number;
  height: number;
  spaceDown: boolean;
  previewGuide: { orientation: "horizontal" | "vertical"; position: number } | null;
}

type Interaction =
  | { mode: "none" }
  | { mode: "pan"; start: { x: number; y: number }; view: { x: number; y: number } }
  | { mode: "marquee"; start: { x: number; y: number }; additive: boolean }
  | {
      mode: "drag";
      start: { x: number; y: number };
      moved: boolean;
      items: { id: Id; node: Konva.Node; nx: number; ny: number; inv: Konva.Transform }[];
      startBox: Box | null;
      targets: { xs: number[]; ys: number[] };
    }
  | { mode: "draw"; kind: ShapeKind | "line"; start: { x: number; y: number } }
  | { mode: "pen"; points: number[] };

let checkerCanvas: HTMLCanvasElement | null = null;
function checker(): HTMLCanvasElement {
  if (checkerCanvas) return checkerCanvas;
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = "#D6D6DE";
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillRect(16, 16, 16, 16);
  checkerCanvas = c;
  return c;
}

export default function CardStage({ width, height, spaceDown, previewGuide }: CardStageProps) {
  const card = useCard();
  const face = useFace();
  const assets = useEditor((s) => s.assets);
  const selectedIds = useEditor((s) => s.selectedIds);
  const tool = useEditor((s) => s.tool);
  const view = useEditor((s) => s.view);
  const editingTextId = useEditor((s) => s.editingTextId);
  const settings = useSettings();

  const stageRef = useRef<Konva.Stage>(null);
  const rootRef = useRef<Konva.Group>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const inter = useRef<Interaction>({ mode: "none" });
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [draft, setDraft] = useState<DraftShape | null>(null);
  const [snapLines, setSnapLines] = useState<{ orientation: "vertical" | "horizontal"; position: number }[]>([]);
  const [panning, setPanning] = useState(false);

  const W = card ? mmToDoc(card.widthMm) : 0;
  const H = card ? mmToDoc(card.heightMm) : 0;
  const radius = card ? mmToDoc(card.cornerRadiusMm) : 0;
  const layers = face?.layers ?? [];

  useEffect(() => {
    canvasRegistry.set(stageRef.current, rootRef.current);
    return () => canvasRegistry.set(null, null);
  }, []);

  // Rattacher le transformateur aux calques sélectionnés (visibles, non verrouillés)
  useEffect(() => {
    const tr = trRef.current;
    const root = rootRef.current;
    if (!tr || !root) return;
    const nodes = selectedIds
      .filter((id) => id !== editingTextId && !isEffectivelyLocked(layers, id) && isEffectivelyVisible(layers, id))
      .map((id) => canvasRegistry.node(id))
      .filter((n): n is Konva.Node => !!n);
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedIds, layers, editingTextId, assets]);

  const toCard = useCallback((p: { x: number; y: number }) => ({ x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom }), [view]);

  /** Remonte depuis la cible jusqu'à la racine : chaîne des calques (du plus profond au plus haut). */
  function layerChain(target: Konva.Node): Id[] {
    const chain: Id[] = [];
    let n: Konva.Node | null = target;
    while (n && n !== rootRef.current) {
      if (n.name() === "layer") chain.push(n.id());
      n = n.getParent();
    }
    return chain;
  }

  function pointer() {
    return stageRef.current?.getPointerPosition() ?? { x: 0, y: 0 };
  }

  function beginDrag(ids: Id[], start: { x: number; y: number }) {
    const root = rootRef.current;
    if (!root) return;
    const movable = ids.filter((id) => !isEffectivelyLocked(layers, id));
    const items = movable
      .map((id) => {
        const node = canvasRegistry.node(id);
        const parent = node?.getParent();
        if (!node || !parent) return null;
        return { id, node, nx: node.x(), ny: node.y(), inv: parent.getAbsoluteTransform().copy().invert() };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    const boxes = items.map((i) => i.node.getClientRect({ relativeTo: root, skipShadow: true }));
    const startBox = unionBoxes(boxes);
    // Cibles du magnétisme
    const xs: number[] = [];
    const ys: number[] = [];
    if (settings.snapToObjects) {
      xs.push(0, W / 2, W);
      ys.push(0, H / 2, H);
      const moving = new Set(movable);
      for (const l of layers) {
        if (moving.has(l.id) || !l.visible) continue;
        const n = canvasRegistry.node(l.id);
        if (!n) continue;
        const b = n.getClientRect({ relativeTo: root, skipShadow: true });
        if (b.width > W * 1.5 && b.height > H * 1.5) continue;
        xs.push(b.x, b.x + b.width / 2, b.x + b.width);
        ys.push(b.y, b.y + b.height / 2, b.y + b.height);
      }
    }
    if (settings.snapToGuides && face) {
      for (const g of face.guides) (g.orientation === "vertical" ? xs : ys).push(g.position);
    }
    inter.current = { mode: "drag", start, moved: false, items, startBox, targets: { xs, ys } };
  }

  function onMouseDown(e: KonvaEventObject<MouseEvent | TouchEvent>) {
    const stage = stageRef.current;
    if (!stage || !card) return;
    const evt = e.evt as MouseEvent;
    const p = pointer();
    // Transformateur et repères gèrent leurs propres événements
    if (e.target.findAncestor("Transformer") || e.target.name() === "guide") return;

    if (tool === "hand" || spaceDown || evt.button === 1) {
      inter.current = { mode: "pan", start: p, view: { x: view.x, y: view.y } };
      setPanning(true);
      return;
    }
    if (evt.button === 2) return;
    const c = toCard(p);
    if (tool === "pen") {
      inter.current = { mode: "pen", points: [c.x, c.y] };
      setDraft({ kind: "pen", x: 0, y: 0, width: 0, height: 0, points: [c.x, c.y] });
      return;
    }
    if (tool !== "select") {
      const kind = tool === "line" ? "line" : (tool as ShapeKind);
      inter.current = { mode: "draw", kind, start: c };
      return;
    }

    // Outil sélection
    const chain = layerChain(e.target);
    const st = getState();
    if (chain.length === 0) {
      inter.current = { mode: "marquee", start: c, additive: evt.shiftKey };
      if (!evt.shiftKey) st.setSelection([]);
      return;
    }
    const deep = evt.ctrlKey || evt.metaKey;
    let id = deep ? chain[0]! : (chain.find((x) => st.selectedIds.includes(x)) ?? chain[chain.length - 1]!);
    if (isEffectivelyLocked(layers, id)) {
      // Calque verrouillé : on le traverse comme une zone vide
      const unlocked = chain.find((x) => !isEffectivelyLocked(layers, x));
      if (!unlocked) {
        inter.current = { mode: "marquee", start: c, additive: evt.shiftKey };
        if (!evt.shiftKey) st.setSelection([]);
        return;
      }
      id = unlocked;
    }
    let sel = st.selectedIds;
    if (evt.shiftKey) {
      if (sel.includes(id)) {
        st.setSelection(sel.filter((x) => x !== id));
        return;
      }
      sel = [...sel, id];
    } else if (!sel.includes(id)) {
      sel = [id];
    }
    st.setSelection(sel);
    beginDrag(sel, p);
  }

  function onMouseMove() {
    const it = inter.current;
    if (it.mode === "none") return;
    const p = pointer();
    if (it.mode === "pan") {
      getState().setView({ x: it.view.x + (p.x - it.start.x), y: it.view.y + (p.y - it.start.y) });
      return;
    }
    const c = toCard(p);
    if (it.mode === "marquee") {
      setMarquee({ x: Math.min(it.start.x, c.x), y: Math.min(it.start.y, c.y), width: Math.abs(c.x - it.start.x), height: Math.abs(c.y - it.start.y) });
      return;
    }
    if (it.mode === "pen") {
      it.points.push(c.x, c.y);
      setDraft({ kind: "pen", x: 0, y: 0, width: 0, height: 0, points: [...it.points] });
      return;
    }
    if (it.mode === "draw") {
      if (it.kind === "line") {
        setDraft({ kind: "line", x: 0, y: 0, width: 0, height: 0, points: [it.start.x, it.start.y, c.x, c.y] });
        return;
      }
      let w = c.x - it.start.x;
      let h = c.y - it.start.y;
      if (shiftHeld.current) {
        const m = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w || 1) * m;
        h = Math.sign(h || 1) * m;
      }
      setDraft({ kind: it.kind === "ellipse" ? "ellipse" : "box", x: Math.min(it.start.x, it.start.x + w), y: Math.min(it.start.y, it.start.y + h), width: Math.abs(w), height: Math.abs(h) });
      return;
    }
    if (it.mode === "drag") {
      const dxs = p.x - it.start.x;
      const dys = p.y - it.start.y;
      if (!it.moved && Math.hypot(dxs, dys) < 3) return;
      it.moved = true;
      // Décalage en coordonnées carte, ajusté par le magnétisme
      let dx = dxs / view.zoom;
      let dy = dys / view.zoom;
      let lines: typeof snapLines = [];
      if (it.startBox && !altHeld.current) {
        const moved = { ...it.startBox, x: it.startBox.x + dx, y: it.startBox.y + dy };
        const targets = { xs: [...it.targets.xs], ys: [...it.targets.ys] };
        if (settings.snapToGrid) {
          const g = gridTargets(moved, mmToDoc(settings.gridMm));
          targets.xs.push(...g.xs);
          targets.ys.push(...g.ys);
        }
        const r = snapBox(moved, targets, 6 / view.zoom);
        dx += r.dx;
        dy += r.dy;
        lines = r.lines;
      }
      setSnapLines(lines);
      const sx = dx * view.zoom;
      const sy = dy * view.zoom;
      for (const item of it.items) {
        const a = item.inv.point({ x: it.start.x, y: it.start.y });
        const b = item.inv.point({ x: it.start.x + sx, y: it.start.y + sy });
        item.node.position({ x: item.nx + (b.x - a.x), y: item.ny + (b.y - a.y) });
      }
      trRef.current?.forceUpdate();
    }
  }

  function onMouseUp() {
    const it = inter.current;
    inter.current = { mode: "none" };
    setPanning(false);
    if (it.mode === "marquee") {
      setMarquee(null);
      const root = rootRef.current;
      const c = toCard(pointer());
      const box = { x: Math.min(it.start.x, c.x), y: Math.min(it.start.y, c.y), width: Math.abs(c.x - it.start.x), height: Math.abs(c.y - it.start.y) };
      if (!root || box.width * view.zoom < 3 || box.height * view.zoom < 3) return;
      const hits = layers
        .filter((l) => l.visible && !l.locked)
        .filter((l) => {
          const n = canvasRegistry.node(l.id);
          return n ? intersects(n.getClientRect({ relativeTo: root }), box) : false;
        })
        .map((l) => l.id);
      const st = getState();
      st.setSelection(it.additive ? [...new Set([...st.selectedIds, ...hits])] : hits);
      return;
    }
    if (it.mode === "drag") {
      setSnapLines([]);
      if (!it.moved) return;
      const ops = it.items.map((item) => {
        const l = findLayer(layers, item.id)!.layer;
        return { type: "update_layer" as const, targetId: item.id, patch: { x: l.x + (item.node.x() - item.nx), y: l.y + (item.node.y() - item.ny) } };
      });
      if (ops.length) getState().dispatch(ops, ops.length > 1 ? `Déplacement de ${ops.length} calques` : "Déplacement");
      return;
    }
    if (it.mode === "pen") {
      setDraft(null);
      const pts = thinPoints(it.points, 3 / view.zoom);
      if (pts.length < 4) return;
      const n = normalizePath(pts);
      const layer = createPath({ ...n, name: "Tracé libre" });
      addLayer(layer, "Tracé libre");
      return;
    }
    if (it.mode === "draw") {
      setDraft(null);
      const c = toCard(pointer());
      if (it.kind === "line") {
        if (Math.hypot(c.x - it.start.x, c.y - it.start.y) * view.zoom < 4) return;
        const n = normalizePath([it.start.x, it.start.y, c.x, c.y]);
        addLayer(createPath({ ...n, name: "Ligne", tension: 0 }), "Ligne");
        getState().setTool("select");
        return;
      }
      let w = c.x - it.start.x;
      let h = c.y - it.start.y;
      if (shiftHeld.current) {
        const m = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w || 1) * m;
        h = Math.sign(h || 1) * m;
      }
      const small = Math.abs(w) * view.zoom < 5 && Math.abs(h) * view.zoom < 5;
      let layer: Layer;
      if (small) {
        layer = createShapeLayer(it.kind);
        // Création par simple clic : centré sur le point (texte : coin haut gauche au point)
        if (it.kind === "text") {
          layer.x = c.x;
          layer.y = c.y;
        } else if (layer.type !== "group") {
          layer.x = c.x - layer.width / 2;
          layer.y = c.y - layer.height / 2;
        }
      } else {
        layer = createShapeLayer(it.kind, { x: Math.min(it.start.x, it.start.x + w), y: Math.min(it.start.y, it.start.y + h), width: Math.abs(w), height: Math.abs(h) });
      }
      if (addLayer(layer)) {
        getState().setTool("select");
        if (it.kind === "text") getState().setEditingText(layer.id);
      }
    }
  }

  function onDblClick(e: KonvaEventObject<MouseEvent>) {
    if (tool !== "select") return;
    const chain = layerChain(e.target);
    if (!chain.length) return;
    const deepest = chain[0]!;
    const l = findLayer(layers, deepest)?.layer;
    if (l?.type === "text" && !isEffectivelyLocked(layers, deepest)) {
      getState().setSelection([deepest]);
      getState().setEditingText(deepest);
    } else if (chain.length > 1) {
      // Double-clic dans un groupe : sélectionne l'élément le plus proche à l'intérieur
      const st = getState();
      const cur = chain.findIndex((x) => st.selectedIds.includes(x));
      const next = cur > 0 ? chain[cur - 1]! : deepest;
      st.setSelection([next]);
    }
  }

  function onWheel(e: KonvaEventObject<WheelEvent>) {
    e.evt.preventDefault();
    const p = pointer();
    const st = getState();
    if (e.evt.ctrlKey || e.evt.metaKey) {
      const factor = Math.exp(-e.evt.deltaY * 0.0015);
      const zoom = Math.min(8, Math.max(0.1, view.zoom * factor));
      const c = toCard(p);
      st.setView({ zoom, x: p.x - c.x * zoom, y: p.y - c.y * zoom });
    } else {
      const dx = e.evt.shiftKey ? e.evt.deltaY : e.evt.deltaX;
      const dy = e.evt.shiftKey ? 0 : e.evt.deltaY;
      st.setView({ x: view.x - dx, y: view.y - dy });
    }
  }

  function onTransformEnd() {
    const tr = trRef.current;
    if (!tr) return;
    const st = getState();
    const ls = layers;
    const ops = tr.nodes().map((node) => {
      const l = findLayer(ls, node.id())?.layer;
      if (!l) return null;
      if (l.type === "group") {
        return { id: l.id, patch: { x: node.x(), y: node.y(), rotation: node.rotation(), scaleX: node.scaleX(), scaleY: node.scaleY() } as Record<string, unknown> };
      }
      const sx = Math.abs(node.scaleX());
      const sy = Math.abs(node.scaleY());
      const w = Math.max(1, l.width * sx);
      let h = Math.max(1, l.height * sy);
      const patch: Record<string, unknown> = { rotation: node.rotation(), width: w };
      if (l.type === "text") {
        if (l.autoHeight && Math.abs(sy - 1) > 0.001 && Math.abs(sx - 1) > 0.001) {
          patch.fontSize = Math.max(1, l.fontSize * sy);
        }
        if (!l.autoHeight) patch.height = h;
        else h = l.height;
      } else {
        patch.height = h;
      }
      // Le nœud est positionné sur le centre de la boîte
      patch.x = node.x() - w / 2;
      patch.y = node.y() - h / 2;
      node.scaleX(l.flipX ? -1 : 1);
      node.scaleY(l.flipY ? -1 : 1);
      return { id: l.id, patch };
    });
    const valid = ops.filter((o): o is { id: Id; patch: Record<string, unknown> } => !!o);
    // Les textes passent par updateLayers pour remesurer leur hauteur
    for (const o of valid) {
      const l = findLayer(ls, o.id)!.layer;
      if (l.type === "text") {
        updateLayers([o.id], o.patch, "Transformation", `tr-${Date.now()}`);
        st.sealHistory();
      }
    }
    const others = valid.filter((o) => findLayer(ls, o.id)!.layer.type !== "text");
    if (others.length) st.dispatch(others.map((o) => ({ type: "update_layer", targetId: o.id, patch: o.patch })), "Transformation");
  }

  // Les gestes se poursuivent même si le pointeur sort du canevas (panneaux, contrôles de zoom…)
  const handlers = useRef({ onMouseMove, onMouseUp });
  handlers.current = { onMouseMove, onMouseUp };
  useEffect(() => {
    const move = (e: MouseEvent | TouchEvent) => {
      if (inter.current.mode === "none") return;
      stageRef.current?.setPointersPositions(e);
      handlers.current.onMouseMove();
    };
    const up = (e: MouseEvent | TouchEvent) => {
      if (inter.current.mode === "none") return;
      stageRef.current?.setPointersPositions(e);
      handlers.current.onMouseUp();
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("mouseup", up);
    window.addEventListener("touchend", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("mouseup", up);
      window.removeEventListener("touchend", up);
    };
  }, []);

  // Touches de modification suivies pendant les gestes
  const shiftHeld = useRef(false);
  const altHeld = useRef(false);
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      shiftHeld.current = e.shiftKey;
      altHeld.current = e.altKey;
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", kd);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", kd);
    };
  }, []);

  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const cacheRatio = Math.min(4, Math.max(0.5, Math.round(view.zoom * dpr * 4) / 4));
  const renderCtx = useMemo(() => ({ cachePixelRatio: cacheRatio }), [cacheRatio]);
  const guidesInteractive = tool === "select" && !spaceDown;

  const cursor = panning ? "grabbing" : tool === "hand" || spaceDown ? "grab" : tool === "select" ? "default" : "crosshair";

  if (!card || !face) return null;

  return (
    <Stage
      ref={stageRef}
      width={width}
      height={height}
      style={{ cursor }}
      onMouseDown={onMouseDown}
      onTouchStart={onMouseDown}
      onDblClick={onDblClick}
      onDblTap={(e) => onDblClick(e as unknown as KonvaEventObject<MouseEvent>)}
      onWheel={onWheel}
      onContextMenu={(e) => e.evt.preventDefault()}
    >
      {/* Papier : ombre + damier révélant la transparence réelle */}
      <KLayer listening={false}>
        <Group x={view.x} y={view.y} scaleX={view.zoom} scaleY={view.zoom}>
          <Rect width={W} height={H} cornerRadius={Math.min(radius, W / 2, H / 2)} fill="#FFFFFF" shadowColor="black" shadowBlur={30 / view.zoom} shadowOpacity={0.35} shadowOffsetY={6 / view.zoom} />
          <Rect width={W} height={H} cornerRadius={Math.min(radius, W / 2, H / 2)} fillPatternImage={typeof window !== "undefined" ? (checker() as unknown as HTMLImageElement) : undefined} fillPatternScaleX={1 / view.zoom} fillPatternScaleY={1 / view.zoom} />
        </Group>
      </KLayer>
      {/* Contenu de la carte : seul ce calque Konva est exporté */}
      <KLayer>
        <RenderContext.Provider value={renderCtx}>
          <FaceContent ref={rootRef} id="__card_root" card={card} face={face} assets={assets} editingTextId={editingTextId} x={view.x} y={view.y} scale={view.zoom} />
        </RenderContext.Provider>
      </KLayer>
      {/* Aides : grille, marges, repères, magnétisme, sélection */}
      <KLayer>
        <Group x={view.x} y={view.y} scaleX={view.zoom} scaleY={view.zoom}>
          <Overlay
            W={W}
            H={H}
            zoom={view.zoom}
            showGrid={settings.showGrid}
            gridMm={settings.gridMm}
            showMargins={settings.showMargins}
            bleedMm={card.bleedMm}
            safeMarginMm={card.safeMarginMm}
            showGuides={settings.showGuides}
            guides={face.guides}
            snapLines={snapLines}
            marquee={marquee}
            draft={draft}
            previewGuide={previewGuide}
            guidesInteractive={guidesInteractive}
            onGuideMoved={(id, position, removed) => {
              const st = getState();
              if (removed) st.dispatch([{ type: "remove_guide", guideId: id }], "Suppression d'un repère");
              else st.dispatch([{ type: "update_guide", guideId: id, position }], "Déplacement d'un repère");
            }}
            onGuideRemove={(id) => getState().dispatch([{ type: "remove_guide", guideId: id }], "Suppression d'un repère")}
          />
        </Group>
        <Transformer
          ref={trRef}
          rotateEnabled
          flipEnabled={false}
          keepRatio
          rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
          rotationSnapTolerance={4}
          anchorSize={9}
          anchorCornerRadius={2}
          borderStroke="#7C5CFF"
          anchorStroke="#7C5CFF"
          anchorFill="#FFFFFF"
          ignoreStroke
          boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 4 || Math.abs(newBox.height) < 4 ? oldBox : newBox)}
          onTransformEnd={onTransformEnd}
        />
      </KLayer>
    </Stage>
  );
}

export function newGuideId() {
  return newId("gd");
}
