"use client";
/**
 * Export SVG d'une face. Les formes, textes et dégradés restent vectoriels ;
 * les images sont intégrées (matricielles) avec leur recadrage.
 * Limites : le lissage des tracés est approché, le texte justifié est aligné à gauche,
 * une « Découpe » placée dans un groupe non isolé n'affecte que ce groupe.
 */
import Konva from "konva";
import type { Card, CardFace, Layer, Paint, Shadow, Stroke, TextLayer } from "../document/types";
import { mmToDoc } from "../geometry/units";
import { parseHex } from "../color/color";
import { polygonPoints, scalePathPoints, starPoints } from "@/components/canvas/shapes";
import { fontStyleOf } from "@/components/canvas/measure";
import { richLayout } from "@/components/canvas/richText";
import { hasInlineSymbols } from "../iconset/layout";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => String(Math.round(v * 1000) / 1000);

function colorAttr(hex: string, attr: "fill" | "stroke" | "stop" | "flood"): string {
  const c = parseHex(hex) ?? { r: 0, g: 0, b: 0, a: 1 };
  const rgb = `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;
  const op = c.a < 0.999 ? n(c.a) : null;
  if (attr === "stop") return `stop-color="${rgb}"${op ? ` stop-opacity="${op}"` : ""}`;
  if (attr === "flood") return `flood-color="${rgb}"${op ? ` flood-opacity="${op}"` : ""}`;
  return `${attr}="${rgb}"${op ? ` ${attr}-opacity="${op}"` : ""}`;
}

class Ctx {
  defs: string[] = [];
  private seq = 0;
  id(prefix: string) {
    return `${prefix}${++this.seq}`;
  }
  constructor(
    public assets: Record<string, string>,
    public meta: Record<string, { width: number; height: number }>,
  ) {}
}

function paintAttr(ctx: Ctx, paint: Paint, box: { x: number; y: number; width: number; height: number }): string {
  switch (paint.kind) {
    case "none":
      return `fill="none"`;
    case "solid":
      return colorAttr(paint.color, "fill");
    case "linear": {
      const a = (paint.angle * Math.PI) / 180;
      const dx = Math.cos(a), dy = Math.sin(a);
      const half = (Math.abs(box.width * dx) + Math.abs(box.height * dy)) / 2;
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      const id = ctx.id("lg");
      const stops = [...paint.stops].sort((p, q) => p.offset - q.offset).map((s) => `<stop offset="${n(s.offset)}" ${colorAttr(s.color, "stop")}/>`).join("");
      ctx.defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(cx - dx * half)}" y1="${n(cy - dy * half)}" x2="${n(cx + dx * half)}" y2="${n(cy + dy * half)}">${stops}</linearGradient>`);
      return `fill="url(#${id})"`;
    }
    case "radial": {
      const id = ctx.id("rg");
      const stops = [...paint.stops].sort((p, q) => p.offset - q.offset).map((s) => `<stop offset="${n(s.offset)}" ${colorAttr(s.color, "stop")}/>`).join("");
      ctx.defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(box.x + box.width / 2)}" cy="${n(box.y + box.height / 2)}" r="${n(Math.max(box.width, box.height) / 2)}">${stops}</radialGradient>`);
      return `fill="url(#${id})"`;
    }
  }
}

function strokeAttr(s: Stroke): string {
  if (!s.enabled || s.width <= 0) return "";
  return ` ${colorAttr(s.color, "stroke")} stroke-width="${n(s.width)}" stroke-linejoin="round"${s.dash.length ? ` stroke-dasharray="${s.dash.map(n).join(" ")}"` : ""}`;
}

function shadowAttr(ctx: Ctx, sh: Shadow): string {
  if (!sh.enabled) return "";
  const id = ctx.id("sh");
  const c = parseHex(sh.color) ?? { r: 0, g: 0, b: 0, a: 1 };
  ctx.defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${n(sh.offsetX)}" dy="${n(sh.offsetY)}" stdDeviation="${n(sh.blur / 2)}" flood-color="rgb(${c.r},${c.g},${c.b})" flood-opacity="${n(sh.opacity * c.a)}"/></filter>`);
  return ` filter="url(#${id})"`;
}

/** Spline cardinale (comme Konva) convertie en courbes de Bézier cubiques. */
export function splinePath(pts: number[], tension: number, closed: boolean): string {
  const P: [number, number][] = [];
  for (let i = 0; i < pts.length; i += 2) P.push([pts[i]!, pts[i + 1]!]);
  if (P.length < 2) return "";
  if (tension <= 0 || P.length < 3) {
    return `M${P.map((p) => `${n(p[0])} ${n(p[1])}`).join(" L")}${closed ? " Z" : ""}`;
  }
  const get = (i: number) => (closed ? P[(i + P.length) % P.length]! : P[Math.max(0, Math.min(P.length - 1, i))]!);
  const segs = closed ? P.length : P.length - 1;
  let d = `M${n(P[0]![0])} ${n(P[0]![1])}`;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const t = tension / 3 * 2;
    const c1 = [p1[0] + (p2[0] - p0[0]) * t / 2, p1[1] + (p2[1] - p0[1]) * t / 2];
    const c2 = [p2[0] - (p3[0] - p1[0]) * t / 2, p2[1] - (p3[1] - p1[1]) * t / 2];
    d += ` C${n(c1[0]!)} ${n(c1[1]!)} ${n(c2[0]!)} ${n(c2[1]!)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return d + (closed ? " Z" : "");
}

let probe: Konva.Text | null = null;
function textLines(l: TextLayer): { text: string; width: number }[] {
  probe ??= new Konva.Text({});
  probe.setAttrs({ text: l.text, width: l.width, height: l.autoHeight ? undefined : l.height, fontFamily: l.fontFamily, fontSize: l.fontSize, fontStyle: fontStyleOf(l), lineHeight: l.lineHeight, letterSpacing: l.letterSpacing, padding: l.padding, wrap: "word" });
  return ((probe as unknown as { textArr: { text: string; width: number }[] }).textArr ?? []).map((t) => ({ text: t.text, width: t.width }));
}

function leafBody(ctx: Ctx, l: Exclude<Layer, { type: "group" }>): string {
  const w = l.width, h = l.height;
  const box = { x: 0, y: 0, width: w, height: h };
  switch (l.type) {
    case "rect": {
      const r = Math.min(l.cornerRadius, w / 2, h / 2);
      return `<rect width="${n(w)}" height="${n(h)}"${r ? ` rx="${n(r)}"` : ""} ${paintAttr(ctx, l.fill, box)}${strokeAttr(l.stroke)}/>`;
    }
    case "ellipse":
      return `<ellipse cx="${n(w / 2)}" cy="${n(h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}" ${paintAttr(ctx, l.fill, box)}${strokeAttr(l.stroke)}/>`;
    case "polygon":
    case "star": {
      const pts = l.type === "polygon" ? polygonPoints(l.sides, w, h) : starPoints(l.points, l.innerRatio, w, h);
      return `<polygon points="${pts.map(n).join(" ")}" ${paintAttr(ctx, l.fill, box)}${strokeAttr(l.stroke)}/>`;
    }
    case "path": {
      const d = splinePath(scalePathPoints(l.points, w, h), l.tension, l.closed);
      return `<path d="${d}" ${paintAttr(ctx, l.closed ? l.fill : { kind: "none" }, box)}${strokeAttr(l.stroke)} stroke-linecap="round"/>`;
    }
    case "text": {
      if (hasInlineSymbols(l.text, l.symbols)) {
        const r = richLayout(l);
        const lh = l.fontSize * l.lineHeight;
        const offY = l.autoHeight ? 0 : l.verticalAlign === "middle" ? (h - r.height) / 2 : l.verticalAlign === "bottom" ? h - r.height : 0;
        const stroke = l.stroke.enabled ? `${strokeAttr(l.stroke)} paint-order="stroke"` : "";
        const attrs = `font-family="${esc(l.fontFamily)}" font-size="${n(l.fontSize)}" font-weight="${l.bold ? 700 : 400}" font-style="${l.italic ? "italic" : "normal"}"${l.underline ? ` text-decoration="underline"` : ""}${l.letterSpacing ? ` letter-spacing="${n(l.letterSpacing)}"` : ""} dominant-baseline="middle" ${paintAttr(ctx, l.fill, box)}${stroke} xml:space="preserve"`;
        const parts: string[] = [];
        for (const ln of r.lines) {
          const cy = ln.y + offY + lh / 2;
          for (const it of ln.items) {
            if (it.kind === "text") parts.push(`<text x="${n(it.x)}" y="${n(cy)}" ${attrs}>${esc(it.text)}</text>`);
            else {
              const src = ctx.assets[l.symbols?.[it.code] ?? ""];
              if (src) parts.push(`<image href="${esc(src)}" x="${n(it.x)}" y="${n(cy - r.symbolSize / 2 + (l.symbolOffsetY ?? 0) * l.fontSize)}" width="${n(r.symbolSize)}" height="${n(r.symbolSize)}" preserveAspectRatio="xMidYMid meet"/>`);
            }
          }
        }
        return `<g>${parts.join("")}</g>`;
      }
      const lines = textLines(l);
      const lh = l.fontSize * l.lineHeight;
      const total = lines.length * lh;
      const innerH = (l.autoHeight ? total + 2 * l.padding : h) - 2 * l.padding;
      const offY = l.verticalAlign === "middle" ? (innerH - total) / 2 : l.verticalAlign === "bottom" ? innerH - total : 0;
      const anchor = l.align === "center" ? "middle" : l.align === "right" ? "end" : "start";
      const x = l.align === "center" ? w / 2 : l.align === "right" ? w - l.padding : l.padding;
      const tspans = lines.map((ln, i) => `<tspan x="${n(x)}" y="${n(l.padding + offY + lh * i + lh / 2)}">${esc(ln.text)}</tspan>`).join("");
      const stroke = l.stroke.enabled ? `${strokeAttr(l.stroke)} paint-order="stroke"` : "";
      return `<text font-family="${esc(l.fontFamily)}" font-size="${n(l.fontSize)}" font-weight="${l.bold ? 700 : 400}" font-style="${l.italic ? "italic" : "normal"}"${l.underline ? ` text-decoration="underline"` : ""}${l.letterSpacing ? ` letter-spacing="${n(l.letterSpacing)}"` : ""} text-anchor="${anchor}" dominant-baseline="middle" ${paintAttr(ctx, l.fill, box)}${stroke} xml:space="preserve">${tspans}</text>`;
    }
    case "image": {
      const src = ctx.assets[l.assetId];
      if (!src) return "";
      const m = ctx.meta[l.assetId];
      const nw = m?.width || 1000, nh = m?.height || 1000;
      const vb = `${n(l.crop.x * nw)} ${n(l.crop.y * nh)} ${n(l.crop.width * nw)} ${n(l.crop.height * nh)}`;
      let clip = "";
      if (l.cornerRadius > 0) {
        const id = ctx.id("ic");
        ctx.defs.push(`<clipPath id="${id}"><rect width="${n(w)}" height="${n(h)}" rx="${n(Math.min(l.cornerRadius, w / 2, h / 2))}"/></clipPath>`);
        clip = ` clip-path="url(#${id})"`;
      }
      const stroke = l.stroke.enabled ? `<rect width="${n(w)}" height="${n(h)}" fill="none"${strokeAttr(l.stroke)}/>` : "";
      return `<g${clip}><svg width="${n(w)}" height="${n(h)}" viewBox="${vb}" preserveAspectRatio="none"><image href="${src}" width="${nw}" height="${nh}"/></svg></g>${stroke}`;
    }
  }
}

function layerSvg(ctx: Ctx, l: Layer, forceVisible = false): string {
  if (!l.visible && !forceVisible) return "";
  if (l.type === "group") {
    const t = `translate(${n(l.x)} ${n(l.y)}) rotate(${n(l.rotation)}) scale(${n(l.scaleX)} ${n(l.scaleY)})`;
    return `<g transform="${t}"${l.opacity < 1 ? ` opacity="${n(l.opacity)}"` : ""}>${siblings(ctx, l.children)}</g>`;
  }
  const t = `translate(${n(l.x + l.width / 2)} ${n(l.y + l.height / 2)}) rotate(${n(l.rotation)}) scale(${l.flipX ? -1 : 1} ${l.flipY ? -1 : 1}) translate(${n(-l.width / 2)} ${n(-l.height / 2)})`;
  const blend = l.blendMode !== "source-over" && !l.blendMode.startsWith("destination") ? ` style="mix-blend-mode:${l.blendMode}"` : "";
  return `<g transform="${t}"${l.opacity < 1 ? ` opacity="${n(l.opacity)}"` : ""}${blend}${shadowAttr(ctx, l.shadow)}>${leafBody(ctx, l)}</g>`;
}

const BIG = 1e6;

/** Rend une liste de frères ; « Découpe »/« Masque » s'appliquent à ce qui précède via un masque SVG. */
function siblings(ctx: Ctx, layers: Layer[], prefix = ""): string {
  let acc = prefix;
  for (const l of layers) {
    if (!l.visible) continue;
    if (l.type !== "group" && (l.blendMode === "destination-out" || l.blendMode === "destination-in")) {
      const out = l.blendMode === "destination-out";
      const id = ctx.id("m");
      const shape = layerSvg(ctx, { ...l, blendMode: "source-over" });
      ctx.defs.push(
        `<mask id="${id}" maskUnits="userSpaceOnUse" x="${-BIG}" y="${-BIG}" width="${2 * BIG}" height="${2 * BIG}">` +
          (out ? `<rect x="${-BIG}" y="${-BIG}" width="${2 * BIG}" height="${2 * BIG}" fill="white"/>` : "") +
          `<g filter="url(#${out ? "toBlack" : "toWhite"})">${shape}</g></mask>`,
      );
      acc = `<g mask="url(#${id})">${acc}</g>`;
    } else {
      acc += layerSvg(ctx, l);
    }
  }
  return acc;
}

export function faceToSvg(
  card: Card,
  face: CardFace,
  assets: Record<string, string>,
  assetMeta: Record<string, { width: number; height: number }>,
  opts: { hideBackground?: boolean; includeBleed?: boolean } = {},
): string {
  const ctx = new Ctx(assets, assetMeta);
  const W = mmToDoc(card.widthMm), H = mmToDoc(card.heightMm);
  const bMm = opts.includeBleed ? card.bleedMm : 0;
  const b = mmToDoc(bMm);
  const r = opts.includeBleed ? 0 : Math.min(mmToDoc(card.cornerRadiusMm), W / 2, H / 2);
  ctx.defs.push(`<filter id="toBlack"><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"/></filter>`);
  ctx.defs.push(`<filter id="toWhite"><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>`);
  ctx.defs.push(`<clipPath id="card"><rect x="${n(-b)}" y="${n(-b)}" width="${n(W + 2 * b)}" height="${n(H + 2 * b)}"${r ? ` rx="${n(r)}"` : ""}/></clipPath>`);
  const bg = opts.hideBackground || face.background.kind === "none" ? "" : `<rect x="${n(-b)}" y="${n(-b)}" width="${n(W + 2 * b)}" height="${n(H + 2 * b)}" ${paintAttr(ctx, face.background, { x: -b, y: -b, width: W + 2 * b, height: H + 2 * b })}/>`;
  const body = siblings(ctx, face.layers, bg);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${n(card.widthMm + 2 * bMm)}mm" height="${n(card.heightMm + 2 * bMm)}mm" viewBox="${n(-b)} ${n(-b)} ${n(W + 2 * b)} ${n(H + 2 * b)}"><title>${esc(card.name)} — ${esc(face.label)}</title><defs>${ctx.defs.join("")}</defs><g clip-path="url(#card)">${body}</g></svg>`;
}
