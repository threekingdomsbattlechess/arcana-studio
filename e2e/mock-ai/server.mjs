/**
 * Faux fournisseur IA, UNIQUEMENT pour les tests automatisés.
 *
 * Il parle les mêmes protocoles HTTP qu'Anthropic (/v1/messages) et
 * qu'OpenAI (/v1/images/generations, /v1/images/edits) afin de tester de bout
 * en bout le vrai code de l'application (adaptateurs, validation, interface)
 * sans clé ni coût. Ses réponses sont déterministes et calculées à partir de
 * la requête reçue (structure de la carte, masque, taille demandée…) : il ne
 * remplace en rien un vrai modèle et n'est jamais utilisé par l'application.
 */
import http from "node:http";
import { PNG } from "pngjs";

export const MOCK_KEY = "test-key";

function png(width, height, painter) {
  const img = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const [r, g, b, a] = painter(x, y);
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = a;
    }
  }
  return PNG.sync.write(img).toString("base64");
}

function schemaKeys(body) {
  const schema = body?.output_config?.format?.schema;
  return schema?.properties ? Object.keys(schema.properties) : [];
}

function allText(body) {
  const parts = [];
  for (const m of body.messages ?? []) {
    if (typeof m.content === "string") parts.push(m.content);
    else for (const c of m.content ?? []) if (c.type === "text") parts.push(c.text);
  }
  return parts.join("\n");
}

function findLayers(layers, pred, out = []) {
  for (const l of layers ?? []) {
    if (pred(l)) out.push(l);
    if (l.children) findLayers(l.children, pred, out);
  }
  return out;
}

function editPlan(body) {
  const text = allText(body);
  const ctxMatch = text.match(/Structure actuelle de la face \(JSON\) :\n(.*)/);
  const ctx = ctxMatch ? JSON.parse(ctxMatch[1]) : { layers: [] };
  const demand = (text.match(/Demande : (.*)/)?.[1] ?? "").toLowerCase();
  const color = demand.includes("rose") ? "#F4C2D7" : demand.includes("noir") ? "#000000" : "#D9C5F0";
  if (demand.includes("invalide")) {
    const t = findLayers(ctx.layers, (l) => l.role === "outer")[0];
    return { reply: "Proposition volontairement invalide.", operations: [{ action: "update", targetId: t?.id ?? "x", patchJson: JSON.stringify({ couleurInexistante: 3 }), layerJson: null, parentId: null, index: null, position: null }], imageTasks: [] };
  }
  if (demand.includes("contour extérieur") || demand.includes("contour exterieur")) {
    const t = findLayers(ctx.layers, (l) => l.role === "outer")[0];
    if (!t) return { reply: "Je ne trouve pas de contour extérieur.", operations: [], imageTasks: [] };
    return {
      reply: `Je propose de passer le contour extérieur en ${color}.`,
      operations: [{ action: "update", targetId: t.id, patchJson: JSON.stringify({ fill: { kind: "solid", color } }), layerJson: null, parentId: null, index: null, position: null }],
      imageTasks: [],
    };
  }
  if (demand.includes("ornement")) {
    return {
      reply: "J'ajoute une étoile dorée en haut.",
      operations: [{ action: "add", targetId: null, patchJson: null, layerJson: JSON.stringify({ type: "star", name: "Étoile dorée", role: "ornament", x: 300, y: 20, width: 120, height: 120, fill: { kind: "solid", color: "#E8B530" } }), parentId: null, index: null, position: null }],
      imageTasks: [],
    };
  }
  if (demand.includes("fond de l'image") || demand.includes("fond de l’image")) {
    const img = findLayers(ctx.layers, (l) => l.type === "image")[0];
    return { reply: "La suppression du fond est une retouche d'image : je la prépare.", operations: [], imageTasks: [{ kind: "remove_background", targetId: img?.id ?? null, prompt: "Supprimer le fond" }] };
  }
  return { reply: "Quel élément voulez-vous modifier ?", operations: [], imageTasks: [] };
}

const createPlan = () => ({
  reply: "Une créature dragon au cadre pastel bleu et violet.",
  typeId: "creature",
  styleId: "pastel",
  title: "Dragon des cerisiers",
  manaCost: "3✦",
  typeLine: "Créature — Dragon",
  rules: "Vol, vigilance\nQuand ce dragon arrive, regardez les trois cartes du dessus de votre bibliothèque, puis remettez-les dans l'ordre de votre choix.\n2✦ : Le dragon gagne +1/+1 jusqu'à la fin du tour.\nÀ la fin de votre tour, si vous contrôlez trois fleurs ou plus, piochez une carte.",
  flavor: "« Ses ailes sèment des pétales. »",
  stats: "4/4",
  colorOverrides: [{ role: "outer", color: "#9DB4F0" }, { role: "inner", color: "#C9B6F2" }],
  extraLayersJson: [JSON.stringify({ type: "star", name: "Fleur de cerisier", role: "ornament", x: 20, y: 420, width: 90, height: 90, points: 5, innerRatio: 0.5, fill: { kind: "solid", color: "#F6B8D0" } })],
  ornaments: [
    { shapeId: "corner-curl-thin", x: 0.025, y: 0.012, width: 0.06, height: 0.042, rotation: 0, mirror: "none", color: "#F6B8D0", accent: "" },
    { shapeId: "corner-curl-thin", x: 0.92, y: 0.012, width: 0.06, height: 0.042, rotation: 0, mirror: "x", color: "#F6B8D0", accent: "" },
    { shapeId: "badge-circle", x: 0.4, y: 0.07, width: 0.1, height: 0.07, rotation: 0, mirror: "none", color: "", accent: "" },
    { shapeId: "forme-inventee", x: 0.5, y: 0.3, width: 0.1, height: 0.1, rotation: 0, mirror: "none", color: "", accent: "" },
  ],
  illustrationPrompt: "An asian dragon among cherry blossoms, manga style, pastel blue and violet",
  backgroundPrompt: "Soft pastel watercolor texture with faint cherry petals",
});

function framePlan(body) {
  const n = Number(String(body.system ?? "").match(/exactement (\d+) proposition/)?.[1] ?? 1);
  const W = Number(String(body.system ?? "").match(/cadre de (\d+) × (\d+) px/)?.[1] ?? 744);
  const H = Number(String(body.system ?? "").match(/cadre de (\d+) × (\d+) px/)?.[2] ?? 1039);
  const colors = ["#F2B5D4", "#B5D4F2", "#C8F2B5"];
  const proposals = Array.from({ length: n }, (_, i) => ({
    name: `Cadre sakura ${i + 1}`,
    description: "Contour noir, ornements roses, centre transparent.",
    layersJson: JSON.stringify([
      {
        type: "group",
        name: "Cadre",
        isolate: true,
        children: [
          { type: "rect", name: "Contour extérieur", role: "outer", x: 0, y: 0, width: W, height: H, cornerRadius: 30, fill: { kind: "solid", color: "#111111" } },
          { type: "rect", name: "Bordure", role: "inner", x: 24, y: 24, width: W - 48, height: H - 48, cornerRadius: 20, fill: { kind: "solid", color: colors[i % 3] } },
          { type: "star", name: "Ornement", role: "ornament", x: W / 2 - 40, y: 6, width: 80, height: 80, fill: { kind: "solid", color: "#FFFFFF" } },
          { type: "rect", name: "Ouverture", role: "art", x: 60, y: 120, width: W - 120, height: H - 240, blendMode: "destination-out", fill: { kind: "solid", color: "#000000" } },
        ],
      },
    ]),
  }));
  return { reply: `${n} proposition(s) de cadre.`, proposals };
}

function analysisPlan(body) {
  const hasImage = (body.messages ?? []).some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === "image"));
  if (!hasImage) throw new Error("image attendue");
  return {
    summary: "Carte verticale : bordure sombre, grande zone d'illustration, bandeau de titre en haut, bloc de texte en bas.",
    background: "#202020",
    palette: ["#202020", "#C8A050", "#F0E6D0"],
    elements: [
      { role: "outer", shape: "rect", name: "Bordure", x: 0, y: 0, width: 1, height: 1, fill: "#202020", stroke: "", strokeWidth: 0, cornerRadius: 0.04, text: "", fontSize: 0, align: "left" },
      { role: "title", shape: "rect", name: "Bandeau de titre", x: 0.06, y: 0.05, width: 0.88, height: 0.08, fill: "#F0E6D0", stroke: "#C8A050", strokeWidth: 0.008, cornerRadius: 0.01, text: "", fontSize: 0, align: "left" },
      { role: "title", shape: "text", name: "Titre", x: 0.08, y: 0.06, width: 0.8, height: 0.06, fill: "#111111", stroke: "", strokeWidth: 0, cornerRadius: 0, text: "Nom de la carte", fontSize: 0.035, align: "left" },
      { role: "art", shape: "rect", name: "Zone d'illustration", x: 0.06, y: 0.15, width: 0.88, height: 0.45, fill: "#506070", stroke: "", strokeWidth: 0, cornerRadius: 0, text: "", fontSize: 0, align: "left" },
      { role: "text", shape: "rect", name: "Zone de texte", x: 0.06, y: 0.64, width: 0.88, height: 0.28, fill: "#F0E6D0", stroke: "", strokeWidth: 0, cornerRadius: 0.01, text: "", fontSize: 0, align: "left" },
    ],
  };
}

const textPlan = () => ({
  name: "Gardienne des brumes",
  typeLine: "Créature — Esprit",
  rules: "Vol\nLes autres esprits que vous contrôlez gagnent +1/+0.",
  flavor: "« Elle veille là où le chemin s'efface. »",
  stats: "2/3",
  loyalty: "",
  balanceNotes: "Pour un coût de 3, une 2/3 volante avec un bonus tribal reste raisonnable.",
  collectionThemes: ["Esprits des brumes", "Forêts anciennes"],
});

function frameBrief(body) {
  const n = Number(/exactement (\d+) proposition/.exec(body.system ?? "")?.[1] ?? 1);
  return {
    reply: "Deux cadres contrastés : bronze gravé et vitrail.",
    proposals: Array.from({ length: n }, (_, i) => ({
      name: `Cadre image ${i + 1}`,
      description: i === 0 ? "Bronze gravé, ornements celtiques" : "Vitrail aux tons froids",
      imagePrompt: `Ornate trading card frame number ${i + 1}, flat front view, empty art window, no text, no letters, no logo.`,
      artWindow: { x: 0.1, y: 0.12, width: 0.8, height: 0.45 },
    })),
  };
}

function decodePng(b64) {
  return PNG.sync.read(Buffer.from(b64, "base64"));
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

export function startMockAi(port = 0) {
  const log = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const send = (status, obj) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    try {
      if (req.method === "GET" && url.pathname === "/__log") return send(200, log);
      if (req.method === "POST" && url.pathname === "/__reset") {
        log.length = 0;
        return send(200, { ok: true });
      }
      const raw = await readBody(req);
      if (url.pathname === "/v1/messages") {
        const auth = req.headers["x-api-key"] ?? String(req.headers.authorization ?? "").replace(/^Bearer /, "");
        if (auth !== MOCK_KEY && auth !== `${MOCK_KEY}-org`) return send(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
        if (auth === `${MOCK_KEY}-org` && !req.headers["anthropic-workspace-id"]) {
          return send(400, { type: "error", error: { type: "invalid_request_error", message: "This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header with the ID of the workspace to use." } });
        }
        const body = JSON.parse(raw.toString("utf8"));
        const keys = schemaKeys(body);
        let out;
        let task;
        if (keys.includes("operations")) [task, out] = ["edit", editPlan(body)];
        else if (keys.includes("typeId")) [task, out] = ["create", createPlan()];
        else if (keys.includes("proposals") && body.output_config.format.schema.properties.proposals.items?.properties?.imagePrompt) [task, out] = ["frame_brief", frameBrief(body)];
        else if (keys.includes("refinedPrompt")) [task, out] = ["image_prompt", { refinedPrompt: `A majestic dragon, refined by the mock director. ${allText(body).slice(0, 200)} No text, no letters, no logo, no frame, no border.` }];
        else if (keys.includes("proposals")) [task, out] = ["frame", framePlan(body)];
        else if (keys.includes("elements")) [task, out] = ["analyze", analysisPlan(body)];
        else if (keys.includes("balanceNotes")) [task, out] = ["text", textPlan()];
        else return send(400, { type: "error", error: { type: "invalid_request_error", message: "schéma inattendu" } });
        log.push({ api: "messages", task, workspace: req.headers["anthropic-workspace-id"] ?? null, model: body.model, beta: String(req.headers["anthropic-beta"] ?? "") || null, fallbacks: body.fallbacks ?? null, effort: body.output_config?.effort ?? null });
        return send(200, {
          id: `msg_mock_${log.length}`,
          type: "message",
          role: "assistant",
          model: body.model,
          content: [{ type: "text", text: JSON.stringify(out) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        });
      }
      if (req.headers.authorization !== `Bearer ${MOCK_KEY}`) return send(401, { error: { message: "Incorrect API key provided" } });
      if (url.pathname === "/v1/images/generations") {
        const body = JSON.parse(raw.toString("utf8"));
        const [w, h] = String(body.size ?? "1024x1024").split("x").map(Number);
        // Image réduite d'un facteur 8 pour garder des tests rapides (proportions conservées).
        const W = Math.round(w / 8), H = Math.round(h / 8);
        const transparent = body.background === "transparent";
        const data = Array.from({ length: body.n ?? 1 }, (_, k) => ({
          b64_json: png(W, H, (x, y) => {
            const inside = (x - W / 2) ** 2 + (y - H / 2) ** 2 < (Math.min(W, H) / 3) ** 2;
            if (transparent && !inside) return [0, 0, 0, 0];
            return inside ? [220, 60 + k * 40, 90, 255] : [40, 80, Math.round((y / H) * 255), 255];
          }),
        }));
        log.push({ api: "images.generate", model: body.model, size: body.size, n: body.n, background: body.background, prompt: body.prompt });
        // Jetons au format de l'API Images (texte du prompt + ~1056 jetons par image 1024²).
        const usage = { input_tokens: 50, output_tokens: 1056 * data.length, input_tokens_details: { text_tokens: 50, image_tokens: 0 } };
        return send(200, { created: 1, data, output_format: "png", usage });
      }
      if (url.pathname === "/v1/images/edits") {
        const form = await new Request("http://x", { method: "POST", headers: { "content-type": req.headers["content-type"] }, body: raw }).formData();
        const image = form.get("image[]");
        const mask = form.get("mask");
        if (!image || typeof image === "string") return send(400, { error: { message: "image manquante" } });
        const src = PNG.sync.read(Buffer.from(await image.arrayBuffer()));
        const m = mask && typeof mask !== "string" ? PNG.sync.read(Buffer.from(await mask.arrayBuffer())) : null;
        if (m && (m.width !== src.width || m.height !== src.height)) return send(400, { error: { message: "mask size mismatch" } });
        const transparent = form.get("background") === "transparent";
        const out = new PNG({ width: src.width, height: src.height });
        const c0 = [src.data[0], src.data[1], src.data[2]];
        for (let i = 0; i < src.data.length; i += 4) {
          const editable = m ? m.data[i + 3] === 0 : true;
          let [r, g, b, a] = [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]];
          if (transparent) {
            const near = Math.abs(r - c0[0]) + Math.abs(g - c0[1]) + Math.abs(b - c0[2]) < 40;
            if (near) a = 0;
          } else if (editable) {
            [r, g, b] = [255 - r, 255 - g, 255 - b];
          }
          out.data[i] = r;
          out.data[i + 1] = g;
          out.data[i + 2] = b;
          out.data[i + 3] = a;
        }
        log.push({ api: "images.edit", model: form.get("model"), hasMask: !!m, background: form.get("background"), prompt: form.get("prompt"), width: src.width, height: src.height });
        const usage = { input_tokens: 340, output_tokens: 1056, input_tokens_details: { text_tokens: 40, image_tokens: 300 } };
        return send(200, { created: 1, data: [{ b64_json: PNG.sync.write(out).toString("base64") }], output_format: "png", usage });
      }
      send(404, { error: { message: `route inconnue ${url.pathname}` } });
    } catch (e) {
      send(500, { error: { message: String(e?.message ?? e) } });
    }
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ port: addr.port, url: `http://127.0.0.1:${addr.port}`, log, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.MOCK_AI_PORT ?? 3399);
  startMockAi(port).then((m) => console.log(`Faux fournisseur IA (tests) sur ${m.url}`));
}

export { decodePng };
