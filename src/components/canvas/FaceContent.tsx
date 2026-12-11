"use client";
import { createContext, forwardRef, useCallback, useContext } from "react";
import type Konva from "konva";
import { Group, Rect } from "react-konva";
import type { Card, CardFace } from "@/lib/document/types";
import { mmToDoc } from "@/lib/geometry/units";
import { LayerNode } from "./LayerNode";
import { fillProps } from "./paint";

/** Contexte de rendu : résolution de mise en cache des groupes isolés. */
export const RenderContext = createContext<{ cachePixelRatio: number }>({ cachePixelRatio: 2 });
export const useRenderContext = () => useContext(RenderContext);

interface Props {
  card: Card;
  face: CardFace;
  assets: Record<string, string>;
  editingTextId?: string | null;
  /** Masque le fond de la face */
  hideBackground?: boolean;
  /** Fond perdu inclus : le découpage s'étend de bleed mm autour de la carte, sans coins arrondis */
  includeBleed?: boolean;
  x?: number;
  y?: number;
  scale?: number;
  id?: string;
}

/**
 * Contenu d'une face (fond + calques), découpé à la forme de la carte.
 * Utilisé à l'identique par l'éditeur, les exports et les miniatures.
 */
export const FaceContent = forwardRef<Konva.Group, Props>(function FaceContent(
  { card, face, assets, editingTextId = null, hideBackground, includeBleed, x = 0, y = 0, scale = 1, id },
  ref,
) {
  const W = mmToDoc(card.widthMm);
  const H = mmToDoc(card.heightMm);
  const b = includeBleed ? mmToDoc(card.bleedMm) : 0;
  const radius = includeBleed ? 0 : mmToDoc(card.cornerRadiusMm);
  const clipFunc = useCallback(
    (ctx: Konva.Context) => {
      const r = Math.min(radius, W / 2, H / 2);
      const x0 = -b, y0 = -b, x1 = W + b, y1 = H + b;
      ctx.beginPath();
      ctx.moveTo(x0 + r, y0);
      ctx.arcTo(x1, y0, x1, y1, r);
      ctx.arcTo(x1, y1, x0, y1, r);
      ctx.arcTo(x0, y1, x0, y0, r);
      ctx.arcTo(x0, y0, x1, y0, r);
      ctx.closePath();
    },
    [W, H, radius, b],
  );
  return (
    <Group ref={ref} id={id} x={x} y={y} scaleX={scale} scaleY={scale} clipFunc={clipFunc}>
      <Rect id="__bg" name="card-background" x={-b} y={-b} width={W + 2 * b} height={H + 2 * b} {...fillProps(face.background, { x: -b, y: -b, width: W + 2 * b, height: H + 2 * b })} visible={!hideBackground} listening={false} />
      {face.layers.map((l) => (
        <LayerNode key={l.id} layer={l} assets={assets} editingTextId={editingTextId} />
      ))}
    </Group>
  );
});
