"use client";
/**
 * Commandes de l'éditeur : chaque commande construit des opérations
 * structurées puis les envoie au store (annulables, validées).
 */
import { getState, selectCard, selectLayers } from "./editor";
import { newId } from "@/lib/document/ids";
import {
  createEllipse,
  createImage,
  createPolygon,
  createRect,
  createStar,
  createText,
} from "@/lib/document/factory";
import { findLayer, isEffectivelyLocked, normalizeSelection, sortByStackOrder, collectIds } from "@/lib/document/tree";
import type { Id, Layer, TextLayer } from "@/lib/document/types";
import type { Operation } from "@/lib/operations/types";
import { mmToDoc } from "@/lib/geometry/units";
import { loadImage, readAsDataUrl, validateImageFile, guessType } from "@/lib/assets/import";
import { saveAsset } from "@/lib/storage/db";
import { coverCrop, findArtZone } from "@/lib/ai/build";
import { measureTextHeight } from "@/components/canvas/measure";
import { canvasRegistry } from "@/components/canvas/registry";

const layers = () => selectLayers(getState());
const selection = () => normalizeSelection(layers(), getState().selectedIds);

export function cardSizeDoc() {
  const card = selectCard(getState());
  return card ? { width: mmToDoc(card.widthMm), height: mmToDoc(card.heightMm) } : { width: 744, height: 1039 };
}

/** Recalcule la hauteur d'un texte à hauteur automatique. */
export function withMeasuredText<T extends Layer>(l: T): T {
  if (l.type === "text" && l.autoHeight) return { ...l, height: measureTextHeight(l as TextLayer) };
  return l;
}

export function addLayer(layer: Layer, label = `Ajout : ${layer.name}`): boolean {
  const l = withMeasuredText(layer);
  return getState().dispatch([{ type: "add_layer", layer: l }], label, { select: [l.id] });
}

export type ShapeKind = "rect" | "ellipse" | "polygon" | "star" | "text";

export function createShapeLayer(kind: ShapeKind, box?: { x: number; y: number; width: number; height: number }): Layer {
  const { width: W, height: H } = cardSizeDoc();
  const w = box?.width ?? (kind === "text" ? W * 0.6 : W * 0.35);
  const h = box?.height ?? (kind === "text" ? 80 : W * 0.35);
  const x = box?.x ?? (W - w) / 2;
  const y = box?.y ?? (H - h) / 2;
  const init = { x, y, width: w, height: h };
  switch (kind) {
    case "rect": return createRect(init);
    case "ellipse": return createEllipse(init);
    case "polygon": return createPolygon(init);
    case "star": return createStar(init);
    case "text": return createText({ ...init, fontSize: Math.max(12, Math.round(W * 0.06)) });
  }
}

export function updateLayers(ids: Id[], patch: Record<string, unknown>, label: string, coalesceKey?: string): boolean {
  const ls = layers();
  const ops: Operation[] = [];
  for (const id of ids) {
    const loc = findLayer(ls, id);
    if (!loc) continue;
    const applicable: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch)) {
      const root = k.split(".")[0]!;
      if (root in loc.layer) applicable[k] = v;
    }
    if (Object.keys(applicable).length === 0) continue;
    if (loc.layer.type === "text") {
      const merged = { ...loc.layer, ...applicable } as TextLayer;
      if (merged.autoHeight && Object.keys(applicable).every((k) => !k.includes("."))) {
        applicable.height = measureTextHeight(merged);
      }
    }
    ops.push({ type: "update_layer", targetId: id, patch: applicable });
  }
  if (ops.length === 0) return false;
  return getState().dispatch(ops, label, { coalesceKey });
}

export function deleteSelection() {
  const ids = selection();
  if (!ids.length) return;
  getState().dispatch(ids.map((id) => ({ type: "remove_layer", targetId: id })), ids.length > 1 ? `Suppression de ${ids.length} calques` : "Suppression du calque", { select: [] });
}

/** Copie profonde avec nouveaux identifiants. */
export function cloneWithNewIds(layer: Layer): Layer {
  const copy = structuredClone(layer);
  const reid = (l: Layer) => {
    l.id = newId();
    if (l.type === "group") l.children.forEach(reid);
  };
  reid(copy);
  return copy;
}

export function duplicateSelection(offset = 24) {
  const ls = layers();
  const ids = sortByStackOrder(ls, selection());
  if (!ids.length) return;
  const ops: Operation[] = [];
  const newIds: Id[] = [];
  // Insertion juste au-dessus de chaque original (du haut vers le bas pour garder les indices valides)
  for (const id of [...ids].reverse()) {
    const loc = findLayer(ls, id)!;
    const copy = cloneWithNewIds(loc.layer);
    copy.name = `${loc.layer.name} (copie)`;
    copy.x += offset;
    copy.y += offset;
    newIds.push(copy.id);
    ops.push({ type: "add_layer", layer: copy, parentId: loc.parent?.id ?? null, index: loc.index + 1 });
  }
  getState().dispatch(ops, "Duplication", { select: newIds });
}

export function copySelection(cut = false) {
  const ls = layers();
  const ids = sortByStackOrder(ls, selection());
  if (!ids.length) return;
  getState().setClipboard(ids.map((id) => structuredClone(findLayer(ls, id)!.layer)));
  if (cut) {
    getState().dispatch(ids.map((id) => ({ type: "remove_layer", targetId: id })), "Couper", { select: [] });
  } else {
    getState().toast(ids.length > 1 ? `${ids.length} calques copiés` : "Calque copié");
  }
}

export function paste() {
  const clip = getState().clipboard;
  if (!clip?.length) return;
  const copies = clip.map((l) => {
    const c = cloneWithNewIds(l);
    c.x += 24;
    c.y += 24;
    return c;
  });
  getState().dispatch(copies.map((layer) => ({ type: "add_layer", layer })), "Coller", { select: copies.map((c) => c.id) });
  // Les collages successifs se décalent encore
  getState().setClipboard(copies);
}

const STYLE_KEYS = ["fill", "stroke", "shadow", "opacity", "blendMode", "cornerRadius"] as const;
const TYPO_KEYS = ["fontFamily", "fontSize", "bold", "italic", "underline", "align", "lineHeight", "letterSpacing"] as const;

export function copyStyle() {
  const id = selection()[0];
  if (!id) return;
  const l = findLayer(layers(), id)!.layer as unknown as Record<string, unknown>;
  const style: Record<string, unknown> = {};
  for (const k of STYLE_KEYS) if (k in l) style[k] = structuredClone(l[k]);
  if (l.type === "text") {
    const typo: Record<string, unknown> = {};
    for (const k of TYPO_KEYS) typo[k] = l[k];
    style.typography = typo;
  }
  getState().setStyleClipboard(style);
  getState().toast("Style copié");
}

export function pasteStyle() {
  const s = getState().styleClipboard;
  const ids = selection();
  if (!s || !ids.length) return;
  const { typography, ...rest } = s;
  updateLayers(ids, { ...rest, ...(typography ?? {}) }, "Coller le style");
}

export function groupSelection() {
  const ls = layers();
  const ids = sortByStackOrder(ls, selection());
  if (ids.length < 1) return;
  const parents = new Set(ids.map((id) => findLayer(ls, id)!.parent?.id ?? null));
  if (parents.size > 1) {
    getState().toast("Les calques à grouper doivent appartenir au même groupe parent.", "error");
    return;
  }
  const groupId = newId("g");
  getState().dispatch([{ type: "group_layers", targetIds: ids, groupId, name: "Groupe" }], "Grouper", { select: [groupId] });
}

export function ungroupSelection() {
  const ls = layers();
  const groups = selection().filter((id) => findLayer(ls, id)?.layer.type === "group");
  if (!groups.length) return;
  const childIds = groups.flatMap((id) => {
    const g = findLayer(ls, id)!.layer;
    return g.type === "group" ? g.children.map((c) => c.id) : [];
  });
  getState().dispatch(groups.map((id) => ({ type: "ungroup", targetId: id })), "Dissocier", { select: childIds });
}

export type OrderMove = "front" | "back" | "forward" | "backward";

export function reorderSelection(move: OrderMove) {
  const ls = layers();
  let ids = sortByStackOrder(ls, selection());
  if (!ids.length) return;
  if (move === "front" || move === "forward") ids = ids.reverse();
  const ops: Operation[] = [];
  let simulated = structuredClone(ls);
  for (const id of ids) {
    const loc = findLayer(simulated, id)!;
    const n = loc.siblings.length;
    let index = loc.index;
    if (move === "front") index = n - 1;
    else if (move === "back") index = 0;
    else if (move === "forward") index = Math.min(n - 1, loc.index + 1);
    else index = Math.max(0, loc.index - 1);
    if (index === loc.index) continue;
    const [m] = loc.siblings.splice(loc.index, 1);
    loc.siblings.splice(index, 0, m!);
    ops.push({ type: "move_layer", targetId: id, parentId: loc.parent?.id ?? null, index });
  }
  simulated = [];
  if (ops.length) getState().dispatch(ops, { front: "Premier plan", back: "Arrière-plan", forward: "Avancer", backward: "Reculer" }[move]);
}

export function moveLayerTo(id: Id, parentId: Id | null, index: number) {
  getState().dispatch([{ type: "move_layer", targetId: id, parentId, index }], "Réorganisation des calques");
}

export function toggleLayerFlag(id: Id, flag: "visible" | "locked") {
  const l = findLayer(layers(), id)?.layer;
  if (!l) return;
  getState().dispatch([{ type: "set_property", targetId: id, property: flag, value: !l[flag] }], flag === "visible" ? (l.visible ? "Masquer" : "Afficher") : l.locked ? "Déverrouiller" : "Verrouiller");
}

export function renameLayer(id: Id, name: string) {
  const n = name.trim();
  if (!n) return;
  getState().dispatch([{ type: "set_property", targetId: id, property: "name", value: n.slice(0, 200) }], "Renommer");
}

export function flipSelection(axis: "x" | "y") {
  const ls = layers();
  const ops: Operation[] = [];
  for (const id of selection()) {
    const l = findLayer(ls, id)?.layer;
    if (!l) continue;
    if (l.type === "group") {
      ops.push({ type: "set_property", targetId: id, property: axis === "x" ? "scaleX" : "scaleY", value: -(axis === "x" ? l.scaleX : l.scaleY) });
    } else {
      const key = axis === "x" ? "flipX" : "flipY";
      ops.push({ type: "set_property", targetId: id, property: key, value: !l[key] });
    }
  }
  if (ops.length) getState().dispatch(ops, axis === "x" ? "Miroir horizontal" : "Miroir vertical");
}

export function nudgeSelection(dx: number, dy: number) {
  const ls = layers();
  const ids = selection().filter((id) => !isEffectivelyLocked(ls, id));
  const ops: Operation[] = ids.map((id) => {
    const l = findLayer(ls, id)!.layer;
    return { type: "update_layer", targetId: id, patch: { x: l.x + dx, y: l.y + dy } };
  });
  if (ops.length) getState().dispatch(ops, "Déplacement au clavier", { coalesceKey: "nudge" });
}

export function selectAll() {
  getState().setSelection(layers().filter((l) => l.visible && !l.locked).map((l) => l.id));
}

/* ---------- Alignement & distribution (boîtes réelles mesurées par Konva) ---------- */

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function boundsInCard(id: Id): Bounds | null {
  const node = canvasRegistry.node(id);
  const root = canvasRegistry.cardRoot();
  if (!node || !root) return null;
  return node.getClientRect({ relativeTo: root, skipShadow: true, skipStroke: false });
}

/** Translation en coordonnées carte → patch x/y dans le repère du parent. */
function translatePatch(id: Id, dx: number, dy: number): Record<string, number> | null {
  const l = findLayer(layers(), id)?.layer;
  const node = canvasRegistry.node(id);
  const root = canvasRegistry.cardRoot();
  if (!l || !node || !root) return null;
  const parent = node.getParent();
  if (!parent) return null;
  // matrice parent relative à la racine de la carte
  const rootInv = root.getAbsoluteTransform().copy().invert();
  const rel = rootInv.multiply(parent.getAbsoluteTransform().copy());
  const inv = rel.copy().invert();
  const p0 = inv.point({ x: 0, y: 0 });
  const p1 = inv.point({ x: dx, y: dy });
  return { x: l.x + (p1.x - p0.x), y: l.y + (p1.y - p0.y) };
}

export type AlignMode = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

export function alignSelection(mode: AlignMode) {
  const ids = selection().filter((id) => !isEffectivelyLocked(layers(), id));
  if (!ids.length) return;
  const boxes = ids.map((id) => ({ id, b: boundsInCard(id) })).filter((x): x is { id: Id; b: Bounds } => !!x.b);
  if (!boxes.length) return;
  // Un seul calque : alignement sur la carte ; plusieurs : sur la sélection
  const ref: Bounds =
    boxes.length === 1
      ? { x: 0, y: 0, ...cardSizeDoc() }
      : boxes.reduce<Bounds>((acc, { b }) => {
          const x = Math.min(acc.x, b.x);
          const y = Math.min(acc.y, b.y);
          return { x, y, width: Math.max(acc.x + acc.width, b.x + b.width) - x, height: Math.max(acc.y + acc.height, b.y + b.height) - y };
        }, boxes[0]!.b);
  const ops: Operation[] = [];
  for (const { id, b } of boxes) {
    let dx = 0, dy = 0;
    if (mode === "left") dx = ref.x - b.x;
    if (mode === "hcenter") dx = ref.x + ref.width / 2 - (b.x + b.width / 2);
    if (mode === "right") dx = ref.x + ref.width - (b.x + b.width);
    if (mode === "top") dy = ref.y - b.y;
    if (mode === "vcenter") dy = ref.y + ref.height / 2 - (b.y + b.height / 2);
    if (mode === "bottom") dy = ref.y + ref.height - (b.y + b.height);
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) continue;
    const patch = translatePatch(id, dx, dy);
    if (patch) ops.push({ type: "update_layer", targetId: id, patch });
  }
  if (ops.length) getState().dispatch(ops, "Alignement");
}

export function distributeSelection(axis: "h" | "v") {
  const ids = selection().filter((id) => !isEffectivelyLocked(layers(), id));
  const boxes = ids.map((id) => ({ id, b: boundsInCard(id) })).filter((x): x is { id: Id; b: Bounds } => !!x.b);
  if (boxes.length < 3) {
    getState().toast("Sélectionnez au moins trois calques pour les répartir.");
    return;
  }
  const pos = (b: Bounds) => (axis === "h" ? b.x : b.y);
  const size = (b: Bounds) => (axis === "h" ? b.width : b.height);
  boxes.sort((a, b) => pos(a.b) - pos(b.b));
  const first = boxes[0]!.b;
  const last = boxes[boxes.length - 1]!.b;
  const total = boxes.reduce((s, x) => s + size(x.b), 0);
  const gap = (pos(last) + size(last) - pos(first) - total) / (boxes.length - 1);
  let cursor = pos(first);
  const ops: Operation[] = [];
  for (const { id, b } of boxes) {
    const delta = cursor - pos(b);
    cursor += size(b) + gap;
    if (Math.abs(delta) < 0.01) continue;
    const patch = translatePatch(id, axis === "h" ? delta : 0, axis === "v" ? delta : 0);
    if (patch) ops.push({ type: "update_layer", targetId: id, patch });
  }
  if (ops.length) getState().dispatch(ops, "Répartition");
}

/* ---------- Import d'images ---------- */

export async function importImageFiles(files: File[], at?: { x: number; y: number }) {
  const st = getState();
  if (!st.history) return;
  const { width: W, height: H } = cardSizeDoc();
  const added: Id[] = [];
  for (const file of files) {
    const err = validateImageFile(file);
    if (err) {
      st.toast(err, "error");
      continue;
    }
    try {
      let dataUrl = await readAsDataUrl(file);
      const type = file.type || guessType(file.name);
      if (type === "image/svg+xml" && !dataUrl.startsWith("data:image/svg+xml")) {
        dataUrl = dataUrl.replace(/^data:[^;]*;/, "data:image/svg+xml;");
      }
      const img = await loadImage(dataUrl);
      let nw = img.naturalWidth || img.width;
      let nh = img.naturalHeight || img.height;
      if (!nw || !nh) {
        // SVG sans dimensions intrinsèques
        nw = 512;
        nh = 512;
      }
      const assetId = newId("a");
      await saveAsset(assetId, dataUrl);
      getState().addAssetData(assetId, dataUrl);
      const scale = Math.min(1, (W * 0.8) / nw, (H * 0.8) / nh);
      const w = nw * scale;
      const h = nh * scale;
      const name = file.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Image";
      // Carte créée depuis un cadre, fenêtre encore vide : la première image la remplit, sous le cadre.
      const layers = selectLayers(getState());
      const zone = !at && added.length === 0 && selectCard(getState())?.metadata.fromFrame === "1" && !layers.some((l) => l.type === "image" && l.role === "art") ? findArtZone(layers) : null;
      let layer;
      let index: number | undefined;
      if (zone) {
        layer = createImage({ assetId, name, x: zone.x, y: zone.y, width: zone.width, height: zone.height });
        layer.crop = coverCrop(nw, nh, zone.width, zone.height);
        layer.rotation = zone.rotation;
        if (zone.type === "rect") layer.cornerRadius = zone.cornerRadius;
        layer.role = "art";
        index = layers.findIndex((l) => l.id === zone.id) + 1;
      } else {
        layer = createImage({ assetId, name, x: at ? at.x - w / 2 : (W - w) / 2, y: at ? at.y - h / 2 : (H - h) / 2, width: w, height: h });
      }
      const ok = getState().dispatch(
        [
          { type: "add_asset", asset: { id: assetId, name: file.name.slice(0, 300), mime: type, width: nw, height: nh, bytes: file.size } },
          { type: "add_layer", layer, ...(index !== undefined ? { index } : {}) },
        ],
        `Import : ${layer.name}`,
        { select: [layer.id] },
      );
      if (ok) {
        added.push(layer.id);
        if (zone) getState().toast("Image placée dans la fenêtre d'illustration, sous le cadre (recadrée pour la remplir)", "success");
      }
    } catch (e) {
      st.toast(`Import impossible : ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  }
  if (added.length) getState().setSelection(added);
}

/** Remplace l'image d'un calque image en conservant ses autres propriétés. */
export async function replaceImage(layerId: Id, file: File) {
  const err = validateImageFile(file);
  if (err) return getState().toast(err, "error");
  const dataUrl = await readAsDataUrl(file);
  const img = await loadImage(dataUrl).catch(() => null);
  if (!img) return getState().toast("Image illisible ou corrompue", "error");
  const assetId = newId("a");
  await saveAsset(assetId, dataUrl);
  getState().addAssetData(assetId, dataUrl);
  getState().dispatch(
    [
      { type: "add_asset", asset: { id: assetId, name: file.name, mime: file.type || guessType(file.name), width: img.naturalWidth, height: img.naturalHeight, bytes: file.size } },
      { type: "update_layer", targetId: layerId, patch: { assetId, crop: { x: 0, y: 0, width: 1, height: 1 } } },
    ],
    "Remplacer l'image",
  );
}

/** Ajuste la boîte d'une image aux proportions de son recadrage. */
export function fitImageToCrop(layerId: Id) {
  const st = getState();
  const l = findLayer(layers(), layerId)?.layer;
  const project = st.history ? st.history.entries[st.history.pointer]!.project : null;
  if (!l || l.type !== "image" || !project) return;
  const meta = project.assets[l.assetId];
  if (!meta || !meta.width || !meta.height) return;
  const ratio = (l.crop.width * meta.width) / (l.crop.height * meta.height);
  const height = l.width / ratio;
  updateLayers([layerId], { height, y: l.y + (l.height - height) / 2 }, "Ajuster aux proportions");
}

export function layerIdsInSubtree(id: Id): Id[] {
  const l = findLayer(layers(), id)?.layer;
  return l ? collectIds(l) : [];
}

