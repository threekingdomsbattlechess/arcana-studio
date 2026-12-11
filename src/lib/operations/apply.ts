import { produce, type Draft } from "immer";
import { cardFaceSchema, cardSchema, collectionSchema, formatZodError, guideSchema, layerSchema, paintSchema } from "../document/schema";
import { findLayer, isDescendantOf } from "../document/tree";
import type { Card, CardFace, GroupLayer, Id, Layer, Project } from "../document/types";
import { createGroup } from "../document/factory";
import { OperationError, type Operation, type OperationScope } from "./types";

/** Propriétés qu'aucune opération ne peut réécrire directement. */
const PROTECTED_PROPS = new Set(["id", "type", "children"]);

function fail(msg: string, i: number): never {
  throw new OperationError(msg, i);
}

function getFace(project: Draft<Project>, scope: OperationScope, i: number): { card: Draft<Card>; face: Draft<CardFace> } {
  const card = project.cards.find((c) => c.id === scope.cardId);
  if (!card) fail(`Carte introuvable : ${scope.cardId}`, i);
  const face = card.faces.find((f) => f.id === scope.faceId);
  if (!face) fail(`Face introuvable : ${scope.faceId}`, i);
  return { card, face };
}

function validateLayer(layer: Layer, i: number): void {
  const res = layerSchema.safeParse(layer);
  if (!res.success) fail(`Calque « ${layer.name} » invalide — ${formatZodError(res.error)}`, i);
}

function setByPath(target: Record<string, unknown>, path: string, value: unknown, i: number): void {
  const parts = path.split(".");
  if (parts.length === 0 || parts.some((p) => p === "" || p === "__proto__" || p === "constructor" || p === "prototype")) {
    fail(`Propriété invalide : ${path}`, i);
  }
  if (PROTECTED_PROPS.has(parts[0]!)) fail(`La propriété « ${parts[0]} » ne peut pas être modifiée`, i);
  let cur: Record<string, unknown> = target;
  for (let k = 0; k < parts.length - 1; k++) {
    const next = cur[parts[k]!];
    if (typeof next !== "object" || next === null) fail(`Chemin de propriété inexistant : ${path}`, i);
    cur = next as Record<string, unknown>;
  }
  const last = parts[parts.length - 1]!;
  if (!(last in cur)) fail(`Propriété inconnue : ${path}`, i);
  cur[last] = structuredClone(value) as unknown;
}

function siblingsOf(face: Draft<CardFace>, parentId: Id | null | undefined, i: number): Layer[] {
  if (!parentId) return face.layers as Layer[];
  const loc = findLayer(face.layers as Layer[], parentId);
  if (!loc || loc.layer.type !== "group") fail(`Groupe parent introuvable : ${parentId}`, i);
  return (loc.layer as GroupLayer).children;
}

function collectAllIds(layers: Layer[], out = new Set<Id>()): Set<Id> {
  for (const l of layers) {
    out.add(l.id);
    if (l.type === "group") collectAllIds(l.children, out);
  }
  return out;
}

/**
 * Convertit les coordonnées d'un enfant du repère de son groupe vers le repère du parent du groupe.
 * Ordre Konva : translation → rotation → échelle.
 */
export function bakeGroupTransform(child: Layer, group: Pick<GroupLayer, "x" | "y" | "rotation" | "scaleX" | "scaleY">): Layer {
  const rad = (group.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const tf = (px: number, py: number) => {
    const sx = px * group.scaleX;
    const sy = py * group.scaleY;
    return { x: group.x + sx * cos - sy * sin, y: group.y + sx * sin + sy * cos };
  };
  const flipSign = Math.sign(group.scaleX) * Math.sign(group.scaleY);
  if (child.type === "group") {
    const p = tf(child.x, child.y);
    return {
      ...child,
      x: p.x,
      y: p.y,
      rotation: child.rotation * flipSign + group.rotation,
      scaleX: child.scaleX * group.scaleX,
      scaleY: child.scaleY * group.scaleY,
    };
  }
  const cx = child.x + child.width / 2;
  const cy = child.y + child.height / 2;
  const c = tf(cx, cy);
  const w = child.width * Math.abs(group.scaleX);
  const h = child.height * Math.abs(group.scaleY);
  return {
    ...child,
    x: c.x - w / 2,
    y: c.y - h / 2,
    width: w,
    height: h,
    rotation: child.rotation * flipSign + group.rotation,
    flipX: group.scaleX < 0 ? !child.flipX : child.flipX,
    flipY: group.scaleY < 0 ? !child.flipY : child.flipY,
  };
}

function applyOne(project: Draft<Project>, scope: OperationScope, op: Operation, i: number): void {
  switch (op.type) {
    case "set_title": {
      const title = op.title.trim();
      if (!title) fail("Le titre du projet ne peut pas être vide", i);
      project.title = title.slice(0, 200);
      return;
    }
    case "add_asset": {
      project.assets[op.asset.id] = op.asset;
      return;
    }
    case "update_card": {
      const card = op.cardId ? project.cards.find((c) => c.id === op.cardId) : getFace(project, scope, i).card;
      if (!card) fail(`Carte introuvable : ${op.cardId}`, i);
      const patch = { ...op.patch } as Record<string, unknown>;
      for (const k of Object.keys(patch)) if (!["name", "widthMm", "heightMm", "cornerRadiusMm", "bleedMm", "safeMarginMm", "metadata"].includes(k)) fail(`Propriété de carte non modifiable : ${k}`, i);
      Object.assign(card, patch);
      const res = cardSchema.safeParse(card);
      if (!res.success) fail(`Carte invalide — ${formatZodError(res.error)}`, i);
      return;
    }
    case "set_background": {
      const face = op.cardId
        ? project.cards.find((c) => c.id === op.cardId)?.faces.find((f, k) => (op.faceId ? f.id === op.faceId : k === 0))
        : getFace(project, scope, i).face;
      if (!face) fail(`Face introuvable : ${op.cardId}`, i);
      const res = paintSchema.safeParse(op.paint);
      if (!res.success) fail(`Fond invalide — ${formatZodError(res.error)}`, i);
      face.background = res.data;
      return;
    }
    case "add_guide": {
      const { face } = getFace(project, scope, i);
      const res = guideSchema.safeParse(op.guide);
      if (!res.success) fail(`Repère invalide — ${formatZodError(res.error)}`, i);
      face.guides.push(res.data);
      return;
    }
    case "update_guide": {
      const { face } = getFace(project, scope, i);
      const g = face.guides.find((x) => x.id === op.guideId);
      if (!g) fail(`Repère introuvable : ${op.guideId}`, i);
      if (!Number.isFinite(op.position)) fail("Position de repère invalide", i);
      g.position = op.position;
      return;
    }
    case "remove_guide": {
      const { face } = getFace(project, scope, i);
      face.guides = face.guides.filter((g) => g.id !== op.guideId);
      return;
    }
    case "add_layer": {
      const { face } = getFace(project, scope, i);
      validateLayer(op.layer, i);
      const existing = collectAllIds(face.layers as Layer[]);
      for (const id of collectAllIds([op.layer])) {
        if (existing.has(id)) fail(`Identifiant déjà utilisé : ${id}`, i);
      }
      const siblings = siblingsOf(face, op.parentId, i);
      const index = op.index === undefined ? siblings.length : Math.max(0, Math.min(siblings.length, op.index));
      siblings.splice(index, 0, structuredClone(op.layer));
      return;
    }
    case "remove_layer": {
      const { face } = getFace(project, scope, i);
      const loc = findLayer(face.layers as Layer[], op.targetId);
      if (!loc) fail(`Calque introuvable : ${op.targetId}`, i);
      loc.siblings.splice(loc.index, 1);
      return;
    }
    case "set_property": {
      const { face } = getFace(project, scope, i);
      const loc = findLayer(face.layers as Layer[], op.targetId);
      if (!loc) fail(`Calque introuvable : ${op.targetId}`, i);
      setByPath(loc.layer as unknown as Record<string, unknown>, op.property, op.value, i);
      validateLayer(loc.layer, i);
      return;
    }
    case "update_layer": {
      const { face } = getFace(project, scope, i);
      const loc = findLayer(face.layers as Layer[], op.targetId);
      if (!loc) fail(`Calque introuvable : ${op.targetId}`, i);
      for (const [key, value] of Object.entries(op.patch)) {
        setByPath(loc.layer as unknown as Record<string, unknown>, key, value, i);
      }
      validateLayer(loc.layer, i);
      return;
    }
    case "move_layer": {
      const { face } = getFace(project, scope, i);
      const layers = face.layers as Layer[];
      const loc = findLayer(layers, op.targetId);
      if (!loc) fail(`Calque introuvable : ${op.targetId}`, i);
      if (op.parentId && isDescendantOf(layers, op.parentId, op.targetId)) {
        fail("Impossible de placer un groupe dans lui-même", i);
      }
      const [moved] = loc.siblings.splice(loc.index, 1);
      const target = siblingsOf(face, op.parentId, i);
      const index = Math.max(0, Math.min(target.length, op.index));
      target.splice(index, 0, moved!);
      return;
    }
    case "group_layers": {
      const { face } = getFace(project, scope, i);
      const layers = face.layers as Layer[];
      if (op.targetIds.length === 0) fail("Aucun calque à regrouper", i);
      const locs = op.targetIds.map((id) => {
        const loc = findLayer(layers, id);
        if (!loc) fail(`Calque introuvable : ${id}`, i);
        return loc;
      });
      const parentId = locs[0]!.parent?.id ?? null;
      if (locs.some((l) => (l.parent?.id ?? null) !== parentId)) {
        fail("Les calques à regrouper doivent avoir le même parent", i);
      }
      const siblings = locs[0]!.siblings;
      const indices = locs.map((l) => l.index).sort((a, b) => a - b);
      const insertAt = indices[indices.length - 1]! - (indices.length - 1);
      const children: Layer[] = [];
      for (let k = indices.length - 1; k >= 0; k--) {
        children.unshift(siblings.splice(indices[k]!, 1)[0]!);
      }
      const group = createGroup(children, op.name ?? "Groupe");
      group.id = op.groupId;
      if (collectAllIds(layers).has(op.groupId)) fail(`Identifiant déjà utilisé : ${op.groupId}`, i);
      siblings.splice(insertAt, 0, group);
      return;
    }
    case "ungroup": {
      const { face } = getFace(project, scope, i);
      const loc = findLayer(face.layers as Layer[], op.targetId);
      if (!loc || loc.layer.type !== "group") fail("Le calque à dissocier n'est pas un groupe", i);
      const group = loc.layer as GroupLayer;
      const baked = group.children.map((c) => {
        const b = bakeGroupTransform(c as Layer, group);
        return { ...b, opacity: b.opacity * group.opacity, visible: b.visible && group.visible };
      });
      loc.siblings.splice(loc.index, 1, ...baked);
      return;
    }
    case "add_face": {
      const card = project.cards.find((c) => c.id === scope.cardId);
      if (!card) fail(`Carte introuvable : ${scope.cardId}`, i);
      if (card.faces.length >= 2) fail("Une carte a au plus deux faces (recto et verso)", i);
      const res = cardFaceSchema.safeParse(op.face);
      if (!res.success) fail(`Face invalide — ${formatZodError(res.error)}`, i);
      if (card.faces.some((f) => f.id === op.face.id)) fail(`Identifiant déjà utilisé : ${op.face.id}`, i);
      card.faces.push(structuredClone(op.face));
      return;
    }
    case "remove_face": {
      const card = project.cards.find((c) => c.id === scope.cardId);
      if (!card) fail(`Carte introuvable : ${scope.cardId}`, i);
      if (card.faces.length <= 1) fail("Impossible de supprimer la dernière face", i);
      if (card.faces[0]!.id === op.faceId) fail("Le recto ne peut pas être supprimé", i);
      card.faces = card.faces.filter((f) => f.id !== op.faceId);
      return;
    }
    case "rename_face": {
      const card = project.cards.find((c) => c.id === scope.cardId);
      const face = card?.faces.find((f) => f.id === op.faceId);
      if (!face) fail(`Face introuvable : ${op.faceId}`, i);
      const label = op.label.trim();
      if (!label) fail("Nom de face vide", i);
      face.label = label.slice(0, 100);
      return;
    }
    case "add_card": {
      const res = cardSchema.safeParse(op.card);
      if (!res.success) fail(`Carte invalide — ${formatZodError(res.error)}`, i);
      if (project.cards.some((c) => c.id === op.card.id)) fail(`Identifiant de carte déjà utilisé : ${op.card.id}`, i);
      if (project.cards.length >= 500) fail("Un projet contient au plus 500 cartes", i);
      const faceIds = new Set(project.cards.flatMap((c) => c.faces.map((f) => f.id)));
      if (op.card.faces.some((f) => faceIds.has(f.id))) fail("Identifiant de face déjà utilisé", i);
      op.card.faces.forEach((f) => f.layers.forEach((l) => validateLayer(l, i)));
      const at = op.index === undefined ? project.cards.length : Math.max(0, Math.min(project.cards.length, Math.floor(op.index)));
      project.cards.splice(at, 0, structuredClone(op.card));
      return;
    }
    case "remove_card": {
      const k = project.cards.findIndex((c) => c.id === op.cardId);
      if (k < 0) fail(`Carte introuvable : ${op.cardId}`, i);
      if (project.cards.length <= 1) fail("Impossible de supprimer la dernière carte du projet", i);
      project.cards.splice(k, 1);
      return;
    }
    case "move_card": {
      const k = project.cards.findIndex((c) => c.id === op.cardId);
      if (k < 0) fail(`Carte introuvable : ${op.cardId}`, i);
      const [card] = project.cards.splice(k, 1);
      const at = Math.max(0, Math.min(project.cards.length, Math.floor(op.index)));
      project.cards.splice(at, 0, card!);
      return;
    }
    case "set_collection": {
      const next = { ...project.collection, ...op.patch };
      const res = collectionSchema.safeParse(next);
      if (!res.success) fail(`Collection invalide — ${formatZodError(res.error)}`, i);
      project.collection = res.data;
      return;
    }
    case "replace_layers": {
      const { face } = getFace(project, scope, i);
      const ids = collectAllIds(op.layers);
      if (ids.size !== op.layers.reduce((n, l) => n + collectAllIds([l]).size, 0)) fail("Identifiants dupliqués", i);
      op.layers.forEach((l) => validateLayer(l, i));
      face.layers = structuredClone(op.layers);
      return;
    }
    default: {
      const never: never = op;
      fail(`Opération inconnue : ${JSON.stringify(never)}`, i);
    }
  }
}

/**
 * Applique une liste d'opérations de façon atomique.
 * Lève une OperationError (et ne modifie rien) si une seule opération est invalide.
 */
export function applyOperations(project: Project, scope: OperationScope, ops: Operation[]): Project {
  if (ops.length === 0) return project;
  return produce(project, (draft) => {
    ops.forEach((op, i) => applyOne(draft, scope, op, i));
    draft.updatedAt = new Date().toISOString();
  });
}
