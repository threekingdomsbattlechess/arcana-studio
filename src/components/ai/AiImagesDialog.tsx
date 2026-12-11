"use client";
import { useState } from "react";
import { useAi } from "@/store/ai";
import { errorText, generateImages, insertGeneratedImage } from "@/store/ai-actions";
import { saveDataUrlToLibrary, setImageAsBackground } from "@/store/library-actions";
import { useEditor } from "@/store/editor";
import type { GeneratedImage, ImageSize } from "@/lib/ai/protocol";
import { STYLES } from "@/lib/templates/styles";
import { Dialog } from "../ui/Dialog";
import { Button, Row, SelectField, Toggle } from "../ui/primitives";
import { Busy, ErrorBox, Unavailable, textareaCls } from "./parts";

const FRAMINGS = ["", "Portrait (buste)", "Personnage en pied", "Gros plan", "Plan large", "Paysage panoramique", "Vue de dessus", "Objet isolé", "Motif / texture répétable", "Symbole centré"];
const SUBJECTS = ["", "Personnage", "Créature", "Animal", "Monstre", "Paysage", "Objet", "Arme fantastique", "Bâtiment", "Symbole original", "Ornement", "Texture", "Arrière-plan"];

function fileToB64(file: File): Promise<{ image: string; mime: "image/png" | "image/jpeg" | "image/webp" }> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error("Image de référence : PNG, JPEG ou WebP."));
    if (file.size > 12 * 1024 * 1024) return reject(new Error("Image de référence trop lourde (12 Mo maximum)."));
    const r = new FileReader();
    r.onload = () => resolve({ image: String(r.result).split(",")[1]!, mime: file.type as "image/png" });
    r.onerror = () => reject(new Error("Lecture impossible"));
    r.readAsDataURL(file);
  });
}

export function AiImagesDialog({ onClose }: { onClose: () => void }) {
  const status = useAi((s) => s.status);
  const args = useAi((s) => s.dialogArgs);
  const hasProject = useEditor((s) => !!s.history);
  const [prompt, setPrompt] = useState(args?.prompt ?? "");
  const [subject, setSubject] = useState("");
  const [style, setStyle] = useState("");
  const [framing, setFraming] = useState("");
  const [colors, setColors] = useState("");
  const [size, setSize] = useState<ImageSize>("1024x1536");
  const [count, setCount] = useState<"1" | "2" | "3" | "4">("2");
  const [transparent, setTransparent] = useState(false);
  const chatOk = status?.chat.available ?? false;
  const [refineChoice, setRefine] = useState<boolean | null>(null);
  const refine = refineChoice ?? chatOk;
  const [promptBy, setPromptBy] = useState<string | null>(null);
  const [reference, setReference] = useState<File | null>(null);
  const [results, setResults] = useState<GeneratedImage[]>([]);
  const [usedPrompt, setUsedPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inserted, setInserted] = useState<Set<number>>(new Set());
  const [usage, setUsageState] = useState<"illustration" | "background">(args?.mode === "background" ? "background" : "illustration");
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const setUsage = (u: "illustration" | "background") => {
    setUsageState(u);
    if (u === "background") setSize("1024x1536");
  };

  const run = async () => {
    setError(null);
    setResults([]);
    setInserted(new Set());
    setSaved(new Set());
    setBusy(true);
    try {
      const ref = reference ? await fileToB64(reference) : null;
      const base = subject ? `${subject} : ${prompt}` : prompt;
      const full = usage === "background" ? `Fond de carte à collectionner, plein cadre : ${base}. Texture ou décor décoratif, sans sujet central marqué, sans texte, sans cadre.` : base;
      const res = await generateImages({ prompt: full, style, framing, colors, size, count: Number(count), transparent, reference: ref, refine: refine && (status?.chat.available ?? false) });
      setResults(res.images);
      setUsedPrompt(res.prompt);
      setPromptBy(res.promptModel ?? null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const insert = async (i: number, placement: "art" | "center") => {
    const img = results[i];
    if (!img) return;
    const id = await insertGeneratedImage(img, (prompt.slice(0, 40) || "Illustration IA").trim(), placement);
    if (id) setInserted((s) => new Set(s).add(i));
  };

  const asBackground = async (i: number) => {
    const img = results[i];
    if (!img) return;
    const dataUrl = `data:${img.mime};base64,${img.data}`;
    const el = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = dataUrl;
    });
    const id = await setImageAsBackground(dataUrl, { id: "tmp", name: "fond.png", mime: img.mime, width: el.naturalWidth, height: el.naturalHeight, bytes: Math.round((img.data.length * 3) / 4) }, "Fond de carte IA");
    if (id) setInserted((s) => new Set(s).add(i));
  };
  const save = async (i: number) => {
    const img = results[i];
    if (!img) return;
    await saveDataUrlToLibrary(`data:${img.mime};base64,${img.data}`, (usage === "background" ? `Fond — ${prompt}` : prompt).slice(0, 60).trim() || "Image IA", usage === "background" ? ["fond", "ia"] : ["illustration", "ia"]);
    setSaved((s) => new Set(s).add(i));
    useEditor.getState().toast("Image enregistrée dans votre bibliothèque (Images)", "success");
  };

  return (
    <Dialog title="Générer une illustration ou un fond" onClose={onClose} width={820} footer={<><Button onClick={onClose}>Fermer</Button><Button variant="primary" disabled={busy || !prompt.trim() || !status?.imageGeneration.available} onClick={() => void run()} data-testid="ai-images-run">Générer</Button></>}>
      <div className="space-y-3">
        {!status?.imageGeneration.available && <Unavailable reason={status?.imageGeneration.reason} />}
        <textarea aria-label="Description de l'image" data-testid="ai-images-prompt" rows={3} className={textareaCls} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ex. : un dragon asiatique enroulé autour d'un cerisier en fleurs" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          <Row label="Usage"><SelectField label="Usage" testId="ai-images-usage" value={usage} options={[{ value: "illustration", label: "Illustration" }, { value: "background", label: "Fond de carte" }]} onChange={setUsage} /></Row>
          <Row label="Sujet"><SelectField label="Sujet" value={subject} options={SUBJECTS.map((s) => ({ value: s, label: s || "Libre" }))} onChange={setSubject} /></Row>
          <Row label="Style"><SelectField label="Style" testId="ai-images-style" value={style} options={[{ value: "", label: "Libre" }, ...STYLES.map((s) => ({ value: s.name, label: s.name }))]} onChange={setStyle} /></Row>
          <Row label="Cadrage"><SelectField label="Cadrage" value={framing} options={FRAMINGS.map((s) => ({ value: s, label: s || "Libre" }))} onChange={setFraming} /></Row>
          <Row label="Couleurs"><input aria-label="Couleurs" className={textareaCls} value={colors} onChange={(e) => setColors(e.target.value)} placeholder="bleu pastel, violet" /></Row>
          <Row label="Format"><SelectField label="Format" testId="ai-images-size" value={size} options={[{ value: "1024x1536", label: "Portrait 2:3" }, { value: "1024x1024", label: "Carré" }, { value: "1536x1024", label: "Paysage 3:2" }]} onChange={setSize} /></Row>
          <Row label="Variantes"><SelectField label="Variantes" testId="ai-images-count" value={count} options={["1", "2", "3", "4"].map((v) => ({ value: v as "1", label: v }))} onChange={setCount} /></Row>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Toggle label="Fond transparent (si le modèle le permet)" checked={transparent} onChange={setTransparent} testId="ai-images-transparent" />
          {status?.chat.available && <Toggle label="Prompt rédigé par Claude" checked={refine} onChange={setRefine} testId="ai-images-refine" />}
          <label className="flex items-center gap-2 text-xs">Image de référence <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setReference(e.target.files?.[0] ?? null)} className="text-xs" /></label>
        </div>
        <p className="text-[11px] text-[var(--muted)]">Les images générées sont matricielles : elles s'ajoutent comme calques image indépendants, sans toucher aux textes ni aux formes.</p>
        <Busy on={busy} label="Génération en cours (cela peut prendre une minute)…" />
        <ErrorBox error={error} />
        {results.length > 0 && (
          <>
            <ul className="grid grid-cols-4 gap-3" data-testid="ai-images-results">
              {results.map((img, i) => (
                <li key={i} className="space-y-1.5" data-testid="ai-image-result">
                  <img src={`data:${img.mime};base64,${img.data}`} alt={`Variante ${i + 1}`} className="checker w-full rounded border border-[var(--border)]" />
                  {inserted.has(i) ? (
                    <p className="text-[11px] text-emerald-400">Ajoutée à la carte</p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {usage === "background" ? (
                        <Button size="sm" variant="primary" disabled={!hasProject} onClick={() => void asBackground(i)} data-testid="ai-image-background">Comme fond de carte</Button>
                      ) : (
                        <>
                          <Button size="sm" variant="primary" disabled={!hasProject} onClick={() => void insert(i, "art")} data-testid="ai-image-insert">Dans la zone d'illustration</Button>
                          <Button size="sm" disabled={!hasProject} onClick={() => void insert(i, "center")}>Au centre</Button>
                          <Button size="sm" disabled={!hasProject} onClick={() => void asBackground(i)}>Comme fond</Button>
                        </>
                      )}
                    </div>
                  )}
                  <Button size="sm" disabled={saved.has(i)} onClick={() => void save(i)} data-testid="ai-image-save">{saved.has(i) ? "Dans ma bibliothèque" : "Enregistrer dans ma bibliothèque"}</Button>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-[var(--muted)]" data-testid="ai-images-used-prompt">Prompt envoyé{promptBy ? ` (rédigé par ${promptBy})` : ""} : {usedPrompt}</p>
          </>
        )}
      </div>
    </Dialog>
  );
}
