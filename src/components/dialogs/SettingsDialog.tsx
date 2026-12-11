"use client";
import { getState, useFace } from "@/store/editor";
import { useSettings } from "@/store/settings";
import { Dialog } from "../ui/Dialog";
import { Button, NumberField, Row, SelectField, Toggle } from "../ui/primitives";

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const face = useFace();
  return (
    <Dialog title="Paramètres" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Fermer</Button>}>
      <div className="space-y-3">
        <Row label="Thème"><SelectField label="Thème" value={s.theme} options={[{ value: "dark", label: "Sombre" }, { value: "light", label: "Clair" }]} onChange={(theme) => s.set({ theme })} /></Row>
        <Row label="Unités"><SelectField label="Unités" testId="settings-unit" value={s.unit} options={[{ value: "mm", label: "Millimètres" }, { value: "px", label: "Pixels (300 DPI)" }]} onChange={(unit) => s.set({ unit })} /></Row>
        <Row label="Grille"><NumberField label="Pas de la grille" value={s.gridMm} min={0.5} max={50} suffix="mm" onChange={(gridMm) => s.set({ gridMm })} /></Row>
        <div className="grid grid-cols-2 gap-2">
          <Toggle label="Afficher la grille" checked={s.showGrid} onChange={() => s.toggle("showGrid")} />
          <Toggle label="Magnétisme à la grille" checked={s.snapToGrid} onChange={() => s.toggle("snapToGrid")} />
          <Toggle label="Afficher les règles" checked={s.showRulers} onChange={() => s.toggle("showRulers")} />
          <Toggle label="Afficher les repères" checked={s.showGuides} onChange={() => s.toggle("showGuides")} />
          <Toggle label="Magnétisme aux repères" checked={s.snapToGuides} onChange={() => s.toggle("snapToGuides")} />
          <Toggle label="Guides intelligents (objets)" checked={s.snapToObjects} onChange={() => s.toggle("snapToObjects")} />
          <Toggle label="Marges d'impression" checked={s.showMargins} onChange={() => s.toggle("showMargins")} />
          <Toggle label="Sauvegarde automatique" testId="settings-autosave" checked={s.autosave} onChange={() => s.toggle("autosave")} />
          <Toggle label="Panneau gauche" checked={s.showLeftPanel} onChange={() => s.toggle("showLeftPanel")} />
          <Toggle label="Panneau droit" checked={s.showRightPanel} onChange={() => s.toggle("showRightPanel")} />
        </div>
        <Row label="Code d'accès IA">
          <input aria-label="Code d'accès IA" data-testid="settings-ai-code" type="password" autoComplete="off" className="h-7 w-full rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs" value={s.aiAccessCode} onChange={(e) => s.set({ aiAccessCode: e.target.value })} placeholder="Seulement si le serveur l'exige (AI_ACCESS_CODE)" />
        </Row>
        <p className="text-[11px] text-[var(--muted)]">Les clés des fournisseurs d'IA restent sur le serveur ; ce code sert uniquement à autoriser ce navigateur.</p>
        <p className="text-[11px] text-[var(--muted)]">Maintenez Alt pendant un déplacement pour désactiver temporairement le magnétisme.</p>
        <Button size="sm" disabled={!face?.guides.length} onClick={() => face && getState().dispatch(face.guides.map((g) => ({ type: "remove_guide" as const, guideId: g.id })), "Effacer les repères")}>
          Effacer tous les repères ({face?.guides.length ?? 0})
        </Button>
      </div>
    </Dialog>
  );
}
