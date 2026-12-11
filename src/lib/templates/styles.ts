/**
 * Styles graphiques de départ, tous originaux (formes géométriques, aucune image).
 * Ils ne sont qu'un point de départ : chaque calque produit reste modifiable.
 */
import type { Paint } from "../document/types";

export type Ornament = "none" | "diamonds" | "circles" | "stars" | "petals" | "gears" | "lines" | "waves" | "brackets" | "clouds";

export interface StylePreset {
  id: string;
  name: string;
  tags: string[];
  outer: Paint;
  frame: Paint;
  art: Paint;
  zone: string;
  zoneStroke: string;
  text: string;
  accent: string;
  titleFont: string;
  bodyFont: string;
  titleBold: boolean;
  titleItalic: boolean;
  /** Arrondi des zones (mm) */
  zoneRadiusMm: number;
  /** Épaisseur des contours (mm) */
  strokeMm: number;
  /** Tirets sur les contours (styles croquis) */
  dashed: boolean;
  ornament: Ornament;
  /** Illustration sur toute la carte, zones semi-transparentes */
  fullArt: boolean;
  /** Pas de bordure extérieure */
  borderless: boolean;
  /** Opacité des zones de texte */
  zoneOpacity: number;
}

const lin = (angle: number, ...colors: string[]): Paint => ({
  kind: "linear",
  angle,
  stops: colors.map((color, i) => ({ offset: colors.length === 1 ? 0 : i / (colors.length - 1), color })),
});
const rad = (...colors: string[]): Paint => ({ kind: "radial", stops: colors.map((color, i) => ({ offset: i / (colors.length - 1), color })) });
const solid = (color: string): Paint => ({ kind: "solid", color });

const base: Omit<StylePreset, "id" | "name" | "tags"> = {
  outer: solid("#1B1B22"),
  frame: lin(90, "#C9B8E8", "#8E7CC3"),
  art: lin(135, "#3A2F5B", "#6D5BA8"),
  zone: "#F3EEFA",
  zoneStroke: "#2B2140",
  text: "#151018",
  accent: "#D4AF37",
  titleFont: "Georgia",
  bodyFont: "Georgia",
  titleBold: true,
  titleItalic: false,
  zoneRadiusMm: 1,
  strokeMm: 0.25,
  dashed: false,
  ornament: "none",
  fullArt: false,
  borderless: false,
  zoneOpacity: 1,
};

export const STYLES: StylePreset[] = [
  { ...base, id: "fantasy", name: "Fantasy", tags: ["fantasy"], outer: solid("#22180F"), frame: lin(90, "#C89B5A", "#7A5530"), art: lin(135, "#2D4A3E", "#7FA37A"), zone: "#F4E7CC", zoneStroke: "#4A3218", accent: "#E0B04A", ornament: "diamonds", titleFont: "Palatino Linotype" },
  { ...base, id: "manga", name: "Manga", tags: ["manga"], outer: solid("#111111"), frame: solid("#FFFFFF"), art: lin(160, "#FFFFFF", "#DADADA"), zone: "#FFFFFF", zoneStroke: "#111111", accent: "#FF3B6B", strokeMm: 0.5, zoneRadiusMm: 0, ornament: "lines", titleFont: "Impact", bodyFont: "Arial", titleBold: false },
  { ...base, id: "anime", name: "Anime", tags: ["anime", "manga"], outer: lin(90, "#5B7CFA", "#B05BFA"), frame: lin(135, "#E8F0FF", "#F7E8FF"), art: rad("#FFE7F3", "#9FB4FF"), zone: "#FFFFFF", zoneStroke: "#5B6BD8", accent: "#FF7AC6", zoneRadiusMm: 2.5, ornament: "stars", titleFont: "Trebuchet MS", bodyFont: "Verdana" },
  { ...base, id: "pastel", name: "Pastel", tags: ["pastel"], outer: lin(90, "#F6C6DA", "#C9C9FF"), frame: lin(90, "#FFF1F6", "#EEF0FF"), art: lin(135, "#FFD1DC", "#B5EAEA"), zone: "#FFFFFF", zoneStroke: "#B9A2D8", text: "#4B3B5C", accent: "#F5A3C7", zoneRadiusMm: 3, ornament: "petals", titleFont: "Trebuchet MS", bodyFont: "Trebuchet MS" },
  { ...base, id: "sketch", name: "Sketch", tags: ["sketch"], outer: solid("#FAF8F2"), frame: solid("#FAF8F2"), art: solid("#F0EDE4"), zone: "#FFFFFF", zoneStroke: "#3A3A3A", text: "#2A2A2A", accent: "#8A8A8A", strokeMm: 0.3, dashed: true, zoneRadiusMm: 0.5, titleFont: "Comic Sans MS", bodyFont: "Comic Sans MS", titleBold: false },
  { ...base, id: "rough-sketch", name: "Rough Sketch", tags: ["sketch"], outer: solid("#EDE6D6"), frame: solid("#EDE6D6"), art: lin(120, "#E2D9C4", "#CFC3A8"), zone: "#F7F2E6", zoneStroke: "#5A4E3C", text: "#3A3226", accent: "#A08B66", strokeMm: 0.6, dashed: true, zoneRadiusMm: 0, ornament: "brackets", titleFont: "Segoe Print", bodyFont: "Segoe Print", titleBold: false },
  { ...base, id: "storyboard", name: "Storyboard", tags: ["sketch", "minimaliste"], outer: solid("#FFFFFF"), frame: solid("#FFFFFF"), art: solid("#E9E9E9"), zone: "#FFFFFF", zoneStroke: "#000000", text: "#000000", accent: "#000000", strokeMm: 0.4, zoneRadiusMm: 0, titleFont: "Courier New", bodyFont: "Courier New" },
  { ...base, id: "line-art", name: "Line Art", tags: ["minimaliste"], outer: solid("#FFFFFF"), frame: { kind: "none" }, art: { kind: "none" }, zone: "#FFFFFF", zoneStroke: "#1A1A1A", text: "#1A1A1A", accent: "#1A1A1A", strokeMm: 0.35, zoneRadiusMm: 1.5, zoneOpacity: 0, titleFont: "Helvetica", bodyFont: "Helvetica", titleBold: false },
  { ...base, id: "aquarelle", name: "Aquarelle", tags: ["aquarelle", "pastel"], outer: rad("#E3F2F1", "#B9D7E8"), frame: rad("#FFFFFF", "#DCEEF2"), art: rad("#F9E0EC", "#A9D2E0", "#9CC9A6"), zone: "#FFFFFFCC", zoneStroke: "#7AA6B8", text: "#2E4A56", accent: "#E79BB5", zoneRadiusMm: 2, strokeMm: 0.15, ornament: "clouds", titleItalic: true },
  { ...base, id: "encre", name: "Encre de Chine", tags: ["sketch", "asie"], outer: solid("#0D0D0D"), frame: solid("#F2EEE3"), art: lin(90, "#F2EEE3", "#C9C2B0"), zone: "#F2EEE3", zoneStroke: "#0D0D0D", text: "#0D0D0D", accent: "#B3261E", strokeMm: 0.5, zoneRadiusMm: 0, ornament: "waves", titleFont: "Times New Roman" },
  { ...base, id: "gothique", name: "Gothique", tags: ["fantasy"], outer: solid("#0B0B0F"), frame: lin(90, "#3B2A3F", "#16101A"), art: lin(135, "#1D1424", "#4E2A3A"), zone: "#D8D0DC", zoneStroke: "#0B0B0F", text: "#120C14", accent: "#8E1B2E", ornament: "diamonds", titleFont: "Old English Text MT", zoneRadiusMm: 0 },
  { ...base, id: "art-nouveau", name: "Art nouveau", tags: ["fantasy"], outer: lin(90, "#5E7A4A", "#2F4A35"), frame: lin(90, "#E9DCB5", "#C6B07A"), art: lin(135, "#A9C0A0", "#E4D4A8"), zone: "#F6EED8", zoneStroke: "#5E4B26", text: "#3A2E14", accent: "#B8892E", zoneRadiusMm: 4, ornament: "petals", titleFont: "Papyrus" },
  { ...base, id: "asie-antique", name: "Asie antique", tags: ["asie"], outer: solid("#5A1414"), frame: lin(90, "#C9A24A", "#8A6420"), art: lin(135, "#7A2E1E", "#D9A35B"), zone: "#F3E6C8", zoneStroke: "#5A1414", text: "#2A0E0E", accent: "#D4AF37", zoneRadiusMm: 0.5, ornament: "clouds", titleFont: "Garamond" },
  { ...base, id: "japon", name: "Japon traditionnel", tags: ["asie"], outer: solid("#1E2A44"), frame: solid("#F4EFE4"), art: lin(180, "#F8D7DA", "#F4EFE4"), zone: "#FFFFFF", zoneStroke: "#C0392B", text: "#1E2A44", accent: "#C0392B", strokeMm: 0.35, zoneRadiusMm: 0, ornament: "waves", titleFont: "Yu Mincho" },
  { ...base, id: "chine", name: "Chine ancienne", tags: ["asie"], outer: solid("#7A0C0C"), frame: lin(90, "#B22222", "#7A0C0C"), art: rad("#F7D774", "#C0392B"), zone: "#FBEFD5", zoneStroke: "#D4AF37", text: "#4A0808", accent: "#D4AF37", strokeMm: 0.4, ornament: "circles", titleFont: "SimSun" },
  { ...base, id: "minimaliste", name: "Minimaliste", tags: ["minimaliste"], outer: solid("#FFFFFF"), frame: solid("#FFFFFF"), art: solid("#ECECEC"), zone: "#FFFFFF", zoneStroke: "#DDDDDD", text: "#222222", accent: "#222222", strokeMm: 0.15, zoneRadiusMm: 0, titleFont: "Helvetica", bodyFont: "Helvetica", titleBold: false },
  { ...base, id: "futuriste", name: "Futuriste", tags: ["futuriste"], outer: solid("#05060A"), frame: lin(90, "#0F1A2E", "#05060A"), art: lin(135, "#0B3D5C", "#1EE3CF"), zone: "#0E1626", zoneStroke: "#1EE3CF", text: "#D8FBFF", accent: "#FF2E88", zoneRadiusMm: 0.5, strokeMm: 0.3, ornament: "lines", titleFont: "Courier New", bodyFont: "Verdana" },
  { ...base, id: "steampunk", name: "Steampunk", tags: ["fantasy"], outer: solid("#2B1A0E"), frame: lin(90, "#B87333", "#6B3E1C"), art: lin(135, "#4A3A2A", "#A88B5A"), zone: "#EADBC0", zoneStroke: "#3E2612", text: "#2B1A0E", accent: "#CD7F32", ornament: "gears", titleFont: "Copperplate" },
  { ...base, id: "full-art", name: "Full Art", tags: ["fantasy"], outer: solid("#111111"), frame: { kind: "none" }, art: lin(160, "#29324F", "#B05B7A", "#F2B36B"), zone: "#11111199", zoneStroke: "#FFFFFF80", text: "#FFFFFF", accent: "#FFD86B", fullArt: true, zoneRadiusMm: 2 },
  { ...base, id: "sans-bordure", name: "Sans bordure", tags: ["minimaliste"], outer: { kind: "none" }, frame: { kind: "none" }, art: lin(135, "#3E5C76", "#9AB8C9"), zone: "#FFFFFFE6", zoneStroke: "#3E5C76", text: "#1B2A36", accent: "#3E5C76", borderless: true, zoneRadiusMm: 1.5 },
];

export function getStyle(id: string): StylePreset {
  return STYLES.find((s) => s.id === id) ?? STYLES[0]!;
}
