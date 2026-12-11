/**
 * Carte prête à remplir à partir d'un cadre : le cadre (copie modifiable) au-dessus,
 * une zone d'illustration dessous à l'emplacement de sa fenêtre, et des textes déjà
 * placés dans ses zones (titre, type, capacités, statistiques).
 */
import { createCard, createGroup, createRect, createText, defaultStroke, solid } from "../document/factory";
import { newId } from "../document/ids";
import { walkLayers } from "../document/tree";
import type { Card, GroupLayer, Layer, LayerRole, Paint } from "../document/types";
import { mmToDoc } from "../geometry/units";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameSource {
  widthMm: number;
  heightMm: number;
  cornerRadiusMm: number;
  layers: Layer[];
}

function reId(l: Layer): Layer {
  const c = { ...structuredClone(l), id: newId("l") } as Layer;
  if (c.type === "group") c.children = c.children.map(reId);
  return c;
}

const isZone = (l: Layer): l is Layer & Box & { fill?: Paint; blendMode: string } => l.type !== "group" && l.type !== "text" && l.type !== "image";

/** Couleur de texte lisible sur une zone (noir ou blanc) ; null si la zone n'a pas de couleur unie. */
function textColorOn(fill: Paint | undefined): string | null {
  if (!fill || fill.kind !== "solid") return null;
  const hex = fill.color.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return lum > 0.55 ? "#1A1A1A" : "#FFFFFF";
}

export function buildCardFromFrame(f: FrameSource, name: string): Card {
  const W = mmToDoc(f.widthMm);
  const H = mmToDoc(f.heightMm);
  const frameLayers = f.layers.map(reId);

  // Zones du cadre par rôle (première trouvée, n'importe où dans l'arbre)
  const zones: Partial<Record<LayerRole, Layer & Box & { fill?: Paint; blendMode: string }>> = {};
  walkLayers(frameLayers, (l) => {
    if (isZone(l) && l.role && !zones[l.role]) zones[l.role] = l;
  });

  // Fenêtre d'illustration : la zone « art » du cadre devient transparente (sinon l'image, posée dessous, serait cachée).
  const artZone = zones.art;
  const art: Box = artZone ? { x: artZone.x, y: artZone.y, width: artZone.width, height: artZone.height } : { x: W * 0.08, y: H * 0.12, width: W * 0.84, height: H * 0.45 };
  if (artZone && artZone.blendMode !== "destination-out") {
    (artZone as { fill: Paint }).fill = { kind: "none" };
    artZone.name = "Fenêtre du cadre (transparente)";
  }

  const frame: GroupLayer = createGroup(frameLayers, `Cadre : ${name}`.slice(0, 120));
  frame.isolate = true;
  frame.role = "";

  const placeholder = createRect({ name: "Zone d'illustration", ...art, fill: solid("#3A3A48"), stroke: defaultStroke(), cornerRadius: 0 });
  placeholder.role = "art";

  // Textes : dans les zones du cadre, sinon autour de la fenêtre d'illustration (cadres en image).
  const m = W * 0.06;
  const artBottom = art.y + art.height;
  const fallback: Record<string, Box> = {
    title: { x: m, y: Math.max(H * 0.035, art.y - H * 0.075), width: W - 2 * m, height: Math.min(H * 0.065, art.y - H * 0.04) },
    type: { x: m, y: artBottom + H * 0.012, width: W - 2 * m, height: H * 0.055 },
    text: { x: m, y: artBottom + H * 0.075, width: W - 2 * m, height: Math.max(H * 0.12, H * 0.9 - (artBottom + H * 0.075)) },
    stats: { x: W - m - W * 0.2, y: H * 0.9, width: W * 0.2, height: H * 0.055 },
  };
  const texts: Layer[] = [];
  const outlined = !zones.title && !zones.text; // cadre en image : texte clair cerné, lisible sur tout fond
  const make = (role: LayerRole, value: string, rel: { size: number; bold?: boolean; italic?: boolean; align?: "left" | "center" }) => {
    const z = zones[role];
    const box = z ?? fallback[role];
    if (!box || box.height <= 4) return;
    const color = (z && textColorOn(z.fill)) ?? (outlined ? "#FFFFFF" : "#1A1A1A");
    const inset = Math.min(box.height * 0.18, W * 0.02);
    const size = role === "text" ? Math.min(H * 0.03, box.height / 4) : Math.min(box.height * rel.size, H * 0.05);
    const t = createText({
      name: { title: "Titre", type: "Ligne de type", text: "Texte des capacités", stats: "Force / Endurance" }[role as string] ?? role,
      text: value,
      x: box.x + inset * 1.5,
      y: role === "text" ? box.y + inset * 1.5 : box.y + (box.height - size * 1.2) / 2,
      width: Math.max(10, box.width - inset * 3),
      fontSize: size,
      fontFamily: "Georgia",
      bold: rel.bold ?? false,
      italic: rel.italic ?? false,
      align: rel.align ?? "left",
      lineHeight: role === "text" ? 1.25 : 1.2,
      fill: solid(color),
      stroke: outlined && !z ? defaultStroke(true, "#000000", Math.max(1, size * 0.08)) : defaultStroke(),
    });
    t.role = role;
    texts.push(t);
  };
  make("title", "Nom de la carte", { size: 0.62, bold: true });
  make("type", "Créature — Type", { size: 0.58 });
  make("text", "Capacités de la carte.\nDeuxième capacité.", { size: 1 });
  if (zones.stats || !zones.title) make("stats", "2/2", { size: 0.7, bold: true, align: "center" });

  const card = createCard({ widthMm: f.widthMm, heightMm: f.heightMm, cornerRadiusMm: f.cornerRadiusMm, background: solid("#1E1B2E"), name });
  card.faces[0]!.layers = [placeholder, frame, ...texts];
  card.metadata = { ...card.metadata, fromFrame: "1", frameName: name.slice(0, 200) };
  return card;
}
