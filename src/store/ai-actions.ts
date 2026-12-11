"use client";
/**
 * Actions de l'assistant IA côté navigateur.
 *
 * Système A : les réponses du modèle deviennent des opérations validées sur
 * une copie, présentées à l'utilisateur, puis appliquées en une seule étape
 * d'historique (annulable).
 * Système B : les images générées ou retouchées deviennent des calques image
 * (matriciels) ; l'original d'une image retouchée est conservé en version.
 */
import { aiPost, AiRequestError, fetchAiStatus, toPng } from "@/lib/ai/client";
import { buildFaceContext, serializeFaceContext } from "@/lib/ai/context";
import { AiProposalError, completeLayers, diffFaces, dryRun, toOperations } from "@/lib/ai/convert";
import { analysisToLayers, buildCardFromPlan, coverCrop, findArtZone, textPlanOperations } from "@/lib/ai/build";
import type {
  AnalysisResult,
  CreatePlan,
  EditPlan,
  FrameImageProposal,
  FrameImageResponse,
  FramePlan,
  ImageGenerateRequest,
  ImageResponse,
  TextPlan,
} from "@/lib/ai/protocol";
import { createCard, createFace, createGroup, createImage, createProject, createRect } from "@/lib/document/factory";
import { newId } from "@/lib/document/ids";
import { findLayer } from "@/lib/document/tree";
import type { Card, CardFace, ImageLayer, Layer, Project } from "@/lib/document/types";
import { mmToDoc } from "@/lib/geometry/units";
import { saveAsset } from "@/lib/storage/db";
import { faceThumbnail } from "@/components/canvas/offscreen";
import { getState, selectCard, selectFace, selectProject } from "./editor";
import { startNewProject } from "./persistence";
import { fixFaceLayout } from "@/lib/layout/fit";
import { measureTextHeight } from "@/components/canvas/measure";
import { saveDataUrlToLibrary, setImageAsBackground } from "./library-actions";
import { useAi, type Proposal } from "./ai";

const msgId = () => newId("m");

export function errorText(e: unknown): string {
  if (e instanceof AiRequestError || e instanceof AiProposalError) return e.message;
  return e instanceof Error ? e.message : String(e);
}

export async function refreshAiStatus() {
  try {
    useAi.getState().setStatus(await fetchAiStatus());
  } catch (e) {
    useAi.getState().setStatus(null, errorText(e));
  }
}

function currentScope() {
  const st = getState();
  if (!st.activeCardId || !st.activeFaceId) return null;
  return { cardId: st.activeCardId, faceId: st.activeFaceId };
}

function faceOf(project: Project, scope: { cardId: string; faceId: string }): CardFace | null {
  return project.cards.find((c) => c.id === scope.cardId)?.faces.find((f) => f.id === scope.faceId) ?? null;
}

/* ------------------------------------------------------------------ */
/* Système A : conversation → proposition                               */
/* ------------------------------------------------------------------ */

export async function sendAssist(instruction: string): Promise<void> {
  const ai = useAi.getState();
  const st = getState();
  const project = selectProject(st);
  const card = selectCard(st);
  const face = selectFace(st);
  const scope = currentScope();
  if (!project || !card || !face || !scope) return;
  const text = instruction.trim();
  if (!text || ai.busy) return;
  // Historique de conversation (texte seul) pour garder le fil
  const history = ai.messages
    .filter((m) => m.role !== "error")
    .slice(-10)
    .map((m) => ({ role: m.role as "user" | "assistant", text: m.text.slice(0, 2000) }));
  ai.push({ id: msgId(), role: "user", text });
  ai.setBusy(true);
  try {
    const context = serializeFaceContext(buildFaceContext(card, face, st.selectedIds));
    const { plan } = await aiPost<{ plan: EditPlan }>("assist", { instruction: text, history, selection: st.selectedIds, context });
    // La carte a pu changer pendant l'attente : on calcule sur l'état actuel.
    const base = selectProject(getState()) ?? project;
    const baseFace = faceOf(base, scope);
    if (!baseFace) throw new AiProposalError("La face de carte a changé pendant la demande.");
    if (plan.operations.length === 0) {
      ai.push({ id: msgId(), role: "assistant", text: plan.reply || "Aucune modification proposée.", imageTasks: plan.imageTasks });
      return;
    }
    const ops = toOperations(plan.operations, base, scope);
    const after = dryRun(base, scope, ops);
    const afterFace = faceOf(after, scope)!;
    const d = diffFaces(baseFace, afterFace);
    const p: Proposal = {
      id: newId("p"),
      label: text.length > 60 ? `${text.slice(0, 57)}…` : text,
      ops,
      scope,
      baseProject: base,
      added: d.added.map((l) => ({ id: l.id, name: l.name })),
      removed: d.removed.map((l) => ({ id: l.id, name: l.name })),
      modified: d.modified.map((l) => ({ id: l.id, name: l.name })),
      backgroundChanged: d.backgroundChanged,
      status: "pending",
    };
    ai.setProposal(p);
    ai.push({ id: msgId(), role: "assistant", text: plan.reply || "Voici ma proposition.", proposalId: p.id, imageTasks: plan.imageTasks });
  } catch (e) {
    ai.push({ id: msgId(), role: "error", text: errorText(e) });
  } finally {
    ai.setBusy(false);
  }
}

async function thumbOf(project: Project, scope: { cardId: string; faceId: string }): Promise<string | null> {
  const card = project.cards.find((c) => c.id === scope.cardId);
  const face = card?.faces.find((f) => f.id === scope.faceId);
  if (!card || !face) return null;
  try {
    return await faceThumbnail(card, face, getState().assets, 420);
  } catch {
    return null;
  }
}

export async function applyProposal(id: string): Promise<boolean> {
  const ai = useAi.getState();
  const p = ai.proposals[id];
  const st = getState();
  const project = selectProject(st);
  if (!p || p.status !== "pending" || !project) return false;
  // Si la carte a changé depuis la proposition, on revalide sur l'état actuel.
  if (project !== p.baseProject) {
    try {
      dryRun(project, p.scope, p.ops);
    } catch (e) {
      st.toast(`Proposition devenue invalide : ${errorText(e)}`, "error");
      return false;
    }
  }
  if (st.activeCardId !== p.scope.cardId || st.activeFaceId !== p.scope.faceId) st.setActiveFace(p.scope.faceId);
  const before = await thumbOf(project, p.scope);
  const ok = getState().dispatch(p.ops, `IA : ${p.label}`, { select: [...p.modified, ...p.added].map((c) => c.id) });
  if (!ok) return false;
  const h = getState().history!;
  ai.patchProposal(id, { status: "applied", historyPointer: h.pointer });
  const after = await thumbOf(selectProject(getState())!, p.scope);
  if (before && after) ai.setComparison({ label: p.label, before, after });
  return true;
}

export function rejectProposal(id: string) {
  useAi.getState().patchProposal(id, { status: "rejected" });
}

/** Annule une proposition appliquée si elle est encore la dernière étape. */
export function undoProposal(id: string): boolean {
  const p = useAi.getState().proposals[id];
  const h = getState().history;
  if (!p || p.status !== "applied" || !h) return false;
  if (h.pointer !== p.historyPointer) {
    getState().toast("D'autres modifications ont suivi : utilisez l'historique pour revenir en arrière.", "info");
    return false;
  }
  getState().undo();
  useAi.getState().patchProposal(id, { status: "undone" });
  return true;
}

/* ------------------------------------------------------------------ */
/* Images (système B)                                                   */
/* ------------------------------------------------------------------ */

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Image générée illisible"));
    i.src = src;
  });
}

async function storeAsset(data: string, mime: string, name: string) {
  const dataUrl = `data:${mime};base64,${data}`;
  const img = await loadImg(dataUrl);
  const assetId = newId("a");
  await saveAsset(assetId, dataUrl);
  getState().addAssetData(assetId, dataUrl);
  const meta = { id: assetId, name: name.slice(0, 300), mime, width: img.naturalWidth, height: img.naturalHeight, bytes: Math.round((data.length * 3) / 4) };
  return { assetId, meta, width: img.naturalWidth, height: img.naturalHeight };
}

export async function generateImages(req: Partial<ImageGenerateRequest> & { prompt: string }): Promise<ImageResponse> {
  return aiPost<ImageResponse>("image/generate", req);
}

/**
 * Ajoute une image générée comme calque. `placement` "art" : couvre la zone
 * d'illustration (recadrage centré) et se place juste au-dessus d'elle.
 */
export async function insertGeneratedImage(img: { data: string; mime: string }, name: string, placement: "art" | "center" = "art"): Promise<string | null> {
  const st = getState();
  const card = selectCard(st);
  const face = selectFace(st);
  if (!card || !face) return null;
  const a = await storeAsset(img.data, img.mime, `${name}.png`);
  const W = mmToDoc(card.widthMm);
  const H = mmToDoc(card.heightMm);
  const zone = placement === "art" ? findArtZone(face.layers) : null;
  let layer: ImageLayer;
  let index: number | undefined;
  if (zone) {
    layer = createImage({ assetId: a.assetId, name, x: zone.x, y: zone.y, width: zone.width, height: zone.height });
    layer.crop = coverCrop(a.width, a.height, zone.width, zone.height);
    layer.rotation = zone.rotation;
    if (zone.type === "rect") layer.cornerRadius = zone.cornerRadius;
    layer.role = "art";
    index = face.layers.findIndex((l) => l.id === zone.id) + 1;
  } else {
    const k = Math.min((W * 0.8) / a.width, (H * 0.8) / a.height);
    layer = createImage({ assetId: a.assetId, name, x: (W - a.width * k) / 2, y: (H - a.height * k) / 2, width: a.width * k, height: a.height * k });
  }
  const ok = getState().dispatch(
    [
      { type: "add_asset", asset: a.meta },
      { type: "add_layer", layer, parentId: null, ...(index !== undefined ? { index } : {}) },
    ],
    `IA : illustration « ${name} »`,
    { select: [layer.id] },
  );
  return ok ? layer.id : null;
}

export interface RetouchInput {
  layerId: string;
  mode: "edit" | "remove_background" | "sharpen" | "style";
  instruction: string;
  /** Masque à la taille de l'image envoyée (alpha 0 = zone à modifier) */
  mask: HTMLCanvasElement | null;
}

/** Image source d'un calque, convertie en PNG prête à être retouchée. */
export async function retouchSource(layerId: string) {
  const st = getState();
  const l = findLayer(selectFace(st)?.layers ?? [], layerId)?.layer;
  if (!l || l.type !== "image") throw new Error("Sélectionnez un calque image.");
  const src = st.assets[l.assetId];
  if (!src) throw new Error("Image non chargée.");
  return { layer: l, ...(await toPng(src)) };
}

export async function requestRetouch(input: RetouchInput): Promise<ImageResponse> {
  const { data, width, height } = await retouchSource(input.layerId);
  let mask: string | null = null;
  if (input.mask) {
    if (input.mask.width !== width || input.mask.height !== height) throw new Error("Le masque ne correspond pas à l'image.");
    mask = input.mask.toDataURL("image/png").split(",")[1]!;
  }
  return aiPost<ImageResponse>("image/edit", { image: data, mask, instruction: input.instruction, mode: input.mode });
}

/** Remplace l'image du calque par la retouche ; l'image précédente devient une version. */
export async function applyRetouch(layerId: string, img: { data: string; mime: string }, label: string): Promise<boolean> {
  const st = getState();
  const face = selectFace(st);
  const before = findLayer(face?.layers ?? [], layerId)?.layer;
  if (!before || before.type !== "image") return false;
  const project = selectProject(st)!;
  const scope = currentScope()!;
  const thumbBefore = await thumbOf(project, scope);
  const a = await storeAsset(img.data, img.mime, `${before.name} — ${label}.png`);
  const versions = [...before.versions, { assetId: before.assetId, label: `Avant : ${label}`.slice(0, 200), createdAt: new Date().toISOString() }].slice(-50);
  const ok = getState().dispatch(
    [
      { type: "add_asset", asset: a.meta },
      { type: "update_layer", targetId: layerId, patch: { assetId: a.assetId, versions } },
    ],
    `IA : retouche « ${label} »`,
    { select: [layerId] },
  );
  if (ok) {
    const thumbAfter = await thumbOf(selectProject(getState())!, scope);
    if (thumbBefore && thumbAfter) useAi.getState().setComparison({ label: `Retouche : ${label}`, before: thumbBefore, after: thumbAfter });
  }
  return ok;
}

/** Revient à une version antérieure ; l'image actuelle est conservée comme version. */
export function restoreImageVersion(layerId: string, index: number): boolean {
  const l = findLayer(selectFace(getState())?.layers ?? [], layerId)?.layer;
  if (!l || l.type !== "image") return false;
  const v = l.versions[index];
  if (!v) return false;
  const versions = l.versions.filter((_, i) => i !== index);
  versions.push({ assetId: l.assetId, label: "Version remplacée", createdAt: new Date().toISOString() });
  return getState().dispatch([{ type: "update_layer", targetId: layerId, patch: { assetId: v.assetId, versions } }], "Restaurer une version de l'image");
}

/* ------------------------------------------------------------------ */
/* Création complète                                                    */
/* ------------------------------------------------------------------ */

export async function requestCreatePlan(instruction: string, widthMm = 63, heightMm = 88): Promise<CreatePlan> {
  const { plan } = await aiPost<{ plan: CreatePlan }>("create", { instruction, widthMm, heightMm });
  return plan;
}

/** Ouvre la carte construite ; génère l'illustration si demandé et possible. */
/** Vérifie et corrige la mise en page d'une face (mesure réelle du texte par Konva). */
export async function checkLayout(layers: Layer[], widthMm: number, heightMm: number) {
  if (typeof document !== "undefined" && document.fonts?.ready) await document.fonts.ready;
  return fixFaceLayout(layers, mmToDoc(widthMm), mmToDoc(heightMm), measureTextHeight);
}

/** Carte construite à partir du plan, puis vérifiée (débordements, chevauchements, marges). */
export async function buildCheckedCard(plan: CreatePlan, widthMm = 63, heightMm = 88) {
  const built = buildCardFromPlan(plan, widthMm, heightMm);
  const face = built.card.faces[0]!;
  const r = await checkLayout(face.layers, widthMm, heightMm);
  face.layers = r.layers;
  const warnings = [...r.warnings, ...(built.unknownShapes?.length ? [`Formes inconnues ignorées : ${built.unknownShapes.join(", ")}.`] : [])];
  return { card: built.card, title: built.title, fixes: r.fixes, warnings };
}

export interface CreatedCardResult {
  illustration: "done" | "skipped" | string;
  background: "done" | "skipped" | string;
  fixes: string[];
  warnings: string[];
}

const BACKGROUND_SUFFIX = " Full-bleed trading card background, flat front view, seamless decorative texture, no central subject, no text, no letters, no frame, no border.";

/** Génère un fond de carte (OpenAI), le pose sur la carte courante et l'enregistre dans la bibliothèque personnelle. */
export async function generateCardBackground(prompt: string, name: string): Promise<void> {
  const res = await generateImages({ prompt: prompt + BACKGROUND_SUFFIX, size: "1024x1536", count: 1 });
  const img = res.images[0]!;
  const dataUrl = `data:${img.mime};base64,${img.data}`;
  const el = await loadImg(dataUrl);
  const meta = { id: newId("a"), name: `${name}.png`, mime: img.mime, width: el.naturalWidth, height: el.naturalHeight, bytes: Math.round((img.data.length * 3) / 4) };
  await setImageAsBackground(dataUrl, meta, name);
  await saveDataUrlToLibrary(dataUrl, name, ["fond", "ia"]);
}

export async function openCreatedCard(plan: CreatePlan, opts: { widthMm?: number; heightMm?: number; illustration: boolean; background?: boolean }): Promise<CreatedCardResult> {
  const { card, title, fixes, warnings } = await buildCheckedCard(plan, opts.widthMm ?? 63, opts.heightMm ?? 88);
  await startNewProject(createProject(title, card));
  const out: CreatedCardResult = { illustration: "skipped", background: "skipped", fixes, warnings };
  if (opts.illustration && plan.illustrationPrompt.trim()) {
    const zone = findArtZone(card.faces[0]!.layers);
    const ratio = zone ? zone.width / zone.height : 1;
    const size = ratio > 1.2 ? "1536x1024" : ratio < 0.8 ? "1024x1536" : "1024x1024";
    try {
      const res = await generateImages({ prompt: plan.illustrationPrompt, size, count: 1 });
      await insertGeneratedImage(res.images[0]!, "Illustration IA", "art");
      out.illustration = "done";
    } catch (e) {
      out.illustration = errorText(e);
    }
  }
  if (opts.background && plan.backgroundPrompt.trim()) {
    try {
      await generateCardBackground(plan.backgroundPrompt, `Fond — ${title}`.slice(0, 80));
      out.background = "done";
    } catch (e) {
      out.background = errorText(e);
    }
  }
  return out;
}

/** Vérifie la face courante et applique les corrections en une seule étape annulable. */
export async function verifyCurrentLayout(): Promise<{ fixes: string[]; warnings: string[] } | null> {
  const st = getState();
  const card = selectCard(st);
  const face = selectFace(st);
  if (!card || !face) return null;
  const r = await checkLayout(face.layers, card.widthMm, card.heightMm);
  if (r.fixes.length) getState().dispatch([{ type: "replace_layers", layers: r.layers }], "Vérification de la mise en page");
  return { fixes: r.fixes, warnings: r.warnings };
}

/* ------------------------------------------------------------------ */
/* Cadres                                                               */
/* ------------------------------------------------------------------ */

export interface FrameCandidate {
  name: string;
  description: string;
  layers: Layer[] | null;
  error: string | null;
  thumbnail: string | null;
}

function frameCard(widthMm: number, heightMm: number, cornerRadiusMm: number): Card {
  return createCard({ widthMm, heightMm, cornerRadiusMm, background: { kind: "none" } });
}

export async function requestFrames(instruction: string, count: number, widthMm: number, heightMm: number): Promise<FrameCandidate[]> {
  const { plan } = await aiPost<{ plan: FramePlan }>("frame", { instruction, count, widthMm, heightMm });
  const card = frameCard(widthMm, heightMm, 3);
  const out: FrameCandidate[] = [];
  for (const p of plan.proposals) {
    try {
      const layers = completeLayers(p.layersJson);
      if (layers.length === 0) throw new AiProposalError("proposition vide");
      // Validation complète par le moteur d'opérations
      const proj = createProject("x", card, "frame");
      const scope = { cardId: card.id, faceId: card.faces[0]!.id };
      dryRun(proj, scope, [{ type: "replace_layers", layers }]);
      const thumbnail = await faceThumbnail(card, { ...createFace("Cadre", { kind: "none" }), layers }, {}, 220).catch(() => null);
      out.push({ name: p.name, description: p.description, layers, error: null, thumbnail });
    } catch (e) {
      out.push({ name: p.name, description: p.description, layers: null, error: errorText(e), thumbnail: null });
    }
  }
  return out;
}

/** Ouvre la proposition choisie dans l'éditeur de cadres (calques vectoriels éditables). */
export async function openFrameCandidate(c: FrameCandidate, widthMm: number, heightMm: number) {
  if (!c.layers) return;
  const card = frameCard(widthMm, heightMm, 3);
  card.name = c.name;
  card.faces[0]!.layers = structuredClone(c.layers);
  card.metadata = { generatedBy: "ia", description: c.description.slice(0, 500) };
  await startNewProject(createProject(c.name || "Cadre IA", card, "frame"));
}

/* Cadres en image : brief de Claude, dessin d'OpenAI */

export interface ImageFrameCandidate extends FrameImageProposal {
  dataUrl: string | null;
}

export async function requestImageFrames(instruction: string, count: number, widthMm: number, heightMm: number, cutArtWindow = true): Promise<{ reply: string; candidates: ImageFrameCandidate[]; briefModel: string; imageModel: string }> {
  const res = await aiPost<FrameImageResponse>("frame/image", { instruction, count, widthMm, heightMm, cutArtWindow });
  return {
    reply: res.reply,
    briefModel: res.briefModel,
    imageModel: res.imageModel,
    candidates: res.proposals.map((p) => ({ ...p, dataUrl: p.image ? `data:${p.image.mime};base64,${p.image.data}` : null })),
  };
}

/**
 * Ouvre un cadre image dans l'éditeur de cadres : l'image couvre toute la carte
 * (calque verrouillé) et une zone « illustration » éditable est placée dessous,
 * à l'emplacement de la fenêtre découpée.
 */
export async function openImageFrameCandidate(c: ImageFrameCandidate, widthMm: number, heightMm: number) {
  if (!c.image) return;
  const card = frameCard(widthMm, heightMm, 3);
  card.name = c.name;
  const W = mmToDoc(widthMm);
  const H = mmToDoc(heightMm);
  const a = await storeImageAsset(c.image.data, c.image.mime, `${c.name || "cadre"}.png`);
  const art = createRect({ name: "Zone d'illustration", x: c.artWindow.x * W, y: c.artWindow.y * H, width: c.artWindow.width * W, height: c.artWindow.height * H });
  art.fill = { kind: "none" }; // fenêtre transparente : l'illustration de la carte apparaîtra dessous
  art.stroke = { ...art.stroke, enabled: false, width: 0 };
  art.role = "art";
  const frame = createImage({ assetId: a.assetId, name: `Cadre (image IA) — ${c.name}`.slice(0, 120), x: 0, y: 0, width: W, height: H });
  frame.role = "outer";
  frame.locked = true;
  card.faces[0]!.layers = [art, frame];
  card.metadata = { generatedBy: "ia", description: c.description.slice(0, 500), prompt: c.imagePrompt.slice(0, 2000) };
  const project = createProject(c.name || "Cadre IA", card, "frame");
  project.assets[a.assetId] = a.meta;
  await startNewProject(project, { [a.assetId]: a.dataUrl });
}

async function storeImageAsset(data: string, mime: string, name: string) {
  const dataUrl = `data:${mime};base64,${data}`;
  const img = await loadImg(dataUrl);
  const assetId = newId("a");
  await saveAsset(assetId, dataUrl);
  const meta = { id: assetId, name: name.slice(0, 300), mime, width: img.naturalWidth, height: img.naturalHeight, bytes: Math.round((data.length * 3) / 4) };
  return { assetId, meta, dataUrl };
}

/* ------------------------------------------------------------------ */
/* Analyse de référence                                                 */
/* ------------------------------------------------------------------ */

export async function requestAnalysis(file: File, note: string): Promise<AnalysisResult> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Formats acceptés : PNG, JPEG ou WebP.");
  if (file.size > 12 * 1024 * 1024) throw new Error("Image trop lourde (12 Mo maximum).");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Lecture impossible"));
    r.readAsDataURL(file);
  });
  // Réduction raisonnable avant envoi
  const png = await toPng(dataUrl, 1568);
  const { analysis } = await aiPost<{ analysis: AnalysisResult }>("analyze", { image: png.data, mime: "image/png", note });
  return analysis;
}

export async function analysisPreview(a: AnalysisResult, widthMm = 63, heightMm = 88): Promise<string | null> {
  const card = createCard({ widthMm, heightMm, background: /^#[0-9a-f]{6}$/i.test(a.background) ? { kind: "solid", color: a.background } : { kind: "none" } });
  return faceThumbnail(card, { ...card.faces[0]!, layers: analysisToLayers(a, widthMm, heightMm) }, {}, 220).catch(() => null);
}

export async function applyAnalysis(a: AnalysisResult, mode: "new-card" | "new-frame" | "current") {
  if (mode === "current") {
    const card = selectCard(getState());
    if (!card) return;
    const group = createGroup(analysisToLayers(a, card.widthMm, card.heightMm), "Composition analysée (IA)");
    getState().dispatch([{ type: "add_layer", layer: group }], "IA : composition d'après une référence", { select: [group.id] });
    return;
  }
  const card = createCard({ background: mode === "new-card" && /^#[0-9a-f]{6}$/i.test(a.background) ? { kind: "solid", color: a.background } : { kind: "none" } });
  card.faces[0]!.layers = analysisToLayers(a, card.widthMm, card.heightMm);
  card.metadata = { analysis: a.summary.slice(0, 1000) };
  await startNewProject(createProject(mode === "new-frame" ? "Cadre d'après référence" : "Carte d'après référence", card, mode === "new-frame" ? "frame" : "card"));
}

/* ------------------------------------------------------------------ */
/* Textes                                                               */
/* ------------------------------------------------------------------ */

export async function requestTexts(brief: string): Promise<TextPlan> {
  const face = selectFace(getState());
  const current: Record<string, string> = {};
  if (face) {
    const roles: [string, string][] = [["title", "nom"], ["type", "type"], ["text", "capacités"], ["flavor", "ambiance"], ["stats", "statistiques"]];
    const walk = (ls: Layer[]) => ls.forEach((l) => {
      if (l.type === "text") {
        const r = roles.find(([role]) => role === l.role);
        if (r && !current[r[1]]) current[r[1]] = l.text.slice(0, 1500);
      }
      if (l.type === "group") walk(l.children);
    });
    walk(face.layers);
  }
  const { text } = await aiPost<{ text: TextPlan }>("text", { brief, current });
  return text;
}

export function applyTexts(plan: TextPlan, fields: (keyof TextPlan)[]): { applied: number; missing: string[] } {
  const face = selectFace(getState());
  if (!face) return { applied: 0, missing: [] };
  const { ops, missing } = textPlanOperations(face, plan, fields);
  if (ops.length) getState().dispatch(ops, "IA : contenu textuel", { select: ops.map((o) => (o.type === "update_layer" ? o.targetId : "")).filter(Boolean) });
  return { applied: ops.length, missing };
}
