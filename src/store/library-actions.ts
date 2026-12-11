"use client";
/**
 * Phase 2 : cadres indépendants, modèles, éléments, images et palettes de la
 * bibliothèque personnelle, recto/verso et masques. Tout passe par des opérations.
 */
import { getState, selectCard, selectFace, selectLayers, selectProject } from "./editor";
import { startNewProject } from "./persistence";
import { cloneWithNewIds, cardSizeDoc, addLayer } from "./actions";
import { newId } from "@/lib/document/ids";
import { createCard, createFace, createGroup, createImage, createProject, createRect, solid, defaultStroke } from "@/lib/document/factory";
import { collectAssetIds, findLayer, normalizeSelection, sortByStackOrder } from "@/lib/document/tree";
import type { AssetMeta, Card, CardFace, Id, Layer, LayerRole } from "@/lib/document/types";
import type { Operation } from "@/lib/operations/types";
import { mmToDoc } from "@/lib/geometry/units";
import { coverCrop } from "@/lib/ai/build";
import { saveAsset } from "@/lib/storage/db";
import { faceThumbnail } from "@/components/canvas/offscreen";
import { buildCardBack, buildTemplate } from "@/lib/templates/build";
import { buildCardFromFrame } from "@/lib/templates/fromFrame";
import * as lib from "@/lib/library/store";
import type { FramePayload, LibraryItem, TemplatePayload } from "@/lib/library/types";

/* ---------- Utilitaires ---------- */

function assetsFor(layers: Layer[]): { assets: Record<Id, AssetMeta>; assetData: Record<Id, string> } {
  const st = getState();
  const project = selectProject(st);
  const assets: Record<Id, AssetMeta> = {};
  const assetData: Record<Id, string> = {};
  for (const id of collectAssetIds(layers)) {
    const meta = project?.assets[id];
    const data = st.assets[id];
    if (meta && data) {
      assets[id] = meta;
      assetData[id] = data;
    }
  }
  return { assets, assetData };
}

/** Enregistre les images d'une ressource dans le projet courant (opérations add_asset). */
async function importAssets(assets: Record<Id, AssetMeta>, assetData: Record<Id, string>): Promise<Operation[]> {
  const ops: Operation[] = [];
  for (const [id, meta] of Object.entries(assets)) {
    const data = assetData[id];
    if (!data) continue;
    await saveAsset(id, data);
    getState().addAssetData(id, data);
    ops.push({ type: "add_asset", asset: meta });
  }
  return ops;
}

function thumbCard(widthMm: number, heightMm: number, cornerRadiusMm: number): Card {
  return { ...createCard({ widthMm, heightMm, cornerRadiusMm }), bleedMm: 0 };
}

async function thumbnailOf(card: Card, face: CardFace, assetData: Record<Id, string>): Promise<string | undefined> {
  try {
    return await faceThumbnail(card, face, assetData, 220);
  } catch {
    return undefined;
  }
}

function currentSelectionOrAll(): Layer[] {
  const st = getState();
  const layers = selectLayers(st);
  const ids = sortByStackOrder(layers, normalizeSelection(layers, st.selectedIds));
  return ids.length ? ids.map((id) => findLayer(layers, id)!.layer) : layers;
}

/* ---------- Recto / verso ---------- */

export function addVerso(mode: "blank" | "copy" | "design", styleId = "fantasy") {
  const st = getState();
  const card = selectCard(st);
  const face = selectFace(st);
  if (!card || !face || card.faces.length >= 2) return;
  const verso = createFace("Verso", mode === "copy" ? structuredClone(card.faces[0]!.background) : solid("#FFFFFF"));
  if (mode === "copy") verso.layers = card.faces[0]!.layers.map(cloneWithNewIds);
  if (mode === "design") verso.layers = buildCardBack(styleId, card.widthMm, card.heightMm);
  if (st.dispatch([{ type: "add_face", face: verso }], "Ajout du verso")) st.setActiveFace(verso.id);
}

export function removeVerso() {
  const st = getState();
  const card = selectCard(st);
  const verso = card?.faces[1];
  if (!card || !verso) return;
  st.setActiveFace(card.faces[0]!.id);
  st.dispatch([{ type: "remove_face", faceId: verso.id }], "Suppression du verso");
}

/* ---------- Masques ---------- */

/** Le calque du dessus de la sélection devient la forme du masque ; le groupe est isolé. */
export function createMaskFromSelection() {
  const st = getState();
  const layers = selectLayers(st);
  const ids = sortByStackOrder(layers, normalizeSelection(layers, st.selectedIds));
  if (ids.length < 2) {
    st.toast("Sélectionnez au moins deux calques : la forme du masque doit être au-dessus.", "error");
    return;
  }
  const parents = new Set(ids.map((id) => findLayer(layers, id)!.parent?.id ?? null));
  if (parents.size > 1) return st.toast("Les calques doivent appartenir au même groupe.", "error");
  const groupId = newId("g");
  const maskId = ids[ids.length - 1]!;
  st.dispatch(
    [
      { type: "group_layers", targetIds: ids, groupId, name: "Groupe masqué" },
      { type: "update_layer", targetId: groupId, patch: { isolate: true } },
      { type: "update_layer", targetId: maskId, patch: { blendMode: "destination-in" } },
    ],
    "Créer un masque",
    { select: [groupId] },
  );
}

/* ---------- Zones de cadre ---------- */

export const ZONE_PRESETS: { role: LayerRole | "opening"; label: string }[] = [
  { role: "outer", label: "Contour extérieur" },
  { role: "inner", label: "Contour intérieur" },
  { role: "art", label: "Zone d'illustration" },
  { role: "title", label: "Zone de titre" },
  { role: "type", label: "Zone de type" },
  { role: "text", label: "Zone de capacités" },
  { role: "stats", label: "Zone de statistiques" },
  { role: "ornament", label: "Ornement" },
  { role: "opening", label: "Ouverture transparente" },
];

export function addZone(role: LayerRole | "opening") {
  const { width: W, height: H } = cardSizeDoc();
  const m = mmToDoc(4);
  const geom: Record<string, [number, number, number, number]> = {
    outer: [0, 0, W, H],
    inner: [mmToDoc(3), mmToDoc(3), W - mmToDoc(6), H - mmToDoc(6)],
    art: [m, H * 0.13, W - 2 * m, H * 0.42],
    title: [m, m, W - 2 * m, H * 0.075],
    type: [m, H * 0.57, W - 2 * m, H * 0.062],
    text: [m, H * 0.645, W - 2 * m, H * 0.27],
    stats: [W - m - mmToDoc(12), H - m - mmToDoc(6), mmToDoc(12), mmToDoc(5.2)],
    ornament: [W / 2 - mmToDoc(4), mmToDoc(1), mmToDoc(8), mmToDoc(4)],
    opening: [m, H * 0.13, W - 2 * m, H * 0.42],
  };
  const [x, y, w, h] = geom[role] ?? geom.art!;
  const label = ZONE_PRESETS.find((z) => z.role === role)!.label;
  const rect = createRect({ name: label, x, y, width: w, height: h, fill: solid(role === "outer" ? "#1B1B22" : role === "inner" ? "#C9B8E8" : "#F3EEFA"), stroke: defaultStroke(role !== "outer" && role !== "opening", "#2B2140", 3) });
  if (role === "opening") {
    rect.blendMode = "destination-out";
    rect.fill = solid("#000000");
    rect.role = "art";
  } else {
    rect.role = role;
  }
  addLayer(rect, `Ajout : ${label}`);
}

/* ---------- Cadres ---------- */

/** Données d'un cadre depuis la face active (éditeur de cadres) ou la sélection (éditeur de cartes). */
export function currentFramePayload(): FramePayload | null {
  const st = getState();
  const project = selectProject(st);
  const card = selectCard(st);
  if (!project || !card) return null;
  const layers = project.kind === "frame" ? selectLayers(st) : currentSelectionOrAll();
  if (!layers.length) return null;
  return {
    widthMm: card.widthMm,
    heightMm: card.heightMm,
    cornerRadiusMm: card.cornerRadiusMm,
    layers: structuredClone(layers),
    ...assetsFor(layers),
    originId: card.metadata.originId,
    originName: card.metadata.originName,
    ...(card.metadata.communityOriginId ? { communityOriginId: card.metadata.communityOriginId, communityOriginName: card.metadata.communityOriginName ?? "" } : {}),
  };
}

export async function saveFrameToLibrary(name: string, tags: string[] = []): Promise<LibraryItem | null> {
  const st = getState();
  const payload = currentFramePayload();
  const card = selectCard(st);
  if (!payload || !card) {
    st.toast("Rien à enregistrer : le cadre est vide.", "error");
    return null;
  }
  const face: CardFace = { ...createFace("Cadre", { kind: "none" }), layers: payload.layers };
  const thumb = await thumbnailOf(thumbCard(payload.widthMm, payload.heightMm, payload.cornerRadiusMm), face, payload.assetData);
  const existingId = selectProject(st)?.kind === "frame" ? card.metadata.libraryItemId : undefined;
  let item: LibraryItem | null = null;
  if (existingId && (await lib.getItem(existingId))) {
    item = await lib.updatePayload(existingId, { kind: "frame", data: payload }, thumb);
    if (item) item = await lib.updateMeta(existingId, { ...(name.trim() ? { name: name.trim() } : {}), tags });
    st.toast("Cadre mis à jour dans la bibliothèque (version précédente conservée)", "success");
  } else {
    item = await lib.createItem({ name, tags, payload: { kind: "frame", data: payload }, thumbnail: thumb });
    if (selectProject(st)?.kind === "frame") {
      st.dispatch([{ type: "update_card", patch: { metadata: { ...card.metadata, libraryItemId: item.id } } }], "Lier le cadre à la bibliothèque");
    }
    st.toast(`Cadre « ${item.name} » ajouté à votre bibliothèque`, "success");
  }
  return item;
}

/** Ajoute une copie éditable du cadre sur la carte, comme groupe isolé mis à l'échelle. */
export async function applyFrame(item: LibraryItem): Promise<boolean> {
  if (item.payload.kind !== "frame") return false;
  return applyFramePayload(item.payload.data, item.name);
}

export async function applyFramePayload(f: FramePayload, name: string): Promise<boolean> {
  const st = getState();
  const card = selectCard(st);
  if (!card) return false;
  const assetOps = await importAssets(f.assets, f.assetData);
  const children = f.layers.map(cloneWithNewIds);
  const group = createGroup(children, `Cadre : ${name}`);
  group.isolate = true;
  group.role = "outer";
  group.scaleX = card.widthMm / f.widthMm;
  group.scaleY = card.heightMm / f.heightMm;
  const ok = st.dispatch([...assetOps, { type: "add_layer", layer: group }], `Utiliser le cadre « ${name} »`, { select: [group.id] });
  if (ok) st.toast("Copie éditable du cadre ajoutée (l'original reste inchangé)", "success");
  return ok;
}

/** Ouvre un cadre de la bibliothèque dans l'éditeur de cadres (variante = nouvelle ressource liée à l'originale). */
export async function openFrameInEditor(item: LibraryItem, asVariant = false) {
  if (item.payload.kind !== "frame") return;
  const f = item.payload.data;
  const community: Record<string, string> = f.communityOriginId ? { communityOriginId: f.communityOriginId, communityOriginName: f.communityOriginName ?? "" } : {};
  const metadata = asVariant ? { originId: item.id, originName: item.name, ...community } : { libraryItemId: item.id, ...(f.originId ? { originId: f.originId, originName: f.originName ?? "" } : {}), ...community };
  await openFramePayloadInEditor(f, asVariant ? `${item.name} (variante)` : item.name, metadata);
}

/** Ouvre des données de cadre dans l'éditeur de cadres (nouvelles copies des calques et images). */
export async function openFramePayloadInEditor(f: FramePayload, title: string, metadata: Record<string, string>) {
  const card = createCard({ name: title, widthMm: f.widthMm, heightMm: f.heightMm, cornerRadiusMm: f.cornerRadiusMm, background: { kind: "none" } });
  card.faces[0]!.layers = structuredClone(f.layers);
  card.metadata = metadata;
  const project = createProject(title, card, "frame");
  project.assets = { ...f.assets };
  for (const [id, d] of Object.entries(f.assetData)) await saveAsset(id, d);
  await startNewProject(project, f.assetData);
}

/** Nouvelle carte prête à remplir : fenêtre d'illustration sous le cadre et textes placés dans ses zones. */
export async function createCardFromFrame(f: FramePayload, name: string) {
  const title = name.trim() || "Cadre";
  const card = buildCardFromFrame(f, title);
  const project = createProject(`Carte — ${title}`.slice(0, 120), card);
  project.assets = { ...f.assets };
  for (const [id, d] of Object.entries(f.assetData)) await saveAsset(id, d);
  await startNewProject(project, f.assetData);
  getState().toast("Carte créée avec ce cadre : importez une image (Ctrl+I ou glisser-déposer) pour remplir la fenêtre d'illustration", "success");
}

export async function createCardFromLibraryFrame(item: LibraryItem) {
  if (item.payload.kind !== "frame") return;
  await createCardFromFrame(item.payload.data, item.name);
}

/** Miniature PNG d'un cadre (rendu réel par le moteur de l'éditeur). */
export async function framePreview(f: FramePayload, widthPx = 360): Promise<string> {
  const face: CardFace = { ...createFace("Cadre", { kind: "none" }), layers: f.layers };
  return faceThumbnail(thumbCard(f.widthMm, f.heightMm, f.cornerRadiusMm), face, f.assetData, widthPx);
}

/* ---------- Modèles ---------- */

export async function applyBuiltInTemplate(typeId: string, styleId: string, mode: "new" | "replace", title?: string) {
  const st = getState();
  if (mode === "new") {
    const built = buildTemplate(typeId, styleId, 63, 88);
    const card = createCard({ background: built.background });
    card.faces[0]!.layers = built.front;
    card.metadata = { cardType: typeId };
    if (built.back) card.faces.push({ ...createFace("Verso", built.background), layers: built.back });
    await startNewProject(createProject(title ?? "Nouvelle carte", card));
    return;
  }
  const card = selectCard(st);
  if (!card) return;
  const built = buildTemplate(typeId, styleId, card.widthMm, card.heightMm);
  const ops: Operation[] = [{ type: "replace_layers", layers: built.front }, { type: "set_background", paint: built.background }];
  // Le verso éventuel est ajouté sur la carte (face active inchangée)
  st.setActiveFace(card.faces[0]!.id);
  if (st.dispatch(ops, "Appliquer un modèle", { select: [] }) && built.back && card.faces.length < 2) {
    st.dispatch([{ type: "add_face", face: { ...createFace("Verso", built.background), layers: built.back } }], "Ajout du verso du modèle");
  }
}

export async function saveCardAsTemplate(name: string): Promise<LibraryItem | null> {
  const st = getState();
  const card = selectCard(st);
  if (!card) return null;
  const all = card.faces.flatMap((f) => f.layers);
  const payload: TemplatePayload = { widthMm: card.widthMm, heightMm: card.heightMm, cornerRadiusMm: card.cornerRadiusMm, faces: structuredClone(card.faces), ...assetsFor(all) };
  const thumb = await thumbnailOf(card, card.faces[0]!, payload.assetData);
  const item = await lib.createItem({ name, payload: { kind: "template", data: payload }, thumbnail: thumb });
  st.toast(`Modèle « ${item.name} » enregistré`, "success");
  return item;
}

export async function applyPersonalTemplate(item: LibraryItem) {
  if (item.payload.kind !== "template") return;
  const t = item.payload.data;
  const card = createCard({ widthMm: t.widthMm, heightMm: t.heightMm, cornerRadiusMm: t.cornerRadiusMm });
  card.faces = t.faces.map((f) => ({ ...structuredClone(f), id: newId("f"), layers: f.layers.map(cloneWithNewIds) }));
  const project = createProject(item.name, card);
  project.assets = { ...t.assets };
  for (const [id, d] of Object.entries(t.assetData)) await saveAsset(id, d);
  await startNewProject(project, t.assetData);
}

/* ---------- Éléments, images, palettes ---------- */

export async function saveSelectionAsElement(name: string): Promise<LibraryItem | null> {
  const st = getState();
  const layers = selectLayers(st);
  const ids = sortByStackOrder(layers, normalizeSelection(layers, st.selectedIds));
  if (!ids.length) {
    st.toast("Sélectionnez d'abord un ou plusieurs calques.", "error");
    return null;
  }
  const sel = ids.map((id) => structuredClone(findLayer(layers, id)!.layer));
  const card = selectCard(st)!;
  const data = { layers: sel, ...assetsFor(sel) };
  const thumb = await thumbnailOf(thumbCard(card.widthMm, card.heightMm, 0), { ...createFace("x", { kind: "none" }), layers: sel }, data.assetData);
  const item = await lib.createItem({ name, payload: { kind: "element", data }, thumbnail: thumb });
  st.toast(`Élément « ${item.name} » enregistré`, "success");
  return item;
}

export async function insertElement(item: LibraryItem) {
  if (item.payload.kind !== "element") return;
  const st = getState();
  const d = item.payload.data;
  const ops = await importAssets(d.assets, d.assetData);
  const copies = d.layers.map(cloneWithNewIds);
  st.dispatch([...ops, ...copies.map((layer) => ({ type: "add_layer" as const, layer }))], `Insérer « ${item.name} »`, { select: copies.map((c) => c.id) });
}

/**
 * Pose une image comme fond de carte : calque verrouillé couvrant toute la face,
 * placé juste au-dessus du contour et du cadre intérieur (sous les zones et les textes).
 */
export async function setImageAsBackground(dataUrl: string, meta: AssetMeta, name = "Fond de carte"): Promise<string | null> {
  const st = getState();
  const face = selectFace(st);
  if (!face) return null;
  const assetId = newId("a");
  await saveAsset(assetId, dataUrl);
  st.addAssetData(assetId, dataUrl);
  const { width: W, height: H } = cardSizeDoc();
  const layer = createImage({ assetId, name, x: 0, y: 0, width: W, height: H });
  layer.crop = coverCrop(meta.width || W, meta.height || H, W, H);
  layer.role = "background";
  layer.locked = true;
  let index = 0;
  face.layers.forEach((l, i) => {
    if (l.role === "outer" || l.role === "inner" || l.role === "background") index = i + 1;
  });
  const ok = st.dispatch([{ type: "add_asset", asset: { ...meta, id: assetId } }, { type: "add_layer", layer, parentId: null, index }], `Fond de carte « ${name} »`, { select: [layer.id] });
  return ok ? layer.id : null;
}

/** Enregistre une image (générée ou importée) dans la bibliothèque personnelle, catégorie Images. */
export async function saveDataUrlToLibrary(dataUrl: string, name: string, tags: string[] = []): Promise<void> {
  const { loadImage } = await import("@/lib/assets/import");
  const img = await loadImage(dataUrl).catch(() => null);
  const mime = /^data:([^;]+)/.exec(dataUrl)?.[1] ?? "image/png";
  const meta: AssetMeta = { id: newId("a"), name: `${name}.png`, mime, width: img?.naturalWidth || 1024, height: img?.naturalHeight || 1536, bytes: Math.round((dataUrl.length * 3) / 4) };
  await lib.createItem({ name, tags, payload: { kind: "image", data: { dataUrl, meta } }, thumbnail: dataUrl.length < 400_000 ? dataUrl : undefined });
}

export async function applyImageItemAsBackground(item: LibraryItem) {
  if (item.payload.kind !== "image") return;
  await setImageAsBackground(item.payload.data.dataUrl, item.payload.data.meta, item.name);
}

export async function insertImageItem(item: LibraryItem) {
  if (item.payload.kind !== "image") return;
  const st = getState();
  const { dataUrl, meta } = item.payload.data;
  const assetId = newId("a");
  await saveAsset(assetId, dataUrl);
  st.addAssetData(assetId, dataUrl);
  const { width: W, height: H } = cardSizeDoc();
  const scale = Math.min(1, (W * 0.8) / (meta.width || 512), (H * 0.8) / (meta.height || 512));
  const w = (meta.width || 512) * scale, h = (meta.height || 512) * scale;
  const layer = createImage({ assetId, name: item.name, x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
  st.dispatch([{ type: "add_asset", asset: { ...meta, id: assetId } }, { type: "add_layer", layer }], `Insérer « ${item.name} »`, { select: [layer.id] });
}

export async function saveImageToLibrary(file: File, tags: string[] = []) {
  const { readAsDataUrl, loadImage, validateImageFile, guessType } = await import("@/lib/assets/import");
  const err = validateImageFile(file);
  if (err) return getState().toast(err, "error");
  const dataUrl = await readAsDataUrl(file);
  const img = await loadImage(dataUrl).catch(() => null);
  if (!img) return getState().toast("Image illisible", "error");
  const meta: AssetMeta = { id: newId("a"), name: file.name, mime: file.type || guessType(file.name), width: img.naturalWidth || 512, height: img.naturalHeight || 512, bytes: file.size };
  await lib.createItem({ name: file.name.replace(/\.[^.]+$/, ""), tags, payload: { kind: "image", data: { dataUrl, meta } }, thumbnail: dataUrl.length < 400_000 ? dataUrl : undefined });
  getState().toast(`Image « ${file.name} » ajoutée à la bibliothèque`, "success");
}

export async function savePalette(name: string, colors: string[]) {
  if (!colors.length) return getState().toast("La palette est vide : ajoutez des couleurs favorites.", "error");
  await lib.createItem({ name, payload: { kind: "palette", data: { colors: [...colors] } } });
  getState().toast(`Palette « ${name} » enregistrée`, "success");
  window.dispatchEvent(new Event("arcana:library-changed"));
}

export function isFrameProject(): boolean {
  return selectProject(getState())?.kind === "frame";
}

export type { Card };
