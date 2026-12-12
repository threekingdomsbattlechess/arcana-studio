/**
 * Modèle de document Arcana Studio.
 *
 * Unités : toutes les coordonnées et dimensions des calques sont exprimées en
 * « unités document » = pixels à 300 DPI. Une carte 63 × 88 mm mesure donc
 * environ 744 × 1039 unités. L'export à 300 DPI est ainsi 1:1.
 *
 * Ordre d'affichage : dans un tableau de calques, l'indice 0 est tout en bas.
 */

export const FORMAT_VERSION = 4 as const;
export const DOC_DPI = 300;

export type Id = string;

export interface GradientStop {
  /** Position 0..1 */
  offset: number;
  /** Couleur CSS (#RRGGBB ou #RRGGBBAA) */
  color: string;
}

export type Paint =
  | { kind: "none" }
  | { kind: "solid"; color: string }
  /** angle en degrés, 0 = gauche → droite */
  | { kind: "linear"; angle: number; stops: GradientStop[] }
  | { kind: "radial"; stops: GradientStop[] };

export interface Stroke {
  enabled: boolean;
  color: string;
  width: number;
  /** Motif de tirets, vide = trait plein */
  dash: number[];
}

export interface Shadow {
  enabled: boolean;
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
  opacity: number;
}

export const BLEND_MODES = [
  "source-over",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
  "destination-out",
  "destination-in",
] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

export const LAYER_TYPES = [
  "rect",
  "ellipse",
  "polygon",
  "star",
  "path",
  "text",
  "image",
  "group",
] as const;
export type LayerType = (typeof LAYER_TYPES)[number];

/** Rôle facultatif d'un calque dans un cadre (aucune zone n'est obligatoire). */
export const LAYER_ROLES = [
  "",
  "outer",
  "inner",
  "art",
  "title",
  "mana",
  "type",
  "text",
  "flavor",
  "stats",
  "loyalty",
  "rarity",
  "signature",
  "ornament",
  "background",
] as const;
export type LayerRole = (typeof LAYER_ROLES)[number];

interface LayerBase {
  id: Id;
  name: string;
  /** Rôle sémantique (zone de cadre) ; "" = aucun */
  role: LayerRole;
  /** Coin supérieur gauche de la boîte non pivotée (groupes : origine) */
  x: number;
  y: number;
  /** Degrés, sens horaire. Les éléments simples pivotent autour de leur centre. */
  rotation: number;
  /** 0..1 */
  opacity: number;
  visible: boolean;
  locked: boolean;
  blendMode: BlendMode;
  shadow: Shadow;
}

interface BoxLayerBase extends LayerBase {
  width: number;
  height: number;
  flipX: boolean;
  flipY: boolean;
}

export interface RectLayer extends BoxLayerBase {
  type: "rect";
  fill: Paint;
  stroke: Stroke;
  cornerRadius: number;
}

export interface EllipseLayer extends BoxLayerBase {
  type: "ellipse";
  fill: Paint;
  stroke: Stroke;
}

export interface PolygonLayer extends BoxLayerBase {
  type: "polygon";
  fill: Paint;
  stroke: Stroke;
  sides: number;
}

export interface StarLayer extends BoxLayerBase {
  type: "star";
  fill: Paint;
  stroke: Stroke;
  points: number;
  /** Rayon intérieur / rayon extérieur, 0.05..0.95 */
  innerRatio: number;
}

export interface PathLayer extends BoxLayerBase {
  type: "path";
  fill: Paint;
  stroke: Stroke;
  /** Points normalisés dans la boîte (0..1) : [x0, y0, x1, y1, ...] */
  points: number[];
  closed: boolean;
  /** Lissage 0..1 */
  tension: number;
}

export interface TextLayer extends BoxLayerBase {
  type: "text";
  text: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: "left" | "center" | "right" | "justify";
  verticalAlign: "top" | "middle" | "bottom";
  /** Multiplicateur de la taille de police */
  lineHeight: number;
  letterSpacing: number;
  padding: number;
  fill: Paint;
  stroke: Stroke;
  /** La hauteur suit le contenu */
  autoHeight: boolean;
  /** Icônes en ligne : code de symbole (« W », « 2 », « T »…) → image. « {W} » dans le texte affiche l'icône. */
  symbols?: Record<string, Id>;
  /** Taille des icônes en ligne (1 = normale) */
  symbolScale?: number;
  /** Décalage vertical des icônes en ligne, en fraction de la taille de police (positif = vers le bas) */
  symbolOffsetY?: number;
}

export interface ImageCrop {
  /** Fractions 0..1 de l'image source */
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Version antérieure d'une image (retouches IA) : l'original n'est jamais perdu. */
export interface ImageVersion {
  assetId: Id;
  label: string;
  createdAt: string;
}

export interface ImageLayer extends BoxLayerBase {
  type: "image";
  assetId: Id;
  /** Versions précédentes, de la plus ancienne à la plus récente (format 3). */
  versions: ImageVersion[];
  crop: ImageCrop;
  cornerRadius: number;
  stroke: Stroke;
}

export interface GroupLayer extends LayerBase {
  type: "group";
  scaleX: number;
  scaleY: number;
  expanded: boolean;
  /**
   * Groupe isolé : rendu sur sa propre surface. Les modes « Découpe » et
   * « Masque » de ses enfants n'affectent alors que le contenu du groupe.
   */
  isolate: boolean;
  children: Layer[];
}

export type Layer =
  | RectLayer
  | EllipseLayer
  | PolygonLayer
  | StarLayer
  | PathLayer
  | TextLayer
  | ImageLayer
  | GroupLayer;

export type BoxLayer = Exclude<Layer, GroupLayer>;

export interface Guide {
  id: Id;
  orientation: "horizontal" | "vertical";
  /** Position en unités document */
  position: number;
}

export interface CardFace {
  id: Id;
  label: string;
  /** Fond de la face ; « none » = transparent */
  background: Paint;
  layers: Layer[];
  guides: Guide[];
}

export interface Card {
  id: Id;
  name: string;
  widthMm: number;
  heightMm: number;
  cornerRadiusMm: number;
  /** Fond perdu (mm), affiché comme repère d'impression */
  bleedMm: number;
  /** Marge de sécurité (mm) */
  safeMarginMm: number;
  /** Phase 1 : une seule face (recto). Le verso arrivera en phase 2. */
  faces: CardFace[];
  metadata: Record<string, string>;
}

export interface AssetMeta {
  id: Id;
  name: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
}

export type ProjectKind = "card" | "frame";

/** Informations de collection / extension personnalisée (format 4). */
export interface Collection {
  name: string;
  /** Code court de l'extension (ex. « ARC ») */
  code: string;
  description: string;
}

/**
 * Métadonnées de carte utilisées par la gestion de collection (clés de Card.metadata) :
 * number (« 007 »), rarity (common | uncommon | rare | mythic | special), cardType (identifiant de type),
 * colors (lettres W U B R G, vide = incolore ; absent = détection automatique), variantOf (id de la carte d'origine).
 */
export const CARD_META_KEYS = ["number", "rarity", "cardType", "colors", "variantOf"] as const;

export interface Project {
  formatVersion: typeof FORMAT_VERSION;
  /** « frame » : projet ouvert dans l'éditeur de cadres */
  kind: ProjectKind;
  id: Id;
  title: string;
  createdAt: string;
  updatedAt: string;
  cards: Card[];
  assets: Record<Id, AssetMeta>;
  collection: Collection;
}
