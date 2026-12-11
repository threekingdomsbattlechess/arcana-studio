"use client";
import { useState } from "react";
import { createCard, createProject, createStarterLayers, solid } from "@/lib/document/factory";
import type { Paint } from "@/lib/document/types";
import { startNewProject } from "@/store/persistence";
import { Dialog } from "../ui/Dialog";
import { Button, NumberField, Row, SelectField, TextField } from "../ui/primitives";

const FORMATS = [
  { value: "standard", label: "Standard — 63 × 88 mm", w: 63, h: 88 },
  { value: "mini", label: "Mini — 44 × 63 mm", w: 44, h: 63 },
  { value: "tarot", label: "Tarot — 70 × 120 mm", w: 70, h: 120 },
  { value: "square", label: "Carré — 70 × 70 mm", w: 70, h: 70 },
  { value: "custom", label: "Dimensions personnalisées", w: 63, h: 88 },
] as const;

export function NewProjectDialog({ onClose, initialStart = "blank", initialKind = "card" }: { onClose: () => void; initialStart?: "blank" | "starter"; initialKind?: "card" | "frame" }) {
  const [kind, setKind] = useState<"card" | "frame">(initialKind);
  const [title, setTitle] = useState(initialKind === "frame" ? "Nouveau cadre" : "Nouvelle carte");
  const [format, setFormat] = useState<(typeof FORMATS)[number]["value"]>("standard");
  const [w, setW] = useState(63);
  const [h, setH] = useState(88);
  const [radius, setRadius] = useState(3);
  const [bg, setBg] = useState<"white" | "black" | "transparent">(initialKind === "frame" ? "transparent" : "white");
  const [start, setStart] = useState<"blank" | "starter">(initialStart);

  const create = async () => {
    const background: Paint = bg === "transparent" ? { kind: "none" } : solid(bg === "white" ? "#FFFFFF" : "#111111");
    const card = createCard({ widthMm: w, heightMm: h, cornerRadiusMm: radius, background });
    if (start === "starter") card.faces[0]!.layers = createStarterLayers(w, h);
    await startNewProject(createProject(title.trim() || (kind === "frame" ? "Nouveau cadre" : "Nouvelle carte"), card, kind));
    onClose();
  };

  return (
    <Dialog title={kind === "frame" ? "Nouveau cadre" : "Nouveau projet"} onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={() => void create()} data-testid="create-project">Créer</Button></>}>
      <div className="space-y-3">
        <Row label="Type">
          <SelectField label="Type de projet" testId="new-kind" value={kind} options={[{ value: "card", label: "Carte" }, { value: "frame", label: "Cadre (éditeur de cadres)" }]} onChange={(k) => { setKind(k); if (k === "frame") setBg("transparent"); }} />
        </Row>
        {kind === "frame" && <p className="text-[11px] text-[var(--muted)]">Un cadre est indépendant des cartes : vous l&apos;enregistrez dans votre bibliothèque, puis l&apos;appliquez à n&apos;importe quelle carte. Aucune zone n&apos;est obligatoire ; utilisez « Ouverture transparente » pour percer de vraies zones transparentes.</p>}
        <Row label="Nom"><TextField label="Nom du projet" testId="new-title" value={title} onCommit={setTitle} /></Row>
        <Row label="Format">
          <SelectField label="Format de carte" value={format} options={FORMATS.map((f) => ({ value: f.value, label: f.label }))} onChange={(v) => {
            setFormat(v);
            const f = FORMATS.find((x) => x.value === v)!;
            if (v !== "custom") { setW(f.w); setH(f.h); }
          }} />
        </Row>
        <Row label="Dimensions">
          <NumberField label="Largeur (mm)" value={w} min={5} max={1000} suffix="mm" onChange={(v) => { setW(v); setFormat("custom"); }} />
          <NumberField label="Hauteur (mm)" value={h} min={5} max={1000} suffix="mm" onChange={(v) => { setH(v); setFormat("custom"); }} />
        </Row>
        <Row label="Coins"><NumberField label="Arrondi des coins (mm)" value={radius} min={0} max={100} suffix="mm" onChange={setRadius} /></Row>
        <Row label="Fond">
          <SelectField label="Fond de carte" value={bg} options={[{ value: "white", label: "Blanc" }, { value: "black", label: "Noir" }, { value: "transparent", label: "Transparent" }]} onChange={setBg} />
        </Row>
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-xs text-[var(--muted)]">Départ</legend>
          <label className="flex items-start gap-2 text-xs"><input type="radio" name="start" checked={start === "blank"} onChange={() => setStart("blank")} className="mt-0.5 accent-[var(--accent)]" /> <span><b>Carte vierge</b> — aucun calque.</span></label>
          <label className="flex items-start gap-2 text-xs"><input type="radio" name="start" checked={start === "starter"} onChange={() => setStart("starter")} className="mt-0.5 accent-[var(--accent)]" data-testid="start-starter" /> <span><b>Cadre de base</b> — contour, cadre, zones de titre, d&apos;illustration, de type et de capacités, et trois textes. Tout est éditable.</span></label>
        </fieldset>
      </div>
    </Dialog>
  );
}
