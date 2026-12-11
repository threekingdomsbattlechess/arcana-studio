/** Conversion d'une forme du catalogue en calques éditables, et aperçu SVG. */
import { createEllipse, createGroup, createPath, createPolygon, createRect, createStar, defaultStroke, solid } from "../document/factory";
import type { GroupLayer, Layer, LayerRole, Paint } from "../document/types";
import type { Prim, ShapeColors, ShapeDef, Slot } from "./types";

export const DEFAULT_SHAPE_COLORS: ShapeColors = { main: "#C9A227", accent: "#7C5CFF", dark: "#1E1B2E", light: "#F4EBD0" };

export interface ShapeBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  flipX?: boolean;
  flipY?: boolean;
}

const paint = (slot: Slot | undefined, c: ShapeColors): Paint => (!slot || slot === "none" ? { kind: "none" } : solid(c[slot]));

/** Calques d'une forme dans une boîte de la carte. Toujours un groupe (isolé s'il contient des découpes). */
export function instantiateShape(def: ShapeDef, box: ShapeBox, colors: Partial<ShapeColors> = {}, role: LayerRole = "ornament"): GroupLayer {
  const c = { ...DEFAULT_SHAPE_COLORS, ...colors };
  const unit = Math.min(box.width, box.height);
  // Miroir : on retourne les coordonnées normalisées (les coins se posent dans les 4 angles).
  const fx = (v: number, w = 0) => (box.flipX ? 1 - v - w : v);
  const fy = (v: number, h = 0) => (box.flipY ? 1 - v - h : v);
  const X = (v: number) => box.x + v * box.width;
  const Y = (v: number) => box.y + v * box.height;
  const children: Layer[] = def.prims.map((p, i) => {
    const name = `${def.name} ${i + 1}`;
    const stroke = p.stroke && p.stroke !== "none" ? defaultStroke(true, c[p.stroke], Math.max(0.5, (p.sw ?? 0.04) * unit)) : defaultStroke();
    let l: Layer;
    if (p.k === "path") {
      const xs: number[] = [];
      const ys: number[] = [];
      for (let k = 0; k < p.pts.length; k += 2) {
        xs.push(fx(p.pts[k]!));
        ys.push(fy(p.pts[k + 1]!));
      }
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const w = Math.max(maxX - minX, 1e-3), h = Math.max(maxY - minY, 1e-3);
      const pts: number[] = [];
      xs.forEach((x, k) => pts.push((x - minX) / w, (ys[k]! - minY) / h));
      l = createPath({ name, x: X(minX), y: Y(minY), width: Math.max(1, w * box.width), height: Math.max(1, h * box.height), points: pts, closed: p.closed, tension: p.tension ?? 0, fill: paint(p.fill, c), stroke });
    } else {
      const geo = { name, x: X(fx(p.x, p.w)), y: Y(fy(p.y, p.h)), width: Math.max(0.5, p.w * box.width), height: Math.max(0.5, p.h * box.height), fill: paint(p.fill, c), stroke };
      const rot = (p.rot ?? 0) * (box.flipX !== box.flipY ? -1 : 1);
      if (p.k === "star") l = createStar({ ...geo, points: p.n, innerRatio: p.inner });
      else if (p.k === "polygon") l = createPolygon({ ...geo, sides: p.sides });
      else if (p.k === "ellipse") l = createEllipse(geo);
      else l = createRect({ ...geo, cornerRadius: (p.r ?? 0) * Math.min(geo.width, geo.height) });
      l.rotation = rot;
    }
    if (p.opacity !== undefined) l.opacity = p.opacity;
    if (p.cut) l.blendMode = "destination-out";
    l.role = role;
    return l;
  });
  const g = createGroup(children, def.name);
  g.role = role;
  g.isolate = def.prims.some((p) => p.cut);
  if (box.rotation) {
    // Rotation de l'ensemble autour du centre de la boîte : appliquée à chaque enfant.
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const a = (box.rotation * Math.PI) / 180;
    for (const ch of children) {
      const b = ch as Layer & { width: number; height: number };
      const mx = b.x + b.width / 2 - cx, my = b.y + b.height / 2 - cy;
      b.x = cx + mx * Math.cos(a) - my * Math.sin(a) - b.width / 2;
      b.y = cy + mx * Math.sin(a) + my * Math.cos(a) - b.height / 2;
      b.rotation = (b.rotation + box.rotation) % 360;
    }
  }
  return g;
}

/* ---------------- Aperçu SVG (vignettes du catalogue) ---------------- */

/** Lissage façon Catmull-Rom (équivalent visuel de la tension Konva). */
function smoothPath(pts: [number, number][], closed: boolean, tension: number): string {
  if (pts.length < 2) return "";
  if (tension <= 0 || pts.length < 3) return `M${pts.map((p) => p.join(",")).join("L")}${closed ? "Z" : ""}`;
  const n = pts.length;
  const get = (i: number) => (closed ? pts[(i + n) % n]! : pts[Math.max(0, Math.min(n - 1, i))]!);
  let d = `M${pts[0]!.join(",")}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const k = tension / 3;
    const c1 = [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k];
    const c2 = [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k];
    d += `C${c1.map((v) => v.toFixed(2)).join(",")} ${c2.map((v) => v.toFixed(2)).join(",")} ${p2.join(",")}`;
  }
  return d + (closed ? "Z" : "");
}

function polyPoints(cx: number, cy: number, rx: number, ry: number, n: number, inner?: number): string {
  const out: string[] = [];
  const count = inner === undefined ? n : n * 2;
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + (i / count) * Math.PI * 2;
    const k = inner === undefined || i % 2 === 0 ? 1 : inner;
    out.push(`${(cx + Math.cos(a) * rx * k).toFixed(2)},${(cy + Math.sin(a) * ry * k).toFixed(2)}`);
  }
  return out.join(" ");
}

export function shapeSvg(def: ShapeDef, size = 64, colors: Partial<ShapeColors> = {}): string {
  const c = { ...DEFAULT_SHAPE_COLORS, ...colors };
  const W = def.aspect >= 1 ? size : size * def.aspect;
  const H = def.aspect >= 1 ? size / def.aspect : size;
  const unit = Math.min(W, H);
  const col = (s?: Slot) => (!s || s === "none" ? "none" : c[s]);
  const parts: string[] = [];
  const hasCut = def.prims.some((p) => p.cut);
  for (const p of def.prims) {
    const common = `fill="${p.cut ? "black" : col(p.fill)}" stroke="${p.cut ? "none" : col(p.stroke)}" stroke-width="${((p.sw ?? 0.04) * unit).toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"${p.opacity !== undefined ? ` opacity="${p.opacity}"` : ""}`;
    if (p.k === "path") {
      const pts: [number, number][] = [];
      for (let k = 0; k < p.pts.length; k += 2) pts.push([+(p.pts[k]! * W).toFixed(2), +(p.pts[k + 1]! * H).toFixed(2)]);
      parts.push(`<path d="${smoothPath(pts, p.closed, p.tension ?? 0)}" ${common}/>`);
      continue;
    }
    const x = p.x * W, y = p.y * H, w = p.w * W, h = p.h * H;
    const tr = p.rot ? ` transform="rotate(${p.rot} ${(x + w / 2).toFixed(2)} ${(y + h / 2).toFixed(2)})"` : "";
    if (p.k === "ellipse") parts.push(`<ellipse cx="${(x + w / 2).toFixed(2)}" cy="${(y + h / 2).toFixed(2)}" rx="${(w / 2).toFixed(2)}" ry="${(h / 2).toFixed(2)}" ${common}${tr}/>`);
    else if (p.k === "rect") parts.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${((p.r ?? 0) * Math.min(w, h)).toFixed(2)}" ${common}${tr}/>`);
    else if (p.k === "star") parts.push(`<polygon points="${polyPoints(x + w / 2, y + h / 2, w / 2, h / 2, p.n, p.inner)}" ${common}${tr}/>`);
    else if (p.k === "polygon") parts.push(`<polygon points="${polyPoints(x + w / 2, y + h / 2, w / 2, h / 2, p.sides)}" ${common}${tr}/>`);
  }
  // Les découpes percent ce qui précède : rendu par masque.
  let body = parts.join("");
  if (hasCut) {
    const mask = def.prims.map((p, i) => (p.cut ? parts[i]!.replace(/fill="black"/, 'fill="black"') : parts[i]!.replace(/fill="[^"]*"/, 'fill="white"').replace(/stroke="[^"]*"/, 'stroke="white"'))).join("");
    body = `<defs><mask id="m-${def.id}">${mask}</mask></defs><g mask="url(#m-${def.id})">${def.prims.map((p, i) => (p.cut ? "" : parts[i])).join("")}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}" width="${W.toFixed(0)}" height="${H.toFixed(0)}">${body}</svg>`;
}
