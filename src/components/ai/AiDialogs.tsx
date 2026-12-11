"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useAi } from "@/store/ai";
import {
  analysisPreview,
  applyAnalysis,
  buildCheckedCard,
  applyTexts,
  errorText,
  openCreatedCard,
  openFrameCandidate,
  openImageFrameCandidate,
  refreshAiStatus,
  requestAnalysis,
  requestCreatePlan,
  requestFrames,
  requestImageFrames,
  requestTexts,
  type FrameCandidate,
  type ImageFrameCandidate,
} from "@/store/ai-actions";
import { useEditor } from "@/store/editor";
import type { AnalysisResult, CreatePlan, TextPlan } from "@/lib/ai/protocol";
import { getCardType } from "@/lib/templates/cardTypes";
import { getStyle } from "@/lib/templates/styles";
import { faceThumbnail } from "../canvas/offscreen";
import { Dialog } from "../ui/Dialog";
import { Button, Row, SelectField, Toggle } from "../ui/primitives";
import { AiImagesDialog } from "./AiImagesDialog";
import { AiRetouchDialog } from "./AiRetouchDialog";
import { AiUsageDialog } from "./AiUsageDialog";
import { Busy, ErrorBox, Unavailable, textareaCls } from "./parts";

/* ------------------------------------------------------------------ */

function CreateDialog({ onClose }: { onClose: () => void }) {
  const status = useAi((s) => s.status);
  const [prompt, setPrompt] = useState("");
  const [withIllustration, setWithIllustration] = useState(true);
  const [withBackground, setWithBackground] = useState(false);
  const [checks, setChecks] = useState<{ fixes: string[]; warnings: string[] } | null>(null);
  const [plan, setPlan] = useState<CreatePlan | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const imageOk = status?.imageGeneration.available ?? false;

  const run = async () => {
    setError(null);
    setPlan(null);
    setPreview(null);
    setBusy("Conception de la carte…");
    try {
      const p = await requestCreatePlan(prompt);
      setPlan(p);
      const { card, fixes, warnings } = await buildCheckedCard(p, 63, 88);
      setChecks({ fixes, warnings });
      setPreview(await faceThumbnail(card, card.faces[0]!, {}, 240).catch(() => null));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const open = async () => {
    if (!plan) return;
    const bg = withBackground && imageOk && !!plan.backgroundPrompt.trim();
    setBusy(withIllustration && imageOk ? `Création de la carte et génération de l'illustration${bg ? " et du fond" : ""}…` : bg ? "Création de la carte et génération du fond…" : "Création de la carte…");
    const r = await openCreatedCard(plan, { illustration: withIllustration && imageOk, background: bg });
    setBusy(null);
    const failed = [r.illustration, r.background].filter((v) => v !== "done" && v !== "skipped");
    if (failed.length) {
      useEditor.getState().toast(`Carte créée, mais une génération d'image a échoué : ${failed.join(" ; ")}`, "error");
    } else {
      const parts = [r.illustration === "done" && "son illustration", r.background === "done" && "son fond (enregistré dans votre bibliothèque)"].filter(Boolean);
      useEditor.getState().toast(parts.length ? `Carte créée avec ${parts.join(" et ")}` : "Carte créée (sans image générée)", "success");
    }
    onClose();
  };
  return (
    <Dialog title="Créer une carte avec l'IA" onClose={onClose} width={640} footer={<><Button onClick={onClose}>Fermer</Button>{plan ? <Button variant="primary" disabled={!!busy} onClick={() => void open()} data-testid="ai-create-open">Ouvrir cette carte</Button> : <Button variant="primary" disabled={!!busy || !prompt.trim() || !status?.chat.available} onClick={() => void run()} data-testid="ai-create-run">Concevoir</Button>}</>}>
      <div className="space-y-3">
        {!status?.chat.available && <Unavailable reason={status?.chat.reason} />}
        <textarea aria-label="Description de la carte" data-testid="ai-create-prompt" rows={3} className={textareaCls} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ex. : Crée une carte de dragon asiatique, avec un cadre pastel bleu et violet, une illustration manga et des ornements de fleurs de cerisier." />
        <Toggle label={imageOk ? "Générer aussi l'illustration (système B)" : "Générer l'illustration — indisponible : aucun générateur d'images configuré"} checked={withIllustration && imageOk} onChange={setWithIllustration} testId="ai-create-illustration" />
        {imageOk && <Toggle label="Générer aussi le fond de carte (OpenAI), enregistré dans ma bibliothèque" checked={withBackground} onChange={setWithBackground} testId="ai-create-background" />}
        <Busy on={!!busy} label={busy ?? ""} />
        <ErrorBox error={error} />
        {plan && (
          <div className="flex gap-3" data-testid="ai-create-plan">
            {preview && <img src={preview} alt="Aperçu de la carte" className="w-40 rounded border border-[var(--border)]" />}
            <div className="min-w-0 space-y-1 text-xs">
              <p className="font-semibold">{plan.title}</p>
              <p className="text-[var(--muted)]">{getCardType(plan.typeId).name} · style {getStyle(plan.styleId).name}{plan.manaCost ? ` · coût ${plan.manaCost}` : ""}</p>
              <p>{plan.typeLine}</p>
              <p className="whitespace-pre-wrap">{plan.rules}</p>
              {plan.flavor && <p className="italic">{plan.flavor}</p>}
              {plan.stats && <p>{plan.stats}</p>}
              <p className="text-[var(--muted)]">{plan.reply}</p>
              {plan.illustrationPrompt && <p className="text-[11px] text-[var(--muted)]">Illustration prévue : {plan.illustrationPrompt}</p>}
              {withBackground && plan.backgroundPrompt && <p className="text-[11px] text-[var(--muted)]">Fond prévu : {plan.backgroundPrompt}</p>}
              {checks && (checks.fixes.length > 0 || checks.warnings.length > 0) && (
                <div className="rounded border border-[var(--border)] p-1.5 text-[11px]" data-testid="ai-create-checks">
                  <p className="font-medium">Mise en page vérifiée :</p>
                  <ul className="list-disc pl-4">
                    {checks.fixes.map((f) => <li key={f}>{f}</li>)}
                    {checks.warnings.map((w) => <li key={w} className="text-amber-300">{w}</li>)}
                  </ul>
                </div>
              )}
              <p className="text-[11px] text-[var(--muted)]">La carte est construite en calques éditables : textes, formes et illustration restent indépendants.</p>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

function FramesDialog({ onClose }: { onClose: () => void }) {
  const status = useAi((s) => s.status);
  const imageOk = status?.imageGeneration.available ?? false;
  const chatOk = status?.chat.available ?? false;
  const [mode, setModeState] = useState<"image" | "vector">(imageOk ? "image" : "vector");
  const [modeTouched, setModeTouched] = useState(false);
  const setMode = (m: "image" | "vector") => {
    setModeTouched(true);
    setModeState(m);
  };
  // L'état de l'IA peut arriver après l'ouverture : cadre image par défaut dès qu'OpenAI est disponible.
  useEffect(() => {
    if (!modeTouched) setModeState(imageOk ? "image" : "vector");
  }, [imageOk, modeTouched]);
  const [prompt, setPrompt] = useState("");
  const [count, setCount] = useState<"1" | "2" | "3">(imageOk ? "2" : "3");
  const [cut, setCut] = useState(true);
  const [candidates, setCandidates] = useState<FrameCandidate[]>([]);
  const [imageCandidates, setImageCandidates] = useState<ImageFrameCandidate[]>([]);
  const [credits, setCredits] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setError(null);
    setCandidates([]);
    setImageCandidates([]);
    setCredits("");
    setBusy(true);
    try {
      if (mode === "image") {
        const r = await requestImageFrames(prompt, Number(count), 63, 88, cut);
        setImageCandidates(r.candidates);
        setCredits(`${r.reply} — Brief : ${r.briefModel} · Dessin : ${r.imageModel}`);
      } else {
        setCandidates(await requestFrames(prompt, Number(count), 63, 88));
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const canRun = chatOk && (mode === "vector" || imageOk);
  return (
    <Dialog title="Générer un cadre avec l'IA" onClose={onClose} width={760} footer={<><Button onClick={onClose}>Fermer</Button><Button variant="primary" disabled={busy || !prompt.trim() || !canRun} onClick={() => void run()} data-testid="ai-frames-run">Générer</Button></>}>
      <div className="space-y-3">
        {!chatOk && <Unavailable reason={status?.chat.reason} />}
        {chatOk && mode === "image" && !imageOk && <Unavailable reason={status?.imageGeneration.reason} />}
        <textarea aria-label="Description du cadre" data-testid="ai-frames-prompt" rows={3} className={textareaCls} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ex. : Crée un cadre manga pastel, sans personnage, avec un contour noir et des ornements japonais. Laisse la zone centrale transparente." />
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          <Row label="Type de cadre">
            <SelectField
              label="Type de cadre"
              testId="ai-frames-mode"
              value={mode}
              options={[
                { value: "image", label: "Image détaillée (Claude + OpenAI)" },
                { value: "vector", label: "Vectoriel éditable (Claude)" },
              ]}
              onChange={setMode}
            />
          </Row>
          <Row label="Propositions"><SelectField label="Nombre de propositions" testId="ai-frames-count" value={count} options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "3", label: "3" }]} onChange={setCount} /></Row>
        </div>
        {mode === "image" ? (
          <>
            <Toggle label="Découper la fenêtre d'illustration en transparence" checked={cut} onChange={setCut} testId="ai-frames-cut" />
            <p className="text-[11px] text-[var(--muted)]">Claude conçoit la mise en page et rédige un brief par proposition ; OpenAI dessine chaque cadre (matières, ornements, lumière). Rendu bien plus riche, mais c'est une image : on la recadre ou la retouche, on ne modifie pas ses formes une à une. Coût : environ 0,03 à 0,05 $ par proposition.</p>
          </>
        ) : (
          <p className="text-[11px] text-[var(--muted)]">Claude construit le cadre en calques vectoriels (formes, tracés, groupes) : chaque partie reste modifiable dans l'éditeur de cadres et s'imprime nette à toute taille. Rendu plus géométrique qu'un cadre image.</p>
        )}
        <Busy on={busy} label={mode === "image" ? "Claude rédige les briefs, OpenAI dessine les cadres…" : "Conception des cadres…"} />
        <ErrorBox error={error} />
        {credits && <p className="text-[11px] text-[var(--muted)]" data-testid="ai-frames-credits">{credits}</p>}
        {imageCandidates.length > 0 && (
          <ul className="grid grid-cols-3 gap-3" data-testid="ai-frames-results">
            {imageCandidates.map((c, i) => (
              <li key={i} className="space-y-1.5 rounded-md border border-[var(--border)] p-2 text-xs" data-testid="ai-frame-candidate">
                {c.dataUrl ? <img src={c.dataUrl} alt={c.name} className="checker w-full rounded" /> : <div className="flex aspect-[2/3] items-center justify-center rounded bg-[var(--panel-2)] p-2 text-center text-[11px] text-red-300">Dessin échoué</div>}
                <p className="font-semibold">{c.name}</p>
                <p className="text-[var(--muted)]">{c.error ?? c.description}</p>
                <Button size="sm" variant="primary" disabled={!c.image} onClick={() => void openImageFrameCandidate(c, 63, 88).then(onClose)} data-testid="ai-frame-use">Ouvrir dans l'éditeur de cadres</Button>
              </li>
            ))}
          </ul>
        )}
        {candidates.length > 0 && (
          <ul className="grid grid-cols-3 gap-3" data-testid="ai-frames-results">
            {candidates.map((c, i) => (
              <li key={i} className="space-y-1.5 rounded-md border border-[var(--border)] p-2 text-xs" data-testid="ai-frame-candidate">
                {c.thumbnail ? <img src={c.thumbnail} alt={c.name} className="checker w-full rounded" /> : <div className="flex aspect-[63/88] items-center justify-center rounded bg-[var(--panel-2)] text-[11px] text-red-300">Proposition invalide</div>}
                <p className="font-semibold">{c.name}</p>
                <p className="text-[var(--muted)]">{c.error ? `Refusée par le validateur : ${c.error}` : `${c.description} (${c.layers?.length ?? 0} calques)`}</p>
                <Button size="sm" variant="primary" disabled={!c.layers} onClick={() => void openFrameCandidate(c, 63, 88).then(onClose)} data-testid="ai-frame-use">Ouvrir dans l'éditeur de cadres</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

function AnalyzeDialog({ onClose }: { onClose: () => void }) {
  const status = useAi((s) => s.status);
  const hasProject = useEditor((s) => !!s.history);
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setSrc(null);
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const run = async () => {
    if (!file) return;
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const a = await requestAnalysis(file, note);
      setResult(a);
      setPreview(await analysisPreview(a));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const use = async (mode: "new-card" | "new-frame" | "current") => {
    if (!result) return;
    await applyAnalysis(result, mode);
    onClose();
  };
  return (
    <Dialog title="Analyser une carte de référence" onClose={onClose} width={720} footer={<><Button onClick={onClose}>Fermer</Button><Button variant="primary" disabled={busy || !file || !status?.vision.available} onClick={() => void run()} data-testid="ai-analyze-run">Analyser</Button></>}>
      <div className="space-y-3">
        {!status?.vision.available && <Unavailable reason={status?.vision.reason} />}
        <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Image de référence" data-testid="ai-analyze-file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-xs" />
        <textarea aria-label="Précisions" rows={2} className={textareaCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Précisions facultatives (ex. : garde surtout la disposition du bas)" />
        <p className="text-[11px] text-[var(--muted)]">L'IA relève la structure (positions, proportions, couleurs, zones de texte) et la recrée en calques originaux. Les textes, logos et illustrations de la référence ne sont pas copiés.</p>
        <Busy on={busy} label="Analyse de la structure…" />
        <ErrorBox error={error} />
        <div className="flex gap-3">
          {src && <img src={src} alt="Référence" className="max-h-64 w-40 rounded border border-[var(--border)] object-contain" />}
          {preview && <img src={preview} alt="Recomposition" className="w-40 rounded border border-[var(--border)]" data-testid="ai-analyze-preview" />}
          {result && (
            <div className="min-w-0 flex-1 space-y-2 text-xs" data-testid="ai-analyze-result">
              <p>{result.summary}</p>
              <p className="text-[var(--muted)]">{result.elements.length} éléments recréés en calques.</p>
              <div className="flex gap-1">{result.palette.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).map((c) => <span key={c} title={c} className="h-5 w-5 rounded border border-[var(--border)]" style={{ background: c }} />)}</div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="primary" onClick={() => void use("new-card")} data-testid="ai-analyze-new-card">Nouvelle carte</Button>
                <Button size="sm" onClick={() => void use("new-frame")} data-testid="ai-analyze-new-frame">Nouveau cadre</Button>
                <Button size="sm" disabled={!hasProject} onClick={() => void use("current")}>Ajouter à la carte actuelle</Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

const TEXT_FIELDS: { key: keyof TextPlan; label: string; multiline?: boolean }[] = [
  { key: "name", label: "Nom" },
  { key: "typeLine", label: "Ligne de type" },
  { key: "rules", label: "Capacités", multiline: true },
  { key: "flavor", label: "Texte d'ambiance", multiline: true },
  { key: "stats", label: "Force / endurance" },
  { key: "loyalty", label: "Loyauté" },
];

function TextDialog({ onClose }: { onClose: () => void }) {
  const status = useAi((s) => s.status);
  const hasProject = useEditor((s) => !!s.history);
  const [brief, setBrief] = useState("");
  const [plan, setPlan] = useState<TextPlan | null>(null);
  const [checked, setChecked] = useState<Set<keyof TextPlan>>(new Set(["name", "typeLine", "rules", "flavor", "stats"]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const run = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      setPlan(await requestTexts(brief));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const apply = () => {
    if (!plan) return;
    const r = applyTexts(plan, [...checked]);
    setInfo(`${r.applied} champ(s) appliqué(s).${r.missing.length ? ` Aucun calque texte pour : ${r.missing.join(", ")} (donnez ce rôle à un calque texte pour l'utiliser).` : ""}`);
  };
  return (
    <Dialog title="Générer le contenu textuel" onClose={onClose} width={640} footer={<><Button onClick={onClose}>Fermer</Button><Button disabled={busy || !brief.trim() || !status?.chat.available} onClick={() => void run()} data-testid="ai-text-run">{plan ? "Nouvelle proposition" : "Proposer"}</Button>{plan && <Button variant="primary" disabled={!hasProject || checked.size === 0} onClick={apply} data-testid="ai-text-apply">Appliquer à la carte</Button>}</>}>
      <div className="space-y-3">
        {!status?.chat.available && <Unavailable reason={status?.chat.reason} />}
        <textarea aria-label="Thème de la carte" data-testid="ai-text-brief" rows={2} className={textareaCls} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Ex. : un esprit des brumes protecteur, coût 3, plutôt défensif" />
        <Busy on={busy} label="Rédaction…" />
        <ErrorBox error={error} />
        {plan && (
          <div className="space-y-2" data-testid="ai-text-result">
            {TEXT_FIELDS.map((f) => (
              <label key={f.key} className="flex items-start gap-2 text-xs">
                <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={checked.has(f.key)} onChange={(e) => setChecked((s) => { const n = new Set(s); if (e.target.checked) n.add(f.key); else n.delete(f.key); return n; })} />
                <span className="w-28 shrink-0 pt-1 text-[var(--muted)]">{f.label}</span>
                {f.multiline ? (
                  <textarea rows={3} className={textareaCls} value={plan[f.key] as string} onChange={(e) => setPlan({ ...plan, [f.key]: e.target.value })} data-testid={`ai-text-${f.key}`} />
                ) : (
                  <input className={textareaCls} value={plan[f.key] as string} onChange={(e) => setPlan({ ...plan, [f.key]: e.target.value })} data-testid={`ai-text-${f.key}`} />
                )}
              </label>
            ))}
            {plan.balanceNotes && <p className="rounded bg-[var(--panel-2)] p-2 text-xs"><span className="font-semibold">Équilibrage : </span>{plan.balanceNotes}</p>}
            {plan.collectionThemes.length > 0 && <p className="text-xs"><span className="font-semibold">Thèmes de collection : </span>{plan.collectionThemes.join(" · ")}</p>}
            <p className="text-[11px] text-[var(--muted)]">Vous gardez la décision finale : modifiez les champs et cochez ceux à appliquer.</p>
          </div>
        )}
        {info && <p className="text-xs text-emerald-400" data-testid="ai-text-info">{info}</p>}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

function CompareDialog({ onClose }: { onClose: () => void }) {
  const c = useAi((s) => s.comparison);
  const [pos, setPos] = useState(50);
  if (!c) return null;
  return (
    <Dialog title={`Avant / après — ${c.label}`} onClose={onClose} width={900} footer={<Button variant="primary" onClick={onClose}>Fermer</Button>}>
      <div className="grid grid-cols-[1fr_1fr_1fr] gap-3 text-xs" data-testid="ai-compare-dialog">
        <figure><figcaption className="mb-1 text-[var(--muted)]">Avant</figcaption><img src={c.before} alt="Avant" className="checker w-full rounded border border-[var(--border)]" data-testid="ai-compare-before" /></figure>
        <figure><figcaption className="mb-1 text-[var(--muted)]">Après</figcaption><img src={c.after} alt="Après" className="checker w-full rounded border border-[var(--border)]" data-testid="ai-compare-after" /></figure>
        <figure>
          <figcaption className="mb-1 text-[var(--muted)]">Superposition</figcaption>
          <div className="checker relative overflow-hidden rounded border border-[var(--border)]">
            <img src={c.after} alt="" className="block w-full" />
            <img src={c.before} alt="" className="absolute inset-0 block w-full" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-[var(--accent)]" style={{ left: `${pos}%` }} />
          </div>
          <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="Curseur avant / après" className="mt-2 w-full accent-[var(--accent)]" />
        </figure>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

export function AiDialogs() {
  const dialog = useAi((s) => s.dialog);
  const close = () => useAi.getState().openAiDialog(null);
  useEffect(() => {
    if (dialog && !useAi.getState().status) void refreshAiStatus();
  }, [dialog]);
  let content: ReactNode = null;
  switch (dialog) {
    case "create": content = <CreateDialog onClose={close} />; break;
    case "frames": content = <FramesDialog onClose={close} />; break;
    case "analyze": content = <AnalyzeDialog onClose={close} />; break;
    case "text": content = <TextDialog onClose={close} />; break;
    case "images": content = <AiImagesDialog onClose={close} />; break;
    case "retouch": content = <AiRetouchDialog onClose={close} />; break;
    case "compare": content = <CompareDialog onClose={close} />; break;
    case "usage": content = <AiUsageDialog onClose={close} />; break;
  }
  return content;
}
