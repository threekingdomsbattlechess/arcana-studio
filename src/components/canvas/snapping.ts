/** Magnétisme : calcule le décalage à appliquer pour aligner une boîte sur des lignes cibles. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapTargets {
  /** Lignes verticales (positions x) */
  xs: number[];
  /** Lignes horizontales (positions y) */
  ys: number[];
}

export interface SnapResult {
  dx: number;
  dy: number;
  lines: { orientation: "vertical" | "horizontal"; position: number }[];
}

function best(edges: number[], targets: number[], threshold: number): { delta: number; target: number } | null {
  let found: { delta: number; target: number } | null = null;
  for (const e of edges) {
    for (const t of targets) {
      const d = t - e;
      if (Math.abs(d) <= threshold && (!found || Math.abs(d) < Math.abs(found.delta))) found = { delta: d, target: t };
    }
  }
  return found;
}

export function snapBox(box: Box, targets: SnapTargets, threshold: number): SnapResult {
  const bx = best([box.x, box.x + box.width / 2, box.x + box.width], targets.xs, threshold);
  const by = best([box.y, box.y + box.height / 2, box.y + box.height], targets.ys, threshold);
  const lines: SnapResult["lines"] = [];
  if (bx) lines.push({ orientation: "vertical", position: bx.target });
  if (by) lines.push({ orientation: "horizontal", position: by.target });
  return { dx: bx?.delta ?? 0, dy: by?.delta ?? 0, lines };
}

/** Ajoute les lignes d'une grille autour d'une boîte. */
export function gridTargets(box: Box, step: number): SnapTargets {
  const xs: number[] = [];
  const ys: number[] = [];
  if (step <= 0) return { xs, ys };
  for (const v of [box.x, box.x + box.width]) {
    xs.push(Math.floor(v / step) * step, Math.ceil(v / step) * step);
  }
  for (const v of [box.y, box.y + box.height]) {
    ys.push(Math.floor(v / step) * step, Math.ceil(v / step) * step);
  }
  return { xs, ys };
}

export function unionBoxes(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const b of boxes) {
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.width);
    y2 = Math.max(y2, b.y + b.height);
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
