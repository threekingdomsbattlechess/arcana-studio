"use client";
/** Réglage manuel des zones (position, taille, alignement) et des icônes dans les textes. */
import { useState } from "react";
import { AlignCenter, AlignLeft, AlignRight, Move, RotateCcw } from "lucide-react";
import { Button, Slider, cx } from "../ui/primitives";
import { ADJUST_ZONES, NO_ADJUST, type AdjustKey, type WizardState, type ZoneAdjust } from "@/lib/wizard/build";

export const TEXT_ZONES = (Object.keys(ADJUST_ZONES) as AdjustKey[]).filter((k) => k !== "art");

const ALIGNS = [
  { v: "left", label: "Aligner à gauche", Icon: AlignLeft },
  { v: "center", label: "Centrer", Icon: AlignCenter },
  { v: "right", label: "Aligner à droite", Icon: AlignRight },
] as const;

function Row({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0">{label}</span>
      {children}
      <span className="w-14 shrink-0 text-right tabular-nums">{value}</span>
    </label>
  );
}

export function AdjustPanel({ state, update, zones = TEXT_ZONES, title = "Ajuster la position et la taille", zone: zoneProp, onZone }: { state: WizardState; update: (f: (s: WizardState) => void) => void; zones?: AdjustKey[]; title?: string; zone?: AdjustKey; onZone?: (z: AdjustKey) => void }) {
  const [zoneState, setZoneState] = useState<AdjustKey>(zones[0]!);
  const zone = zoneProp && zones.includes(zoneProp) ? zoneProp : zones.includes(zoneState) ? zoneState : zones[0]!;
  const setZone = (z: AdjustKey) => {
    setZoneState(z);
    onZone?.(z);
  };
  const a = state.adjust?.[zone] ?? NO_ADJUST;
  const set = (patch: Partial<ZoneAdjust>) => update((s) => { s.adjust = { ...s.adjust, [zone]: { ...(s.adjust?.[zone] ?? NO_ADJUST), ...patch } }; });
  const reset = () => update((s) => {
    const next = { ...s.adjust };
    delete next[zone];
    s.adjust = next;
  });
  const ii = state.inlineIcons ?? { scale: 1, offsetY: 0 };
  const usesIcons = !!state.icons?.enabled && Object.keys(state.icons.set).length > 0;
  const changed = (k: AdjustKey) => {
    const v = state.adjust?.[k];
    return !!v && (v.dx !== 0 || v.dy !== 0 || v.scale !== 1 || !!v.align);
  };
  return (
    <div className="space-y-2 rounded-lg border border-[var(--border)] p-2.5" data-testid="wizard-adjust">
      <span className="flex items-center gap-1.5 text-xs font-medium"><Move size={13} className="text-[var(--accent)]" /> {title}</span>
      <p className="text-[11px] text-[var(--text-muted)]">{zones.length > 1 ? "Cliquez une zone sur la carte et faites-la glisser, ou choisissez-la ici." : "Faites glisser l'image sur la carte ou utilisez les curseurs ; le cadre reste en place."} Flèches du clavier : déplacement fin.</p>
      <div className="flex items-center gap-2">
        <select hidden={zones.length < 2} className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs" value={zone} onChange={(e) => setZone(e.target.value as AdjustKey)} data-testid="wizard-adjust-zone" aria-label="Zone à ajuster">
          {zones.map((k) => <option key={k} value={k}>{ADJUST_ZONES[k]}{changed(k) ? " (modifiée)" : ""}</option>)}
        </select>
        {zones.length < 2 && <span className="flex-1" />}
        <Button size="sm" onClick={reset} disabled={!changed(zone)} data-testid="wizard-adjust-reset"><RotateCcw size={13} /> Rétablir</Button>
      </div>
      <Row label="Horizontal" value={`${a.dx > 0 ? "+" : ""}${a.dx.toFixed(1)} %`}><Slider label="Décalage horizontal" min={-30} max={30} step={0.1} value={a.dx} onChange={(v) => set({ dx: v })} testId="wizard-adjust-x" /></Row>
      <Row label="Vertical" value={`${a.dy > 0 ? "+" : ""}${a.dy.toFixed(1)} %`}><Slider label="Décalage vertical" min={-30} max={30} step={0.1} value={a.dy} onChange={(v) => set({ dy: v })} testId="wizard-adjust-y" /></Row>
      <Row label="Taille" value={`${Math.round(a.scale * 100)} %`}><Slider label="Taille de la zone" min={0.5} max={2} step={0.02} value={a.scale} onChange={(v) => set({ scale: v })} testId="wizard-adjust-scale" /></Row>
      {zone !== "mana" && zone !== "art" && (
        <div className="flex items-center gap-2 text-xs">
          <span className="w-24">Alignement</span>
          {ALIGNS.map(({ v, label, Icon }) => (
            <button key={v} type="button" aria-label={label} title={label} aria-pressed={a.align === v} className={cx("rounded border p-1", a.align === v ? "border-[var(--accent)] text-[var(--accent)]" : "border-[var(--border)]")} onClick={() => set({ align: a.align === v ? undefined : v })} data-testid={`wizard-adjust-align-${v}`}>
              <Icon size={14} />
            </button>
          ))}
        </div>
      )}
      {usesIcons && (
        <div className="space-y-1.5 border-t border-[var(--border)] pt-2" data-testid="wizard-inline-icons">
          <span className="text-xs font-medium">Icônes dans les textes</span>
          <Row label="Taille" value={`${Math.round(ii.scale * 100)} %`}><Slider label="Taille des icônes dans les textes" min={0.5} max={1.8} step={0.02} value={ii.scale} onChange={(v) => update((s) => { s.inlineIcons = { ...ii, scale: v }; })} testId="wizard-inline-icon-scale" /></Row>
          <Row label="Hauteur" value={`${ii.offsetY > 0 ? "+" : ""}${Math.round(ii.offsetY * 100)}`}><Slider label="Position verticale des icônes dans les textes" min={-0.5} max={0.5} step={0.01} value={ii.offsetY} onChange={(v) => update((s) => { s.inlineIcons = { ...ii, offsetY: v }; })} testId="wizard-inline-icon-y" /></Row>
        </div>
      )}
    </div>
  );
}
