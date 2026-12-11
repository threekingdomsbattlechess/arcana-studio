/**
 * Opérations structurées : seule voie de modification d'un projet.
 *
 * Chaque action de l'interface produit une liste d'opérations JSON,
 * validées puis appliquées atomiquement (tout ou rien) et enregistrées
 * dans l'historique. Ce même format servira au « système A » de l'IA
 * (phase 3) : l'IA enverra des opérations, jamais une carte régénérée.
 */
import type { AssetMeta, Card, CardFace, Collection, Guide, Id, Layer, Paint } from "../document/types";

export type Operation =
  | { type: "add_layer"; layer: Layer; parentId?: Id | null; index?: number }
  | { type: "remove_layer"; targetId: Id }
  | { type: "set_property"; targetId: Id; property: string; value: unknown }
  | { type: "update_layer"; targetId: Id; patch: Record<string, unknown> }
  | { type: "move_layer"; targetId: Id; parentId: Id | null; index: number }
  | { type: "group_layers"; targetIds: Id[]; groupId: Id; name?: string }
  | { type: "ungroup"; targetId: Id }
  /** cardId facultatif : autre carte que la carte active (modification en série) */
  | { type: "update_card"; patch: CardPatch; cardId?: Id }
  | { type: "set_background"; paint: Paint; cardId?: Id; faceId?: Id }
  | { type: "add_card"; card: Card; index?: number }
  | { type: "remove_card"; cardId: Id }
  | { type: "move_card"; cardId: Id; index: number }
  | { type: "set_collection"; patch: Partial<Collection> }
  | { type: "add_guide"; guide: Guide }
  | { type: "update_guide"; guideId: Id; position: number }
  | { type: "remove_guide"; guideId: Id }
  | { type: "add_asset"; asset: AssetMeta }
  | { type: "set_title"; title: string }
  | { type: "add_face"; face: CardFace }
  | { type: "remove_face"; faceId: Id }
  | { type: "rename_face"; faceId: Id; label: string }
  | { type: "replace_layers"; layers: Layer[] };

export interface CardPatch {
  name?: string;
  widthMm?: number;
  heightMm?: number;
  cornerRadiusMm?: number;
  bleedMm?: number;
  safeMarginMm?: number;
  metadata?: Record<string, string>;
}

export interface OperationScope {
  cardId: Id;
  faceId: Id;
}

export class OperationError extends Error {
  constructor(
    message: string,
    public readonly operationIndex: number,
  ) {
    super(message);
    this.name = "OperationError";
  }
}
