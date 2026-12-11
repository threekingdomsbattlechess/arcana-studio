/**
 * Traduction des propositions de l'IA en opérations du moteur (système A).
 *
 * Rien n'est appliqué ici : on produit des `Operation` puis on les essaie sur
 * une copie (`dryRun`). Une seule erreur rejette toute la proposition.
 */
import {
  createEllipse,
  createGroup,
  createPath,
  createPolygon,
  createRect,
  createStar,
  createText,
} from "../document/factory";
import { newId } from "../document/ids";
import { paintSchema, formatZodError } from "../document/schema";
import { findLayer, flattenLayers } from "../document/tree";
import type { CardFace, Layer, Paint, Project } from "../document/types";
import { applyOperations } from "../operations/apply";
import type { Operation, OperationScope } from "../operations/types";
import type { AiOperation } from "./protocol";

export class AiProposalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiProposalError";
  }
}

function parseJson(raw: string | null, what: string): unknown {
  if (raw === null || raw.trim() === "") throw new AiProposalError(`${what} manquant`);
  try {
    return JSON.parse(raw);
  } catch {
    throw new AiProposalError(`${what} : JSON illisible`);
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Fusionne uniquement les clés connues du calque de base (les autres sont ignorées). */
function mergeKnown<T extends Layer>(base: T, spec: Record<string, unknown>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(spec)) {
    if (k === "id" || k === "type" || k === "children" || k === "versions" || k === "assetId") continue;
    if (!(k in out)) continue;
    const cur = out[k];
    // Objets « plats » (contour, ombre) : fusion partielle ; peintures : remplacement complet.
    if (isObj(cur) && isObj(v) && !("kind" in cur)) out[k] = { ...cur, ...v };
    else out[k] = v;
  }
  return out as T;
}

/**
 * Construit un calque complet et valide à partir d'une description partielle
 * fournie par l'IA. Les valeurs manquantes prennent les valeurs par défaut
 * de l'éditeur ; un nouvel identifiant est toujours attribué.
 */
export function completeLayer(spec: unknown, depth = 0): Layer {
  if (!isObj(spec)) throw new AiProposalError("Description de calque invalide");
  if (depth > 8) throw new AiProposalError("Groupes trop imbriqués");
  const type = spec.type;
  let layer: Layer;
  switch (type) {
    case "rect":
      layer = mergeKnown(createRect(), spec);
      break;
    case "ellipse":
      layer = mergeKnown(createEllipse(), spec);
      break;
    case "polygon":
      layer = mergeKnown(createPolygon(), spec);
      break;
    case "star":
      layer = mergeKnown(createStar(), spec);
      break;
    case "text":
      layer = mergeKnown(createText(), spec);
      break;
    case "path": {
      const pts = spec.points;
      if (!Array.isArray(pts) || pts.length < 4 || pts.length % 2 !== 0 || pts.some((n) => typeof n !== "number" || !Number.isFinite(n))) {
        throw new AiProposalError("Tracé : liste de points invalide");
      }
      layer = mergeKnown(createPath({ points: pts as number[] }), spec);
      break;
    }
    case "group": {
      const kids = Array.isArray(spec.children) ? spec.children.map((c) => completeLayer(c, depth + 1)) : [];
      layer = mergeKnown(createGroup(kids, typeof spec.name === "string" ? spec.name : "Groupe"), spec);
      break;
    }
    case "image":
      throw new AiProposalError("L'IA ne peut pas créer de calque image directement : utilisez la génération d'illustration.");
    default:
      throw new AiProposalError(`Type de calque inconnu : ${String(type)}`);
  }
  layer.id = newId();
  if (typeof layer.name !== "string" || !layer.name.trim()) layer.name = "Calque IA";
  layer.name = layer.name.slice(0, 120);
  return layer;
}

export function completeLayers(json: string): Layer[] {
  const arr = parseJson(json, "Liste de calques");
  if (!Array.isArray(arr)) throw new AiProposalError("Liste de calques attendue");
  if (arr.length > 300) throw new AiProposalError("Trop de calques proposés");
  return arr.map((s) => completeLayer(s));
}

function reorderIndex(face: CardFace, targetId: string, position: AiOperation["position"]): { parentId: string | null; index: number } {
  const loc = findLayer(face.layers, targetId);
  if (!loc) throw new AiProposalError(`Calque introuvable : ${targetId}`);
  const parent = loc.ancestors[loc.ancestors.length - 1] ?? null;
  const siblings = parent ? parent.children : face.layers;
  const cur = siblings.findIndex((l) => l.id === targetId);
  const last = siblings.length - 1;
  const index =
    position === "front" ? last : position === "back" ? 0 : position === "forward" ? Math.min(last, cur + 1) : Math.max(0, cur - 1);
  return { parentId: parent?.id ?? null, index };
}

/**
 * Convertit les opérations de l'IA en opérations du moteur. `project`/`scope`
 * servent à calculer les positions de réordonnancement sur l'état obtenu
 * après les opérations précédentes du même lot.
 */
export function toOperations(aiOps: AiOperation[], project: Project, scope: OperationScope): Operation[] {
  const ops: Operation[] = [];
  const currentFace = (): CardFace => {
    const p = ops.length ? applyOperations(project, scope, ops) : project;
    const f = p.cards.find((c) => c.id === scope.cardId)?.faces.find((x) => x.id === scope.faceId);
    if (!f) throw new AiProposalError("Face introuvable");
    return f;
  };
  aiOps.forEach((a, n) => {
    const where = `Opération ${n + 1}`;
    try {
      switch (a.action) {
        case "update": {
          if (!a.targetId) throw new AiProposalError("cible manquante");
          const patch = parseJson(a.patchJson, "Modifications");
          if (!isObj(patch) || Object.keys(patch).length === 0) throw new AiProposalError("aucune propriété à modifier");
          ops.push({ type: "update_layer", targetId: a.targetId, patch });
          break;
        }
        case "remove":
          if (!a.targetId) throw new AiProposalError("cible manquante");
          ops.push({ type: "remove_layer", targetId: a.targetId });
          break;
        case "add": {
          const layer = completeLayer(parseJson(a.layerJson, "Calque"));
          ops.push({ type: "add_layer", layer, parentId: a.parentId ?? null, ...(a.index !== null ? { index: a.index } : {}) });
          break;
        }
        case "reorder": {
          if (!a.targetId) throw new AiProposalError("cible manquante");
          const { parentId, index } = reorderIndex(currentFace(), a.targetId, a.position ?? "front");
          ops.push({ type: "move_layer", targetId: a.targetId, parentId, index });
          break;
        }
        case "set_background": {
          const p = paintSchema.safeParse(parseJson(a.patchJson, "Fond"));
          if (!p.success) throw new AiProposalError(`fond invalide — ${formatZodError(p.error)}`);
          ops.push({ type: "set_background", paint: p.data as Paint });
          break;
        }
      }
    } catch (e) {
      throw new AiProposalError(`${where} : ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  return ops;
}

/** Essaie les opérations sur une copie : renvoie le projet obtenu ou lève une erreur lisible. */
export function dryRun(project: Project, scope: OperationScope, ops: Operation[]): Project {
  if (ops.length === 0) return project;
  try {
    return applyOperations(project, scope, ops);
  } catch (e) {
    throw new AiProposalError(`Proposition refusée par le validateur : ${e instanceof Error ? e.message : String(e)}`);
  }
}

export interface FaceDiff {
  added: Layer[];
  removed: Layer[];
  modified: Layer[];
  backgroundChanged: boolean;
}

/**
 * Compare deux faces. Grâce au partage structurel d'immer, un calque non
 * touché garde la même référence : la comparaison est exacte et rapide.
 */
export function diffFaces(before: CardFace, after: CardFace): FaceDiff {
  const a = new Map(flattenLayers(before.layers).map((l) => [l.id, l]));
  const b = new Map(flattenLayers(after.layers).map((l) => [l.id, l]));
  const added: Layer[] = [];
  const removed: Layer[] = [];
  const modified: Layer[] = [];
  for (const [id, l] of b) {
    const old = a.get(id);
    if (!old) added.push(l);
    else if (old !== l && l.type !== "group") modified.push(l);
    else if (old !== l && l.type === "group" && old.type === "group") {
      // Un groupe dont seuls les enfants changent n'est pas « modifié » lui-même.
      const { children: c1, ...g1 } = old;
      const { children: c2, ...g2 } = l;
      void c1;
      void c2;
      if (JSON.stringify(g1) !== JSON.stringify(g2)) modified.push(l);
    }
  }
  for (const [id, l] of a) if (!b.has(id)) removed.push(l);
  return { added, removed, modified, backgroundChanged: before.background !== after.background };
}
