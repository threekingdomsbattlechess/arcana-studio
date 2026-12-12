import { z } from "zod";
import { handleAi, readBody } from "@/server/ai/http";
import { checkImage, structured } from "@/server/ai/tasks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cadres dessinés par l'IA pour l'espace « Créer » (ancienne Forge de cartes) :
 * le modèle renvoie les couleurs du cadre et des calques SVG (décor, ornements, motif répétable).
 * Le SVG est nettoyé côté client avant tout affichage (aucun script, aucun lien externe).
 */
const requestSchema = z.object({
  prompt: z.string().trim().min(1).max(90_000),
  image: z
    .object({ data: z.string().min(1).max(17_000_000), mime: z.enum(["image/png", "image/jpeg", "image/webp"]) })
    .nullable()
    .optional(),
  quality: z.enum(["complex", "default"]).default("default"),
});

const hex = z.string().max(40);
const svg = z.string().max(60_000);
const frameSchema = z.object({
  n: z.string().max(120),
  base: hex,
  base2: hex,
  dark: hex,
  bar: hex,
  ink: hex,
  box: hex,
  boxInk: hex,
  border: hex,
  grad: z.string().max(40),
  shape: z.string().max(40),
  tex: z.string().max(40).nullable(),
  svgBg: svg,
  svgTop: svg,
  tile: svg.nullable(),
});

const str = { type: "string" };
const nullable = (s: Record<string, unknown>) => ({ anyOf: [s, { type: "null" }] });
const FRAME_JSON_SCHEMA = {
  type: "object",
  properties: {
    n: str,
    base: str,
    base2: str,
    dark: str,
    bar: str,
    ink: str,
    box: str,
    boxInk: str,
    border: str,
    grad: str,
    shape: str,
    tex: nullable(str),
    svgBg: str,
    svgTop: str,
    tile: nullable(str),
  },
  required: ["n", "base", "base2", "dark", "bar", "ink", "box", "boxInk", "border", "grad", "shape", "tex", "svgBg", "svgTop", "tile"],
  additionalProperties: false,
};

const SYSTEM = `Tu es illustrateur pour Arcana Studio et tu dessines en SVG des cadres ORIGINAUX de cartes à collectionner de style fantasy.
N'imite jamais un cadre officiel existant (aucun logo, aucune marque, aucun symbole de mana officiel) : invente toujours.
Tu réponds uniquement avec l'objet JSON demandé. Si un champ ne s'applique pas, mets null (tex, tile) ou une chaîne vide (svgBg, svgTop).`;

export function POST(req: Request) {
  return handleAi(req, "forge_frame", async () => {
    const body = await readBody(req, requestSchema);
    if (body.image) checkImage(body.image.data, body.image.mime, "Image jointe");
    const content: ({ type: "text"; text: string } | { type: "image"; mime: string; data: string })[] = [];
    if (body.image) content.push({ type: "image", mime: body.image.mime, data: body.image.data });
    content.push({ type: "text", text: body.prompt });
    const out = await structured(frameSchema, {
      task: "forge_frame",
      system: SYSTEM,
      messages: [{ role: "user", content }],
      schema: FRAME_JSON_SCHEMA,
      effort: body.quality === "complex" ? "high" : "medium",
      maxTokens: 32000,
    });
    if (out instanceof Response) return out;
    return Response.json({ frame: out.data, provider: out.provider, model: out.model });
  });
}
