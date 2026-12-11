import { describe, expect, it } from "vitest";
import { hslToRgb, hsvToRgb, normalizeHex, parseHex, rgbToHsl, rgbToHsv, toHex, withAlpha } from "./color";
import { exportPixelSize, mmToDoc, docToMm } from "../geometry/units";

describe("couleurs", () => {
  it("normalise les saisies hexadécimales", () => {
    expect(normalizeHex("#abc")).toBe("#AABBCC");
    expect(normalizeHex("d9c5f0")).toBe("#D9C5F0");
    expect(normalizeHex("#D9C5F080")).toBe("#D9C5F080");
    expect(normalizeHex("#D9C5F0FF")).toBe("#D9C5F0");
    expect(normalizeHex("rose")).toBeNull();
  });
  it("gère l'alpha", () => {
    expect(withAlpha("#FF0000", 0.5)).toBe("#FF000080");
    expect(parseHex("#FF000080")!.a).toBeCloseTo(0.5, 2);
  });
  it("convertit RVB ↔ TSV ↔ TSL sans perte", () => {
    for (const hex of ["#D9C5F0", "#1E6FB8", "#000000", "#FFFFFF", "#C8352B"]) {
      const c = parseHex(hex)!;
      expect(toHex(hsvToRgb(rgbToHsv(c)))).toBe(hex);
      expect(toHex(hslToRgb(rgbToHsl(c)))).toBe(hex);
    }
  });
});

describe("unités", () => {
  it("63 × 88 mm à 300 DPI", () => {
    expect(exportPixelSize(63, 88, 300)).toEqual({ width: 744, height: 1039 });
    expect(docToMm(mmToDoc(63))).toBeCloseTo(63);
  });
});
