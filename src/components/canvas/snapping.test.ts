import { describe, expect, it } from "vitest";
import { snapBox, unionBoxes, intersects } from "./snapping";
import { normalizePath, polygonPoints } from "./shapes";

describe("magnétisme", () => {
  it("aimante le bord le plus proche dans le seuil", () => {
    const r = snapBox({ x: 103, y: 50, width: 100, height: 40 }, { xs: [100, 372], ys: [] }, 6);
    expect(r.dx).toBe(-3);
    expect(r.dy).toBe(0);
    expect(r.lines).toEqual([{ orientation: "vertical", position: 100 }]);
  });
  it("aimante le centre", () => {
    const r = snapBox({ x: 0, y: 0, width: 100, height: 100 }, { xs: [52], ys: [48] }, 5);
    expect(r.dx).toBe(2);
    expect(r.dy).toBe(-2);
  });
  it("ignore hors seuil", () => {
    expect(snapBox({ x: 0, y: 0, width: 10, height: 10 }, { xs: [50], ys: [50] }, 5)).toEqual({ dx: 0, dy: 0, lines: [] });
  });
  it("union et intersection", () => {
    expect(unionBoxes([{ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 5, width: 5, height: 10 }])).toEqual({ x: 0, y: 0, width: 25, height: 15 });
    expect(intersects({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toBe(true);
    expect(intersects({ x: 0, y: 0, width: 10, height: 10 }, { x: 11, y: 0, width: 10, height: 10 })).toBe(false);
  });
});

describe("formes", () => {
  it("normalise un tracé", () => {
    const n = normalizePath([10, 10, 110, 60]);
    expect(n).toEqual({ x: 10, y: 10, width: 100, height: 50, points: [0, 0, 1, 1] });
  });
  it("gère une ligne horizontale", () => {
    const n = normalizePath([0, 5, 100, 5]);
    expect(n.height).toBe(1);
    expect(n.points[1]).toBeCloseTo(0.5);
  });
  it("polygone régulier", () => {
    const p = polygonPoints(4, 100, 100);
    expect(p[0]).toBeCloseTo(50);
    expect(p[1]).toBeCloseTo(0);
  });
});
