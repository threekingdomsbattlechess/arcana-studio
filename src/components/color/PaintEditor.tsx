"use client";
import { Plus, Trash2 } from "lucide-react";
import type { GradientStop, Paint } from "@/lib/document/types";
import { toCss } from "@/lib/color/color";
import { ColorPicker } from "./ColorPicker";
import { NumberField, Row, SelectField, IconButton } from "../ui/primitives";

interface Props {
  value: Paint;
  onChange: (p: Paint, final: boolean) => void;
  allowNone?: boolean;
  label: string;
  testId?: string;
}

function firstColor(p: Paint): string {
  if (p.kind === "solid") return p.color;
  if (p.kind === "linear" || p.kind === "radial") return p.stops[0]?.color ?? "#000000";
  return "#FFFFFF";
}

export function paintPreview(p: Paint): string {
  switch (p.kind) {
    case "none": return "transparent";
    case "solid": return toCss(p.color);
    case "linear": return `linear-gradient(${p.angle + 90}deg, ${p.stops.map((s) => `${toCss(s.color)} ${s.offset * 100}%`).join(", ")})`;
    case "radial": return `radial-gradient(circle, ${p.stops.map((s) => `${toCss(s.color)} ${s.offset * 100}%`).join(", ")})`;
  }
}

/** Éditeur de remplissage : aucun, uni, dégradé linéaire ou radial multi-couleurs. */
export function PaintEditor({ value, onChange, allowNone = true, label, testId }: Props) {
  const kinds = [
    ...(allowNone ? [{ value: "none" as const, label: "Aucun (transparent)" }] : []),
    { value: "solid" as const, label: "Couleur unie" },
    { value: "linear" as const, label: "Dégradé linéaire" },
    { value: "radial" as const, label: "Dégradé radial" },
  ];
  const switchKind = (k: Paint["kind"]) => {
    const c = firstColor(value);
    const stops: GradientStop[] = value.kind === "linear" || value.kind === "radial" ? value.stops : [{ offset: 0, color: c }, { offset: 1, color: "#000000" }];
    if (k === "none") onChange({ kind: "none" }, true);
    if (k === "solid") onChange({ kind: "solid", color: c }, true);
    if (k === "linear") onChange({ kind: "linear", angle: value.kind === "linear" ? value.angle : 90, stops }, true);
    if (k === "radial") onChange({ kind: "radial", stops }, true);
  };
  return (
    <div className="space-y-2">
      <Row label={label}>
        <SelectField label={`${label} : type`} testId={testId ? `${testId}-kind` : undefined} value={value.kind} options={kinds} onChange={switchKind} />
      </Row>
      {value.kind === "solid" && (
        <Row label="Couleur">
          <ColorPicker label={`${label} : couleur`} testId={testId ? `${testId}-color` : undefined} value={value.color} onChange={(color, final) => onChange({ kind: "solid", color }, final)} />
        </Row>
      )}
      {(value.kind === "linear" || value.kind === "radial") && (
        <div className="space-y-1.5">
          <div className="h-4 rounded border border-[var(--border)]" style={{ background: paintPreview({ ...value, kind: "linear", angle: 0 } as Paint) }} />
          {value.kind === "linear" && (
            <Row label="Angle">
              <NumberField label="Angle du dégradé" value={value.angle} suffix="°" decimals={0} onChange={(angle) => onChange({ ...value, angle }, true)} />
            </Row>
          )}
          {value.stops.map((s, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <div className="w-16">
                <NumberField label={`Position de l'arrêt ${i + 1}`} value={s.offset * 100} min={0} max={100} decimals={0} suffix="%" onChange={(v) => onChange({ ...value, stops: value.stops.map((x, j) => (j === i ? { ...x, offset: v / 100 } : x)) }, true)} />
              </div>
              <ColorPicker label={`Couleur de l'arrêt ${i + 1}`} value={s.color} onChange={(color, final) => onChange({ ...value, stops: value.stops.map((x, j) => (j === i ? { ...x, color } : x)) }, final)} />
              <IconButton label="Supprimer l'arrêt" disabled={value.stops.length <= 2} onClick={() => onChange({ ...value, stops: value.stops.filter((_, j) => j !== i) }, true)}>
                <Trash2 size={13} />
              </IconButton>
            </div>
          ))}
          <button type="button" disabled={value.stops.length >= 16} className="flex items-center gap-1 text-xs text-[var(--accent)] disabled:opacity-40" onClick={() => {
            const last = value.stops[value.stops.length - 1]!;
            const prev = value.stops[value.stops.length - 2] ?? last;
            onChange({ ...value, stops: [...value.stops, { offset: Math.min(1, (last.offset + prev.offset) / 2 + 0.0001), color: last.color }].sort((a, b) => a.offset - b.offset) }, true);
          }}>
            <Plus size={13} /> Ajouter une couleur
          </button>
        </div>
      )}
    </div>
  );
}
