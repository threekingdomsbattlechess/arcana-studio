"use client";
import { createContext, memo, useCallback, useContext, useEffect, useRef } from "react";
import type Konva from "konva";
import { Ellipse, Group, Image as KImage, Line, Rect, Text } from "react-konva";
import type { BoxLayer, Layer } from "@/lib/document/types";
import { fillProps, shadowProps, strokeProps } from "./paint";
import { polygonPoints, scalePathPoints, starPoints } from "./shapes";
import { fontStyleOf } from "./measure";
import { useAssetImage } from "./useAssetImage";
import { useRenderContext } from "./FaceContent";
import { hasInlineSymbols } from "@/lib/iconset/layout";
import { richLayout } from "./richText";

/** Permet à un enfant (image chargée tardivement) de demander la remise en cache du groupe isolé parent. */
const RecacheContext = createContext<(() => void) | null>(null);

interface Props {
  layer: Layer;
  assets: Record<string, string>;
  editingTextId: string | null;
}

/** Propriétés communes aux éléments simples : pivot et miroir autour du centre. */
function boxCommon(l: BoxLayer, centered = false) {
  const w = l.width;
  const h = l.height;
  return {
    id: l.id,
    name: "layer",
    x: l.x + w / 2,
    y: l.y + h / 2,
    offsetX: centered ? 0 : w / 2,
    offsetY: centered ? 0 : h / 2,
    rotation: l.rotation,
    scaleX: l.flipX ? -1 : 1,
    scaleY: l.flipY ? -1 : 1,
    opacity: l.opacity,
    visible: l.visible,
    globalCompositeOperation: l.blendMode as GlobalCompositeOperation,
    perfectDrawEnabled: false,
    ...shadowProps(l.shadow),
  };
}

function ImageNode({ layer, src }: { layer: Extract<Layer, { type: "image" }>; src: string | undefined }) {
  const img = useAssetImage(src);
  const recache = useContext(RecacheContext);
  useEffect(() => {
    if (img) recache?.();
  }, [img, recache]);
  const common = boxCommon(layer);
  if (!img) {
    // Image absente ou en cours de chargement : boîte de remplacement visible
    return (
      <Rect
        {...common}
        width={layer.width}
        height={layer.height}
        fill="rgba(128,128,128,0.25)"
        stroke="rgba(128,128,128,0.8)"
        strokeWidth={2}
        dash={[10, 6]}
      />
    );
  }
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  return (
    <KImage
      {...common}
      image={img}
      width={layer.width}
      height={layer.height}
      crop={{
        x: layer.crop.x * nw,
        y: layer.crop.y * nh,
        width: layer.crop.width * nw,
        height: layer.crop.height * nh,
      }}
      cornerRadius={layer.cornerRadius}
      {...strokeProps(layer.stroke)}
    />
  );
}

function SymbolImage({ src, x, y, size }: { src: string | undefined; x: number; y: number; size: number }) {
  const img = useAssetImage(src);
  const recache = useContext(RecacheContext);
  useEffect(() => {
    if (img) recache?.();
  }, [img, recache]);
  if (!img) return null;
  const nw = img.naturalWidth || img.width || 1;
  const nh = img.naturalHeight || img.height || 1;
  const k = Math.min(size / nw, size / nh);
  return <KImage image={img} x={x + (size - nw * k) / 2} y={y + (size - nh * k) / 2} width={nw * k} height={nh * k} listening={false} perfectDrawEnabled={false} />;
}

/** Texte contenant des icônes en ligne (« {W} », « {T} »…) : mis en page morceau par morceau. */
function SymbolTextNode({ layer, assets, hidden }: { layer: Extract<Layer, { type: "text" }>; assets: Record<string, string>; hidden: boolean }) {
  const { lines, height, symbolSize } = richLayout(layer);
  const boxH = layer.autoHeight ? height : layer.height;
  const offY = layer.autoHeight ? 0 : layer.verticalAlign === "middle" ? (layer.height - height) / 2 : layer.verticalAlign === "bottom" ? layer.height - height : 0;
  const lh = layer.fontSize * layer.lineHeight;
  const box = { x: 0, y: 0, width: layer.width, height: boxH };
  return (
    <Group {...boxCommon({ ...layer, height: boxH })} visible={layer.visible && !hidden}>
      <Rect width={layer.width} height={boxH} fill="rgba(0,0,0,0)" />
      {lines.flatMap((ln, i) =>
        ln.items.map((it, k) =>
          it.kind === "text" ? (
            <Text
              key={`${i}-${k}`}
              listening={false}
              text={it.text}
              x={it.x}
              y={ln.y + offY}
              fontFamily={layer.fontFamily}
              fontSize={layer.fontSize}
              fontStyle={fontStyleOf(layer)}
              textDecoration={layer.underline ? "underline" : ""}
              lineHeight={layer.lineHeight}
              letterSpacing={layer.letterSpacing}
              {...fillProps(layer.fill, { ...box, x: -it.x, y: -(ln.y + offY) })}
              {...strokeProps(layer.stroke)}
              fillAfterStrokeEnabled
            />
          ) : (
            <SymbolImage key={`${i}-${k}`} src={assets[layer.symbols?.[it.code] ?? ""]} x={it.x} y={ln.y + offY + (lh - symbolSize) / 2 + (layer.symbolOffsetY ?? 0) * layer.fontSize} size={symbolSize} />
          ),
        ),
      )}
    </Group>
  );
}

function LayerNodeImpl({ layer, assets, editingTextId }: Props) {
  switch (layer.type) {
    case "group":
      return <GroupNode layer={layer} assets={assets} editingTextId={editingTextId} />;
    case "rect":
      return (
        <Rect
          {...boxCommon(layer)}
          width={layer.width}
          height={layer.height}
          cornerRadius={Math.min(layer.cornerRadius, layer.width / 2, layer.height / 2)}
          {...fillProps(layer.fill, { x: 0, y: 0, width: layer.width, height: layer.height })}
          {...strokeProps(layer.stroke)}
        />
      );
    case "ellipse":
      return (
        <Ellipse
          {...boxCommon(layer, true)}
          radiusX={layer.width / 2}
          radiusY={layer.height / 2}
          {...fillProps(layer.fill, { x: -layer.width / 2, y: -layer.height / 2, width: layer.width, height: layer.height })}
          {...strokeProps(layer.stroke)}
        />
      );
    case "polygon":
    case "star": {
      const pts =
        layer.type === "polygon"
          ? polygonPoints(layer.sides, layer.width, layer.height)
          : starPoints(layer.points, layer.innerRatio, layer.width, layer.height);
      return (
        <Line
          {...boxCommon(layer)}
          points={pts}
          closed
          {...fillProps(layer.fill, { x: 0, y: 0, width: layer.width, height: layer.height })}
          {...strokeProps(layer.stroke)}
          lineJoin="round"
        />
      );
    }
    case "path":
      return (
        <Line
          {...boxCommon(layer)}
          points={scalePathPoints(layer.points, layer.width, layer.height)}
          closed={layer.closed}
          tension={layer.tension}
          {...fillProps(layer.closed ? layer.fill : { kind: "none" }, { x: 0, y: 0, width: layer.width, height: layer.height })}
          {...strokeProps(layer.stroke)}
          lineCap="round"
          lineJoin="round"
          hitStrokeWidth={Math.max(20, layer.stroke.width)}
        />
      );
    case "text":
      if (hasInlineSymbols(layer.text, layer.symbols)) return <SymbolTextNode layer={layer} assets={assets} hidden={editingTextId === layer.id} />;
      return (
        <Text
          {...boxCommon(layer)}
          visible={layer.visible && editingTextId !== layer.id}
          text={layer.text}
          width={layer.width}
          height={layer.autoHeight ? undefined : layer.height}
          fontFamily={layer.fontFamily}
          fontSize={layer.fontSize}
          fontStyle={fontStyleOf(layer)}
          textDecoration={layer.underline ? "underline" : ""}
          align={layer.align}
          verticalAlign={layer.verticalAlign}
          lineHeight={layer.lineHeight}
          letterSpacing={layer.letterSpacing}
          padding={layer.padding}
          wrap="word"
          {...fillProps(layer.fill, { x: 0, y: 0, width: layer.width, height: layer.height })}
          {...strokeProps(layer.stroke)}
          fillAfterStrokeEnabled
        />
      );
    case "image":
      return <ImageNode layer={layer} src={assets[layer.assetId]} />;
  }
}

function GroupNode({ layer, assets, editingTextId }: { layer: Extract<Layer, { type: "group" }> } & Omit<Props, "layer">) {
  const ref = useRef<Konva.Group>(null);
  const { cachePixelRatio } = useRenderContext();
  const parentRecache = useContext(RecacheContext);
  const recache = useCallback(() => {
    const g = ref.current;
    if (!g) return;
    g.clearCache();
    if (!layer.isolate) return parentRecache?.();
    // Un groupe isolé est rendu sur sa propre surface : découpes et masques restent internes
    const rect = g.getClientRect({ skipTransform: true });
    if (rect.width < 1 || rect.height < 1) return;
    g.cache({ pixelRatio: cachePixelRatio, offset: 2 });
    g.getLayer()?.batchDraw();
    parentRecache?.();
  }, [layer.isolate, cachePixelRatio, parentRecache]);
  useEffect(() => {
    recache();
  }, [recache, layer, assets, editingTextId]);
  return (
    <RecacheContext.Provider value={layer.isolate ? recache : parentRecache}>
      <Group
        ref={ref}
        id={layer.id}
        name="layer"
        x={layer.x}
        y={layer.y}
        rotation={layer.rotation}
        scaleX={layer.scaleX}
        scaleY={layer.scaleY}
        opacity={layer.opacity}
        visible={layer.visible}
      >
        {layer.children.map((c) => (
          <LayerNode key={c.id} layer={c} assets={assets} editingTextId={editingTextId} />
        ))}
      </Group>
    </RecacheContext.Provider>
  );
}

export const LayerNode = memo(LayerNodeImpl);
