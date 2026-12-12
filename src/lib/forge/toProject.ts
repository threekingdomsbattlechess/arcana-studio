/**
 * Espace « Créer » (création rapide, page /forge) → projet à calques de l'Atelier.
 *
 * La page de création rapide envoie (postMessage, même origine) un rendu du cadre sans textes avec la
 * fenêtre d'illustration transparente, l'illustration recadrée, les positions relevées des textes et
 * les icônes des symboles. On en fait un vrai projet Arcana : illustration, cadre, titre, coût de mana,
 * ligne de type, règles, ambiance et force/endurance deviennent des calques modifiables.
 */
import { z } from "zod";
import { createCard, createImage, createProject, createText, solid } from "@/lib/document/factory";
import type { AssetMeta, Layer, LayerRole, Project } from "@/lib/document/types";
import { buildManaGroup, type WizardImage } from "@/lib/wizard/build";
import { normalizeSymbolCode, symbolCodesIn } from "@/lib/iconset/codes";

const dataImage = z.string().max(40_000_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/);
const num = z.number().finite();
const color = z.string().max(40);
const line = z.object({ text: z.string().max(400), x: num, w: num, cy: num, size: num, color, align: z.enum(["left", "center"]).optional() });

export const forgeCardSchema = z.object({
  name: z.string().max(200),
  W: num,
  H: num,
  frame: dataImage,
  art: z.object({ x: num, y: num, w: num, h: num, src: dataImage }).nullable(),
  title: line.nullable(),
  typeLine: line.nullable(),
  mana: z.object({ cost: z.string().max(200), right: num, cy: num, size: num }).nullable(),
  rules: z
    .object({
      text: z.string().max(4000),
      flavor: z.string().max(2000),
      tb: z.object({ fs: num, x: num, w: num, top: num, bottom: num, flTop: num.nullable(), ink: color }).nullable(),
      box: z.object({ x: num, y: num, w: num, h: num, ink: color }).nullable(),
    })
    .nullable(),
  pt: z.object({ text: z.string().max(40), cx: num, cy: num, size: num, w: num, color }).nullable(),
  icons: z.record(z.string().max(12), dataImage),
});
export type ForgeCard = z.infer<typeof forgeCardSchema>;

export const FORGE_MESSAGE = "arcana-forge:atelier";

/** Polices de la création rapide, servies depuis /forge/fonts (voir globals.css). */
export const FORGE_FONTS = { title: "Cinzel", text: "EB Garamond", ui: "Alegreya Sans" } as const;

const isColor = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) || /^rgba?\([\d\s.,%]+\)$/i.test(c) ? c : "#1b1613");

/** Charge les polices avant de construire les calques (Konva ne redessine pas quand une police arrive). */
export async function loadForgeFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all(
    ['700 30px "Cinzel"', '600 30px "Cinzel"', '500 30px "EB Garamond"', 'italic 500 30px "EB Garamond"'].map((f) => document.fonts.load(f).catch(() => [])),
  );
}

type ImageFactory = (dataUrl: string, name: string) => Promise<WizardImage>;

/**
 * Construit le projet. `makeImage` crée l'asset (identifiant + dimensions) à partir d'une data URL :
 * en pratique `wizardImageFromDataUrl`, injecté pour garder ce module testable sans DOM.
 */
export async function forgeCardToProject(card: ForgeCard, makeImage: ImageFactory): Promise<{ project: Project; assetData: Record<string, string> }> {
  const sx = 744 / (card.W || 744);
  const sy = 1039 / (card.H || 1039);
  const k = Math.min(sx, sy);
  const X = (v: number) => v * sx;
  const Y = (v: number) => v * sy;
  const assets: Record<string, AssetMeta> = {};
  const assetData: Record<string, string> = {};
  const add = (img: WizardImage) => {
    assets[img.assetId] = img.meta;
    assetData[img.assetId] = img.dataUrl;
    return img;
  };
  const layers: Layer[] = [];
  const text = (role: LayerRole, name: string, value: string, box: { x: number; y: number; width: number; height: number }, opts: Partial<Parameters<typeof createText>[0]>) => {
    const t = createText({ name, text: value, ...box, lineHeight: 1.15, autoHeight: false, ...opts });
    t.role = role;
    return t;
  };

  if (card.art) {
    const a = add(await makeImage(card.art.src, "Illustration"));
    const l = createImage({ assetId: a.assetId, name: "Illustration", x: X(card.art.x), y: Y(card.art.y), width: X(card.art.w), height: Y(card.art.h) });
    l.role = "art";
    layers.push(l);
  }

  const frame = add(await makeImage(card.frame, `Cadre — ${card.name}`));
  const fl = createImage({ assetId: frame.assetId, name: "Cadre", x: 0, y: 0, width: 744, height: 1039 });
  fl.role = "outer";
  layers.push(fl);

  // Icônes des symboles (coût de mana et règles), indexées par code normalisé
  const icons: Record<string, WizardImage> = {};
  for (const [raw, src] of Object.entries(card.icons)) {
    const code = normalizeSymbolCode(raw);
    if (!code || icons[code]) continue;
    icons[code] = await makeImage(src, `Symbole ${code}`);
  }
  const used = new Set<string>();

  if (card.title) {
    const t = card.title;
    const size = t.size * k * 0.98;
    // Konva ne rétrécit pas le texte : un peu de marge évite un retour à la ligne (graisse 700 contre 600 dans Créer)
    layers.push(text("title", "Titre", t.text, { x: X(t.x), y: Y(t.cy) - size * 0.75, width: Math.max(40, X(t.w) + 12), height: size * 1.5 }, { fontFamily: FORGE_FONTS.title, fontSize: size, bold: true, align: t.align === "center" ? "center" : "left", verticalAlign: "middle", fill: solid(isColor(t.color)) }));
  }
  if (card.mana && card.mana.cost) {
    const m = card.mana;
    const g = buildManaGroup(m.cost, X(m.right), Y(m.cy), m.size * k, icons);
    if (g) {
      layers.push(g);
      for (const c of symbolCodesIn(m.cost)) if (icons[c]) used.add(c);
    }
  }
  if (card.typeLine) {
    const t = card.typeLine;
    const size = t.size * k * 0.94;
    layers.push(text("type", "Ligne de type", t.text, { x: X(t.x), y: Y(t.cy) - size * 0.75, width: Math.max(40, X(t.w) + 14), height: size * 1.5 }, { fontFamily: FORGE_FONTS.title, fontSize: size, bold: true, verticalAlign: "middle", fill: solid(isColor(t.color)) }));
  }
  if (card.rules) {
    const r = card.rules;
    const ink = isColor(r.tb?.ink ?? r.box?.ink ?? "#1b1613");
    const fs = (r.tb?.fs ?? 28) * k;
    const bx = r.tb ? r.tb.x : (r.box?.x ?? 62) + 22;
    const bw = r.tb ? r.tb.w : (r.box?.w ?? 620) - 44;
    const boxTop = (r.box?.y ?? 654) + 18;
    const boxBottom = (r.box ? r.box.y + r.box.h : 938) - 16;
    const top = r.tb ? Math.max(boxTop, r.tb.top - 2) : boxTop;
    const flTop = r.tb?.flTop ?? null;
    const rulesBottom = r.flavor && flTop ? flTop - fs * 0.35 : boxBottom;
    const rules = text("text", "Règles", r.text, { x: X(bx), y: Y(top), width: X(bw), height: Math.max(fs * 1.4, Y(rulesBottom) - Y(top)) }, { fontFamily: FORGE_FONTS.text, fontSize: fs, verticalAlign: r.flavor ? "top" : "middle", fill: solid(ink) });
    const map: Record<string, string> = {};
    for (const c of symbolCodesIn(r.text)) if (icons[c]) { map[c] = icons[c]!.assetId; used.add(c); }
    if (Object.keys(map).length) rules.symbols = map;
    layers.push(rules);
    if (r.flavor) {
      const fTop = flTop ?? boxBottom - fs * 2.6;
      layers.push(text("flavor", "Texte d'ambiance", r.flavor, { x: X(bx), y: Y(fTop), width: X(bw), height: Math.max(fs * 1.4, Y(boxBottom) - Y(fTop)) }, { fontFamily: FORGE_FONTS.text, fontSize: fs, italic: true, fill: solid(ink) }));
    }
  }
  if (card.pt) {
    const p = card.pt;
    const size = p.size * k;
    layers.push(text("stats", "Force/endurance", p.text, { x: X(p.cx - p.w / 2), y: Y(p.cy) - size * 0.75, width: X(p.w), height: size * 1.5 }, { fontFamily: FORGE_FONTS.title, fontSize: size, bold: true, align: "center", verticalAlign: "middle", fill: solid(isColor(p.color)) }));
  }
  for (const c of used) add(icons[c]!);

  const doc = createCard({ name: card.name || "Carte", background: solid("#FFFFFF") });
  doc.faces[0]!.layers = layers;
  const project = createProject(card.name || "Carte créée", doc);
  project.assets = assets;
  return { project, assetData };
}
