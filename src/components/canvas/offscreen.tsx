"use client";
/**
 * Rendu hors écran d'une face de carte (export, miniatures, verso non affiché).
 * Réutilise exactement les mêmes composants que l'éditeur.
 */
import Konva from "konva";
import { createRoot } from "react-dom/client";
import { Layer as KLayer, Stage } from "react-konva";
import type { Card, CardFace, Layer } from "@/lib/document/types";
import { exportPixelSize, mmToDoc, pixelRatioForDpi } from "@/lib/geometry/units";
import { FaceContent, RenderContext } from "./FaceContent";
import { primeImage } from "./useAssetImage";

export interface RenderFaceOptions {
  card: Card;
  face: CardFace;
  assets: Record<string, string>;
  dpi: number;
  hideBackground?: boolean;
  includeBleed?: boolean;
}

function collectAssetIds(layers: Layer[], out = new Set<string>()): Set<string> {
  for (const l of layers) {
    if (l.type === "image") out.add(l.assetId);
    if (l.type === "text" && l.symbols) for (const id of Object.values(l.symbols)) out.add(id);
    if (l.type === "group") collectAssetIds(l.children, out);
  }
  return out;
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

export async function renderFace(opts: RenderFaceOptions): Promise<HTMLCanvasElement> {
  const { card, face } = opts;
  await Promise.all([...collectAssetIds(face.layers)].map((id) => (opts.assets[id] ? primeImage(opts.assets[id]!) : undefined)));
  const b = opts.includeBleed ? mmToDoc(card.bleedMm) : 0;
  const W = mmToDoc(card.widthMm) + 2 * b;
  const H = mmToDoc(card.heightMm) + 2 * b;
  const ratio = pixelRatioForDpi(opts.dpi);
  const container = document.createElement("div");
  container.style.cssText = "position:fixed;left:-100000px;top:0;pointer-events:none;";
  document.body.appendChild(container);
  const root = createRoot(container);
  let stage: Konva.Stage | null = null;
  try {
    await new Promise<void>((resolve) => {
      root.render(
        <Stage
          width={W}
          height={H}
          ref={(s) => {
            if (s && !stage) {
              stage = s;
              resolve();
            }
          }}
        >
          <KLayer>
            <RenderContext.Provider value={{ cachePixelRatio: Math.max(ratio, 0.25) }}>
              <FaceContent card={card} face={face} assets={opts.assets} hideBackground={opts.hideBackground} includeBleed={opts.includeBleed} x={b} y={b} />
            </RenderContext.Provider>
          </KLayer>
        </Stage>,
      );
    });
    // Laisse les effets (mise en cache des groupes isolés) s'exécuter
    await nextFrame();
    await nextFrame();
    const layer = (stage as unknown as Konva.Stage).getLayers()[0]!;
    layer.draw();
    const raw = layer.toCanvas({ x: 0, y: 0, width: W, height: H, pixelRatio: ratio });
    const bleedMm = opts.includeBleed ? card.bleedMm : 0;
    const target = exportPixelSize(card.widthMm + 2 * bleedMm, card.heightMm + 2 * bleedMm, opts.dpi);
    if (raw.width === target.width && raw.height === target.height) return raw;
    const out = document.createElement("canvas");
    out.width = Math.max(1, target.width);
    out.height = Math.max(1, target.height);
    const ctx = out.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(raw, 0, 0, out.width, out.height);
    return out;
  } finally {
    root.unmount();
    container.remove();
  }
}

/** Miniature PNG (data URL) d'une face, largeur cible en pixels. */
export async function faceThumbnail(card: Card, face: CardFace, assets: Record<string, string>, widthPx = 240): Promise<string> {
  const dpi = (widthPx / card.widthMm) * 25.4;
  const c = await renderFace({ card, face, assets, dpi });
  return c.toDataURL("image/png");
}
