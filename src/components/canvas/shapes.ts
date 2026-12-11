/** Points des formes géométriques dans une boîte (0..w, 0..h). */
export function polygonPoints(sides: number, w: number, h: number): number[] {
  const pts: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
    pts.push(w / 2 + (Math.cos(a) * w) / 2, h / 2 + (Math.sin(a) * h) / 2);
  }
  return pts;
}

export function starPoints(points: number, innerRatio: number, w: number, h: number): number[] {
  const pts: number[] = [];
  const n = points * 2;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? 1 : innerRatio;
    pts.push(w / 2 + (Math.cos(a) * w * r) / 2, h / 2 + (Math.sin(a) * h * r) / 2);
  }
  return pts;
}

export function scalePathPoints(points: number[], w: number, h: number): number[] {
  return points.map((v, i) => (i % 2 === 0 ? v * w : v * h));
}

/** Normalise des points absolus en une boîte + points 0..1. */
export function normalizePath(abs: number[]): { x: number; y: number; width: number; height: number; points: number[] } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < abs.length; i += 2) {
    minX = Math.min(minX, abs[i]!);
    maxX = Math.max(maxX, abs[i]!);
    minY = Math.min(minY, abs[i + 1]!);
    maxY = Math.max(maxY, abs[i + 1]!);
  }
  let width = maxX - minX;
  let height = maxY - minY;
  // Ligne parfaitement horizontale/verticale : boîte d'épaisseur minimale centrée
  if (width < 1) {
    minX -= (1 - width) / 2;
    width = 1;
  }
  if (height < 1) {
    minY -= (1 - height) / 2;
    height = 1;
  }
  const points = abs.map((v, i) => (i % 2 === 0 ? (v - minX) / width : (v - minY) / height));
  return { x: minX, y: minY, width, height, points };
}

/** Simplification légère d'un tracé à main levée (distance minimale entre points). */
export function thinPoints(abs: number[], minDist: number): number[] {
  if (abs.length <= 4) return abs;
  const out = [abs[0]!, abs[1]!];
  for (let i = 2; i < abs.length - 2; i += 2) {
    const dx = abs[i]! - out[out.length - 2]!;
    const dy = abs[i + 1]! - out[out.length - 1]!;
    if (dx * dx + dy * dy >= minDist * minDist) out.push(abs[i]!, abs[i + 1]!);
  }
  out.push(abs[abs.length - 2]!, abs[abs.length - 1]!);
  return out;
}
