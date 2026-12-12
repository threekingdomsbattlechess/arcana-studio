/**
 * Symboles d'extension de Three Kingdoms Battle Chess (rôles des personnages).
 * Masques PNG blancs sur fond transparent dans public/forge/sets/tkbc, teintés selon la rareté.
 * Utilisés par l'espace « Créer » (page /forge) et par l'assistant de l'Atelier.
 */
import type { Rarity } from "@/lib/wizard/build";

export const TKBC_SYMBOLS: readonly { id: string; label: string }[] = [
  { id: "animaux", label: "Animaux" }, { id: "archer", label: "Archer" }, { id: "cavalier", label: "Cavalier" },
  { id: "champion", label: "Champion" }, { id: "clown", label: "Clown" }, { id: "creature", label: "Créature" },
  { id: "divinite", label: "Divinité" }, { id: "eminence", label: "Éminence" }, { id: "emissaire", label: "Émissaire" },
  { id: "farceur", label: "Farceur" }, { id: "fidele", label: "Fidèle" }, { id: "fou", label: "Fou" },
  { id: "geisha", label: "Geisha" }, { id: "heritier", label: "Héritier" }, { id: "jiangshi", label: "Jiangshi" },
  { id: "lame", label: "Lame" }, { id: "pion", label: "Pion" }, { id: "reine", label: "Reine" },
  { id: "roi", label: "Roi" }, { id: "sage", label: "Sage" }, { id: "sceau", label: "Sceau" },
  { id: "spectre", label: "Spectre" }, { id: "tour", label: "Tour" }, { id: "traitre", label: "Traître" },
  { id: "yaoguai", label: "Yaoguai" },
];

export const tkbcSymbolUrl = (id: string) => `/forge/sets/tkbc/${id}.png`;

/** Teintes des raretés (clair → foncé), alignées sur les symboles générés de l'assistant. */
const TINTS: Record<Rarity, [string, string, string]> = {
  common: ["#3a3a3a", "#1c1c1c", "#050505"],
  uncommon: ["#eef3f6", "#b9c6ce", "#6e7c86"],
  rare: ["#f8e39a", "#d9b452", "#8a6a1f"],
  mythic: ["#ffc070", "#f07a32", "#a2321a"],
  special: ["#e3d1ff", "#a985ea", "#4b2a8c"],
};

function loadMask(id: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error(`Symbole « ${id} » introuvable`));
    im.src = tkbcSymbolUrl(id);
  });
}

/** Rend le symbole teinté (contour sombre ou clair pour la rareté commune) en PNG data URL. */
export async function renderTkbcSymbol(id: string, rarity: Rarity, size = 256): Promise<string> {
  if (!TKBC_SYMBOLS.some((s) => s.id === id)) throw new Error("Symbole inconnu");
  const mask = await loadMask(id);
  const pad = Math.ceil(size * 0.05);
  const inner = size - pad * 2;
  const tint = (fill: (ctx: CanvasRenderingContext2D) => string | CanvasGradient) => {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const x = c.getContext("2d")!;
    x.drawImage(mask, pad, pad, inner, inner);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = fill(x);
    x.fillRect(0, 0, size, size);
    return c;
  };
  const out = document.createElement("canvas");
  out.width = out.height = size;
  const o = out.getContext("2d")!;
  const outline = tint(() => (rarity === "common" ? "#e8e2d8" : "#111111"));
  const d = Math.max(1, size * 0.025);
  for (let a = 0; a < 16; a++) o.drawImage(outline, Math.cos((a * Math.PI) / 8) * d, Math.sin((a * Math.PI) / 8) * d);
  const [c1, c2, c3] = TINTS[rarity] ?? TINTS.rare;
  o.drawImage(tint((x) => {
    const g = x.createLinearGradient(pad, pad, size - pad, size - pad);
    g.addColorStop(0, c1);
    g.addColorStop(0.5, c2);
    g.addColorStop(1, c3);
    return g;
  }), 0, 0);
  o.drawImage(tint((x) => {
    const g = x.createLinearGradient(0, pad, 0, size * 0.55);
    g.addColorStop(0, "rgba(255,255,255,.32)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    return g;
  }), 0, 0);
  return out.toDataURL("image/png");
}
