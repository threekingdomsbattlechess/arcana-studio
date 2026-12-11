"use client";
import { useEffect, useRef, useState } from "react";
import { Brush, Eraser, RotateCcw, Square } from "lucide-react";
import { useAi } from "@/store/ai";
import { applyRetouch, errorText, requestRetouch, restoreImageVersion, retouchSource } from "@/store/ai-actions";
import { useEditor, useLayers } from "@/store/editor";
import { findLayer } from "@/lib/document/tree";
import type { GeneratedImage } from "@/lib/ai/protocol";
import { Dialog } from "../ui/Dialog";
import { Button, IconButton, Row, SelectField, Slider } from "../ui/primitives";
import { Busy, ErrorBox, Unavailable, textareaCls } from "./parts";

type Mode = "edit" | "remove_background" | "sharpen" | "style";
type Tool = "brush" | "rect" | "eraser";

const MODES: { value: Mode; label: string }[] = [
  { value: "edit", label: "Retoucher la zone sélectionnée" },
  { value: "remove_background", label: "Supprimer le fond" },
  { value: "sharpen", label: "Améliorer la netteté" },
  { value: "style", label: "Changer le style" },
];

const QUICK = ["Supprimer l'objet sélectionné", "Remplacer par des fleurs de cerisier", "Changer la couleur en bleu nuit", "Remplacer l'arrière-plan par un ciel étoilé", "Transformer en croquis noir et blanc"];

export function AiRetouchDialog({ onClose }: { onClose: () => void }) {
  const status = useAi((s) => s.status);
  const args = useAi((s) => s.dialogArgs);
  const selectedIds = useEditor((s) => s.selectedIds);
  const layers = useLayers();
  const layerId = args?.layerId ?? (selectedIds.length === 1 ? selectedIds[0] : undefined);
  const layer = layerId ? findLayer(layers, layerId)?.layer : undefined;
  const [src, setSrc] = useState<{ url: string; width: number; height: number } | null>(null);
  const [mode, setMode] = useState<Mode>((args?.mode as Mode) ?? "edit");
  const [instruction, setInstruction] = useState(args?.prompt && args.mode !== "remove_background" ? args.prompt : "");
  const [tool, setTool] = useState<Tool>("brush");
  const [brush, setBrush] = useState(40);
  const [hasMask, setHasMask] = useState(false);
  const [result, setResult] = useState<GeneratedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; snapshot: ImageData | null } | null>(null);

  const assetId = layer?.type === "image" ? layer.assetId : null;
  useEffect(() => {
    if (!layerId || !assetId) return;
    let alive = true;
    retouchSource(layerId)
      .then((s) => alive && setSrc({ url: s.canvas.toDataURL("image/png"), width: s.width, height: s.height }))
      .catch((e) => alive && setError(errorText(e)));
    return () => {
      alive = false;
    };
  }, [layerId, assetId]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = overlay.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  const scaleBrush = () => (src ? (brush * src.width) / 420 : brush);
  const dot = (x: number, y: number) => {
    const ctx = overlay.current!.getContext("2d")!;
    ctx.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
    ctx.fillStyle = "rgba(255, 40, 90, 0.55)";
    ctx.beginPath();
    ctx.arc(x, y, scaleBrush() / 2, 0, Math.PI * 2);
    ctx.fill();
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== "edit" && mode !== "style") return;
    const p = pos(e);
    const ctx = overlay.current!.getContext("2d")!;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { ...p, snapshot: tool === "rect" ? ctx.getImageData(0, 0, overlay.current!.width, overlay.current!.height) : null };
    if (tool !== "rect") dot(p.x, p.y);
    setHasMask(true);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const p = pos(e);
    const ctx = overlay.current!.getContext("2d")!;
    if (tool === "rect") {
      ctx.putImageData(drag.current.snapshot!, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "rgba(255, 40, 90, 0.55)";
      ctx.fillRect(Math.min(drag.current.x, p.x), Math.min(drag.current.y, p.y), Math.abs(p.x - drag.current.x), Math.abs(p.y - drag.current.y));
    } else {
      // Interpolation pour un trait continu
      const steps = Math.ceil(Math.hypot(p.x - drag.current.x, p.y - drag.current.y) / Math.max(2, scaleBrush() / 4));
      for (let i = 1; i <= steps; i++) dot(drag.current.x + ((p.x - drag.current.x) * i) / steps, drag.current.y + ((p.y - drag.current.y) * i) / steps);
      drag.current = { ...p, snapshot: null };
    }
  };
  const up = () => {
    drag.current = null;
  };
  const clearMask = () => {
    const c = overlay.current;
    c?.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setHasMask(false);
  };

  /** Masque au format attendu : opaque partout, transparent sur la zone peinte. */
  const buildMask = (): HTMLCanvasElement | null => {
    if (!hasMask || !overlay.current || !src || (mode !== "edit" && mode !== "style")) return null;
    const m = document.createElement("canvas");
    m.width = src.width;
    m.height = src.height;
    const ctx = m.getContext("2d")!;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, m.width, m.height);
    ctx.globalCompositeOperation = "destination-out";
    ctx.drawImage(overlay.current, 0, 0);
    // Durcit les bords semi-transparents : la zone peinte devient totalement transparente.
    const d = ctx.getImageData(0, 0, m.width, m.height);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i]! < 255 ? 0 : 255;
    ctx.globalCompositeOperation = "source-over";
    ctx.putImageData(d, 0, 0);
    return m;
  };

  const run = async () => {
    if (!layerId) return;
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const res = await requestRetouch({ layerId, mode, instruction, mask: buildMask() });
      setResult(res.images[0] ?? null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    if (!result || !layerId) return;
    const label = mode === "remove_background" ? "suppression du fond" : mode === "sharpen" ? "netteté" : instruction.slice(0, 60) || "retouche";
    if (await applyRetouch(layerId, result, label)) {
      useEditor.getState().toast("Retouche appliquée : l'image précédente est conservée dans les versions", "success");
      setResult(null);
      clearMask();
    }
  };

  const needsText = mode === "edit" || mode === "style";
  return (
    <Dialog title="Retouche d'image par l'IA" onClose={onClose} width={900} footer={<><Button onClick={onClose}>Fermer</Button>{result ? <><Button onClick={() => setResult(null)} data-testid="ai-retouch-discard">Refuser</Button><Button variant="primary" onClick={() => void apply()} data-testid="ai-retouch-apply">Appliquer au calque</Button></> : <Button variant="primary" disabled={busy || !src || !status?.imageEdit.available || (needsText && !instruction.trim())} onClick={() => void run()} data-testid="ai-retouch-run">Lancer la retouche</Button>}</>}>
      <div className="space-y-3">
        {!status?.imageEdit.available && <Unavailable reason={status?.imageEdit.reason} />}
        {layer?.type !== "image" ? (
          <p className="text-xs text-[var(--muted)]">Sélectionnez un calque image sur la carte, puis rouvrez la retouche.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              <Row label="Action"><SelectField label="Action de retouche" testId="ai-retouch-mode" value={mode} options={MODES} onChange={setMode} /></Row>
              {needsText && (
                <Row label="Zone">
                  <div className="flex items-center gap-1">
                    <IconButton label="Pinceau de sélection" active={tool === "brush"} onClick={() => setTool("brush")}><Brush size={14} /></IconButton>
                    <IconButton label="Rectangle de sélection" active={tool === "rect"} onClick={() => setTool("rect")} data-testid="ai-retouch-rect"><Square size={14} /></IconButton>
                    <IconButton label="Gomme" active={tool === "eraser"} onClick={() => setTool("eraser")}><Eraser size={14} /></IconButton>
                    <IconButton label="Effacer la sélection" onClick={clearMask}><RotateCcw size={14} /></IconButton>
                    <Slider label="Taille du pinceau" min={5} max={120} step={1} value={brush} onChange={setBrush} />
                  </div>
                </Row>
              )}
            </div>
            {needsText && (
              <>
                <textarea aria-label="Consigne de retouche" data-testid="ai-retouch-instruction" rows={2} className={textareaCls} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={mode === "style" ? "Ex. : croquis noir et blanc, aquarelle…" : "Ex. : remplace l'objet sélectionné par une lanterne"} />
                <div className="flex flex-wrap gap-1">{QUICK.map((q) => <Button key={q} size="sm" variant="ghost" onClick={() => setInstruction(q)}>{q}</Button>)}</div>
                <p className="text-[11px] text-[var(--muted)]">{hasMask ? "Seule la zone peinte en rose sera modifiée ; le reste de l'image est préservé autant que possible." : "Peignez la zone à modifier ; sans sélection, toute l'image peut changer."}</p>
              </>
            )}
            <Busy on={busy} label="Retouche en cours (cela peut prendre une minute)…" />
            <ErrorBox error={error} />
            <div className="grid grid-cols-2 gap-4">
              <figure>
                <figcaption className="mb-1 text-xs text-[var(--muted)]">{result ? "Avant" : "Image actuelle"}</figcaption>
                {src && (
                  <div className="checker relative w-[420px] max-w-full select-none">
                    <img src={src.url} alt="Image à retoucher" className="block w-full" draggable={false} />
                    <canvas ref={overlay} width={src.width} height={src.height} className="absolute inset-0 h-full w-full touch-none" style={{ cursor: needsText ? "crosshair" : "default" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="ai-retouch-canvas" />
                  </div>
                )}
              </figure>
              {result && (
                <figure>
                  <figcaption className="mb-1 text-xs text-[var(--muted)]">Après (proposition)</figcaption>
                  <img src={`data:${result.mime};base64,${result.data}`} alt="Résultat de la retouche" className="checker block w-[420px] max-w-full" data-testid="ai-retouch-result" />
                </figure>
              )}
            </div>
            {layer.versions.length > 0 && (
              <section className="space-y-1" data-testid="ai-retouch-versions">
                <h3 className="text-xs font-semibold">Versions conservées ({layer.versions.length})</h3>
                <ul className="flex flex-wrap gap-2">
                  {layer.versions.map((v, i) => (
                    <li key={`${v.assetId}-${i}`} className="text-[11px]">
                      <Button size="sm" onClick={() => restoreImageVersion(layer.id, i)} data-testid="ai-version-restore">Restaurer : {v.label}</Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
