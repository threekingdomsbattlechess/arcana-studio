import { describe, expect, it } from "vitest";
import { codeFromFileName, normalizeSymbolCode, splitSymbolText, symbolCodesIn } from "./codes";
import { hasInlineSymbols, layoutRichText } from "./layout";

describe("codes de symboles", () => {
  it("normalise", () => {
    expect(normalizeSymbolCode("w")).toBe("W");
    expect(normalizeSymbolCode("{2}")).toBe("2");
    expect(normalizeSymbolCode("tap")).toBe("T");
    expect(normalizeSymbolCode("wu")).toBe("W/U");
    expect(normalizeSymbolCode("w/u")).toBe("W/U");
    expect(normalizeSymbolCode("2w")).toBe("2/W");
    expect(normalizeSymbolCode("wp")).toBe("W/P");
    expect(normalizeSymbolCode("15")).toBe("15");
    expect(normalizeSymbolCode("bonjour")).toBeNull();
  });
  it("devine le code d'après le nom de fichier", () => {
    expect(codeFromFileName("icones/W.svg")).toBe("W");
    expect(codeFromFileName("mana_u.png")).toBe("U");
    expect(codeFromFileName("{T}.png")).toBe("T");
    expect(codeFromFileName("ms-untap.svg")).toBe("Q");
    expect(codeFromFileName("symbol-10.png")).toBe("10");
    expect(codeFromFileName("r-g.png")).toBe("R/G");
    expect(codeFromFileName("fond.png")).toBeNull();
  });
  it("découpe un texte et ignore les codes absents", () => {
    const has = (c: string) => ["T", "W"].includes(c);
    expect(splitSymbolText("{T}: ajoutez {W} ou {U}.", has)).toEqual([
      { kind: "sym", code: "T" },
      { kind: "text", text: ": ajoutez " },
      { kind: "sym", code: "W" },
      { kind: "text", text: " ou {U}." },
    ]);
    expect(symbolCodesIn("{2}{w} et {tap}")).toEqual(["2", "W", "T"]);
    expect(hasInlineSymbols("{U}", { W: "a" })).toBe(false);
    expect(hasInlineSymbols("{w}", { W: "a" })).toBe(true);
  });
  it("met en page avec retours à la ligne et symboles", () => {
    const r = layoutRichText({ text: "{T}: piochez une carte.\nFin", width: 100, padding: 0, fontSize: 10, lineHeight: 1.2, align: "left", has: () => true, measure: (s) => s.length * 5 });
    expect(r.lines.length).toBeGreaterThanOrEqual(3);
    expect(r.lines[0]!.items[0]).toMatchObject({ kind: "sym", code: "T", x: 0 });
    expect(r.lines[0]!.items[1]).toMatchObject({ kind: "text" });
    expect(r.lines.at(-1)!.items[0]).toMatchObject({ kind: "text", text: "Fin" });
    for (const l of r.lines) expect(l.width).toBeLessThanOrEqual(100.01);
    expect(r.height).toBeCloseTo(r.lines.length * 12);
    const c = layoutRichText({ text: "ab", width: 100, padding: 0, fontSize: 10, lineHeight: 1, align: "center", has: () => true, measure: (s) => s.length * 5 });
    expect(c.lines[0]!.items[0]!.x).toBe(45);
  });
});
