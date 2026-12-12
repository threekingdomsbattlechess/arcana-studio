import { describe, expect, it } from "vitest";
import { forgeCardSchema, forgeCardToProject } from "./toProject";
import type { Layer, TextLayer } from "@/lib/document/types";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
let n = 0;
const fakeImage = async (dataUrl: string, name: string) => ({ assetId: `a${++n}`, dataUrl, meta: { id: `a${n}`, name, mime: "image/png", width: 100, height: 100, bytes: 10 } });

const card = {
  name: "Phénix des braises",
  W: 744,
  H: 1039,
  frame: PNG,
  art: { x: 58, y: 118, w: 628, h: 462, src: PNG },
  title: { text: "Phénix des braises", x: 70, w: 487, cy: 77, size: 34, align: "left" as const, color: "#17110e" },
  typeLine: { text: "Créature — Phénix", x: 70, w: 572, cy: 618, size: 28, color: "#17110e" },
  mana: { cost: "{3}{R}{R}", right: 676, cy: 77, size: 34 },
  rules: { text: "Vol\n{R} : +1/+0.", flavor: "« Cendres. »", tb: { fs: 27, x: 84, w: 576, top: 681, bottom: 910, flTop: 878, ink: "#17110e" }, box: { x: 62, y: 654, w: 620, h: 284, ink: "#17110e" } },
  pt: { text: "4/2", cx: 629, cy: 944, size: 36, w: 110, color: "#17110e" },
  icons: { "3": PNG, R: PNG },
};

describe("création rapide → Atelier", () => {
  it("valide le message de la page Créer", () => {
    expect(forgeCardSchema.safeParse(card).success).toBe(true);
    expect(forgeCardSchema.safeParse({ ...card, frame: "javascript:alert(1)" }).success).toBe(false);
  });

  it("construit un projet à calques modifiables", async () => {
    const { project, assetData } = await forgeCardToProject(forgeCardSchema.parse(card), fakeImage);
    const layers = project.cards[0]!.faces[0]!.layers as Layer[];
    expect(layers.map((l) => l.role)).toEqual(["art", "outer", "title", "mana", "type", "text", "flavor", "stats"]);
    const title = layers.find((l) => l.role === "title") as TextLayer;
    expect(title.text).toBe("Phénix des braises");
    expect(title.fontFamily).toBe("Cinzel");
    const rules = layers.find((l) => l.role === "text") as TextLayer;
    expect(rules.symbols?.R).toBeTruthy();
    // Toutes les images utilisées sont fournies avec le projet
    for (const id of Object.keys(project.assets)) expect(assetData[id]).toBeTruthy();
    expect(Object.keys(project.assets).length).toBe(4);
  });
});
