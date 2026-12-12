"use client";
import { useRef } from "react";
import { useAi } from "@/store/ai";
import { restoreImageVersion } from "@/store/ai-actions";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronUp, FlipHorizontal2, FlipVertical2, Lock, Unlock, Eye, EyeOff,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, AlignJustify,
} from "lucide-react";
import type { BlendMode, Layer, LayerRole, Paint, Stroke, TextLayer } from "@/lib/document/types";
import { BLEND_MODES, LAYER_ROLES } from "@/lib/document/types";
import { docToMm, mmToDoc } from "@/lib/geometry/units";
import { useSettings } from "@/store/settings";
import {
  alignSelection, distributeSelection, flipSelection, reorderSelection, renameLayer, toggleLayerFlag, replaceImage, fitImageToCrop,
} from "@/store/actions";
import { IconButton, NumberField, Row, Section, SelectField, Slider, TextField, Toggle } from "../ui/primitives";
import { PaintEditor } from "../color/PaintEditor";
import { ColorPicker } from "../color/ColorPicker";
import { makeSetter, type SetMode } from "./useLayerSetter";
import { ACCEPT_ATTR } from "@/lib/assets/import";

export const TYPE_LABELS: Record<Layer["type"], string> = {
  rect: "Rectangle",
  ellipse: "Ellipse",
  polygon: "Polygone",
  star: "Étoile",
  path: "Tracé vectoriel",
  text: "Texte",
  image: "Image (matricielle)",
  group: "Groupe",
};

export const BLEND_LABELS: Record<BlendMode, string> = {
  "source-over": "Normal",
  multiply: "Produit",
  screen: "Superposition claire (écran)",
  overlay: "Incrustation",
  darken: "Assombrir",
  lighten: "Éclaircir",
  "color-dodge": "Densité couleur −",
  "color-burn": "Densité couleur +",
  "hard-light": "Lumière crue",
  "soft-light": "Lumière tamisée",
  difference: "Différence",
  exclusion: "Exclusion",
  hue: "Teinte",
  saturation: "Saturation",
  color: "Couleur",
  luminosity: "Luminosité",
  "destination-out": "Découpe (rend transparent)",
  "destination-in": "Masque (ne garde que l'intersection)",
};

export const ROLE_LABELS: Record<LayerRole, string> = {
  "": "Aucun",
  outer: "Contour extérieur",
  inner: "Contour intérieur",
  art: "Illustration",
  title: "Titre",
  mana: "Coût de mana",
  type: "Ligne de type",
  text: "Capacités",
  flavor: "Texte d'ambiance",
  stats: "Statistiques",
  loyalty: "Loyauté",
  rarity: "Rareté",
  signature: "Signature",
  ornament: "Ornement",
  background: "Fond",
};

export const FONTS = [
  "Cinzel", "EB Garamond", "Alegreya Sans",
  "Georgia", "Times New Roman", "Garamond", "Palatino Linotype", "Book Antiqua", "Baskerville", "Arial", "Helvetica", "Verdana",
  "Trebuchet MS", "Tahoma", "Segoe UI", "Gill Sans", "Futura", "Impact", "Courier New", "Copperplate", "Papyrus", "Brush Script MT",
  "serif", "sans-serif", "monospace", "cursive", "fantasy",
];

const DASHES: { value: string; label: string; dash: number[] }[] = [
  { value: "solid", label: "Plein", dash: [] },
  { value: "dashed", label: "Tirets", dash: [18, 10] },
  { value: "dotted", label: "Pointillés", dash: [2, 8] },
];

function hasFill(l: Layer): l is Extract<Layer, { fill: Paint }> {
  return "fill" in l;
}
function hasStroke(l: Layer): l is Extract<Layer, { stroke: Stroke }> {
  return "stroke" in l;
}

export function AlignBar() {
  return (
    <div className="flex flex-wrap gap-0.5" role="toolbar" aria-label="Alignement">
      <IconButton label="Aligner à gauche" onClick={() => alignSelection("left")}><AlignStartVertical size={15} /></IconButton>
      <IconButton label="Centrer horizontalement" onClick={() => alignSelection("hcenter")}><AlignCenterVertical size={15} /></IconButton>
      <IconButton label="Aligner à droite" onClick={() => alignSelection("right")}><AlignEndVertical size={15} /></IconButton>
      <IconButton label="Aligner en haut" onClick={() => alignSelection("top")}><AlignStartHorizontal size={15} /></IconButton>
      <IconButton label="Centrer verticalement" onClick={() => alignSelection("vcenter")}><AlignCenterHorizontal size={15} /></IconButton>
      <IconButton label="Aligner en bas" onClick={() => alignSelection("bottom")}><AlignEndHorizontal size={15} /></IconButton>
      <IconButton label="Répartir horizontalement" onClick={() => distributeSelection("h")}><AlignHorizontalDistributeCenter size={15} /></IconButton>
      <IconButton label="Répartir verticalement" onClick={() => distributeSelection("v")}><AlignVerticalDistributeCenter size={15} /></IconButton>
    </div>
  );
}

export function OrderBar() {
  return (
    <div className="flex gap-0.5" role="toolbar" aria-label="Ordre d'affichage">
      <IconButton label="Premier plan" shortcut="Ctrl+Maj+]" onClick={() => reorderSelection("front")}><ArrowUpToLine size={15} /></IconButton>
      <IconButton label="Avancer" shortcut="Ctrl+]" onClick={() => reorderSelection("forward")}><ChevronUp size={15} /></IconButton>
      <IconButton label="Reculer" shortcut="Ctrl+[" onClick={() => reorderSelection("backward")}><ChevronDown size={15} /></IconButton>
      <IconButton label="Arrière-plan" shortcut="Ctrl+Maj+[" onClick={() => reorderSelection("back")}><ArrowDownToLine size={15} /></IconButton>
      <IconButton label="Miroir horizontal" onClick={() => flipSelection("x")}><FlipHorizontal2 size={15} /></IconButton>
      <IconButton label="Miroir vertical" onClick={() => flipSelection("y")}><FlipVertical2 size={15} /></IconButton>
    </div>
  );
}

export function LayerProperties({ layer }: { layer: Layer }) {
  const unit = useSettings((s) => s.unit);
  const set = makeSetter([layer.id]);
  const toU = (v: number) => (unit === "mm" ? docToMm(v) : v);
  const fromU = (v: number) => (unit === "mm" ? mmToDoc(v) : v);
  const u = unit === "mm" ? "mm" : "px";
  const dec = unit === "mm" ? 2 : 1;
  const fileRef = useRef<HTMLInputElement>(null);
  const isBox = layer.type !== "group";

  return (
    <>
      <Section title="Calque">
        <Row label="Nom">
          <TextField label="Nom du calque" testId="prop-name" value={layer.name} onCommit={(n) => renameLayer(layer.id, n)} />
        </Row>
        <Row label="Type">
          <span className="text-xs">{TYPE_LABELS[layer.type]}</span>
        </Row>
        <Row label="Rôle">
          <SelectField label="Rôle dans le cadre" testId="prop-role" value={layer.role} options={LAYER_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} onChange={(role) => set({ role }, "Rôle du calque")} />
        </Row>
        {layer.type === "group" && (
          <>
            <Toggle label="Groupe isolé (découpes et masques internes)" testId="prop-isolate" checked={layer.isolate} onChange={(isolate) => set({ isolate }, isolate ? "Isoler le groupe" : "Désisoler le groupe")} />
            <p className="text-[11px] leading-snug text-[var(--muted)]">Isolé, le mode « Découpe » d&apos;un enfant ne perce que ce groupe (ouvertures d&apos;un cadre) et le mode « Masque » ne garde que l&apos;intersection.</p>
          </>
        )}
        <div className="flex gap-1">
          <IconButton label={layer.visible ? "Masquer" : "Afficher"} active={!layer.visible} onClick={() => toggleLayerFlag(layer.id, "visible")}>{layer.visible ? <Eye size={15} /> : <EyeOff size={15} />}</IconButton>
          <IconButton label={layer.locked ? "Déverrouiller" : "Verrouiller"} active={layer.locked} onClick={() => toggleLayerFlag(layer.id, "locked")}>{layer.locked ? <Lock size={15} /> : <Unlock size={15} />}</IconButton>
        </div>
      </Section>

      <Section title="Position et taille">
        <Row label="X / Y">
          <NumberField label="Position X" testId="prop-x" value={toU(layer.x)} decimals={dec} suffix={u} onChange={(v) => set({ x: fromU(v) }, "Position X")} />
          <NumberField label="Position Y" testId="prop-y" value={toU(layer.y)} decimals={dec} suffix={u} onChange={(v) => set({ y: fromU(v) }, "Position Y")} />
        </Row>
        {isBox && (
          <Row label="L / H">
            <NumberField label="Largeur" testId="prop-w" value={toU(layer.width)} min={toU(1)} decimals={dec} suffix={u} onChange={(v) => set({ width: fromU(v) }, "Largeur")} />
            <NumberField label="Hauteur" testId="prop-h" value={toU(layer.height)} min={toU(1)} decimals={dec} suffix={u} disabled={layer.type === "text" && layer.autoHeight} onChange={(v) => set({ height: fromU(v) }, "Hauteur")} />
          </Row>
        )}
        {layer.type === "group" && (
          <Row label="Échelle">
            <NumberField label="Échelle horizontale" value={layer.scaleX * 100} decimals={1} suffix="%" onChange={(v) => v !== 0 && set({ scaleX: v / 100 }, "Échelle")} />
            <NumberField label="Échelle verticale" value={layer.scaleY * 100} decimals={1} suffix="%" onChange={(v) => v !== 0 && set({ scaleY: v / 100 }, "Échelle")} />
          </Row>
        )}
        <Row label="Rotation">
          <NumberField label="Rotation" testId="prop-rotation" value={layer.rotation} decimals={1} suffix="°" onChange={(v) => set({ rotation: ((v % 360) + 360) % 360 }, "Rotation")} />
        </Row>
        <OrderBar />
      </Section>

      <Section title="Apparence">
        <Row label="Opacité">
          <Slider label="Opacité (curseur)" testId="prop-opacity-slider" value={layer.opacity} min={0} max={1} onChange={(v) => set({ opacity: v }, "Opacité", "live")} onCommit={() => set({ opacity: layer.opacity }, "Opacité", "end")} />
          <div className="w-16">
            <NumberField label="Opacité" testId="prop-opacity" value={layer.opacity * 100} min={0} max={100} decimals={0} suffix="%" onChange={(v) => set({ opacity: v / 100 }, "Opacité")} />
          </div>
        </Row>
        {layer.type !== "group" && (
          <Row label="Fusion">
            <SelectField label="Mode de fusion" testId="prop-blend" value={layer.blendMode} options={BLEND_MODES.map((m) => ({ value: m, label: BLEND_LABELS[m] }))} onChange={(m) => set({ blendMode: m }, "Mode de fusion")} />
          </Row>
        )}
        {hasFill(layer) && (
          <PaintEditor label="Remplissage" testId="prop-fill" value={layer.fill} onChange={(fill, final) => set({ fill }, "Remplissage", final ? "end" : "live")} />
        )}
        {(layer.type === "rect" || layer.type === "image") && (
          <Row label="Arrondi">
            <NumberField label="Arrondi des coins" value={toU(layer.cornerRadius)} min={0} decimals={dec} suffix={u} onChange={(v) => set({ cornerRadius: fromU(v) }, "Arrondi")} />
          </Row>
        )}
      </Section>

      {hasStroke(layer) && <StrokeSection stroke={layer.stroke} set={set} unitTo={toU} unitFrom={fromU} u={u} dec={dec} />}

      {(layer.type === "polygon" || layer.type === "star" || layer.type === "path") && (
        <Section title="Forme">
          {layer.type === "polygon" && (
            <Row label="Côtés"><NumberField label="Nombre de côtés" value={layer.sides} min={3} max={64} decimals={0} onChange={(v) => set({ sides: Math.round(v) }, "Côtés")} /></Row>
          )}
          {layer.type === "star" && (
            <>
              <Row label="Branches"><NumberField label="Nombre de branches" value={layer.points} min={3} max={64} decimals={0} onChange={(v) => set({ points: Math.round(v) }, "Branches")} /></Row>
              <Row label="Creux"><NumberField label="Rayon intérieur" value={layer.innerRatio * 100} min={5} max={95} decimals={0} suffix="%" onChange={(v) => set({ innerRatio: v / 100 }, "Rayon intérieur")} /></Row>
            </>
          )}
          {layer.type === "path" && (
            <>
              <Toggle label="Tracé fermé (remplissable)" checked={layer.closed} onChange={(closed) => set({ closed }, "Fermer le tracé")} />
              <Row label="Lissage"><NumberField label="Lissage du tracé" value={layer.tension * 100} min={0} max={100} decimals={0} suffix="%" onChange={(v) => set({ tension: v / 100 }, "Lissage")} /></Row>
            </>
          )}
        </Section>
      )}

      {layer.type === "text" && <TextSection layer={layer} set={set} />}

      {layer.type === "image" && (
        <Section title="Image">
          <p className="text-[11px] text-[var(--muted)]">Image matricielle. Le recadrage est non destructif : l&apos;original est conservé.</p>
          <Row label="Recadrage">
            <NumberField label="Recadrage gauche" testId="crop-left" value={layer.crop.x * 100} min={0} max={99} decimals={1} suffix="%G" onChange={(v) => set({ crop: cropWith(layer.crop, "left", v / 100) }, "Recadrage")} />
            <NumberField label="Recadrage droite" testId="crop-right" value={(1 - layer.crop.x - layer.crop.width) * 100} min={0} max={99} decimals={1} suffix="%D" onChange={(v) => set({ crop: cropWith(layer.crop, "right", v / 100) }, "Recadrage")} />
          </Row>
          <Row label="">
            <NumberField label="Recadrage haut" testId="crop-top" value={layer.crop.y * 100} min={0} max={99} decimals={1} suffix="%H" onChange={(v) => set({ crop: cropWith(layer.crop, "top", v / 100) }, "Recadrage")} />
            <NumberField label="Recadrage bas" testId="crop-bottom" value={(1 - layer.crop.y - layer.crop.height) * 100} min={0} max={99} decimals={1} suffix="%B" onChange={(v) => set({ crop: cropWith(layer.crop, "bottom", v / 100) }, "Recadrage")} />
          </Row>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="text-xs text-[var(--accent)]" onClick={() => fitImageToCrop(layer.id)}>Ajuster aux proportions</button>
            <button type="button" className="text-xs text-[var(--accent)]" onClick={() => set({ crop: { x: 0, y: 0, width: 1, height: 1 } }, "Réinitialiser le recadrage")}>Annuler le recadrage</button>
            <button type="button" className="text-xs text-[var(--accent)]" onClick={() => fileRef.current?.click()}>Remplacer l&apos;image…</button>
            <input ref={fileRef} type="file" hidden accept={ACCEPT_ATTR} onChange={(e) => { const f = e.target.files?.[0]; if (f) void replaceImage(layer.id, f); e.target.value = ""; }} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2">
            <button type="button" className="text-xs text-[var(--accent)]" data-testid="prop-ai-retouch" onClick={() => { useSettings.getState().set({ showAiPanel: true }); useAi.getState().openAiDialog("retouch", { layerId: layer.id }); }}>Retoucher avec l&apos;IA…</button>
            {layer.versions.length > 0 && (
              <span className="text-[11px] text-[var(--muted)]" data-testid="prop-image-versions">{layer.versions.length} version(s) conservée(s)</span>
            )}
          </div>
          {layer.versions.length > 0 && (
            <ul className="space-y-0.5">
              {layer.versions.map((v, i) => (
                <li key={`${v.assetId}-${i}`} className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="truncate" title={v.label}>{v.label}</span>
                  <button type="button" className="shrink-0 text-[var(--accent)]" onClick={() => restoreImageVersion(layer.id, i)}>Restaurer</button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      <Section title="Ombre" defaultOpen={layer.shadow.enabled}>
        <Toggle label="Activer l'ombre" testId="prop-shadow" checked={layer.shadow.enabled} onChange={(v) => set({ "shadow.enabled": v }, "Ombre")} />
        {layer.shadow.enabled && (
          <>
            <Row label="Couleur"><ColorPicker label="Couleur de l'ombre" value={layer.shadow.color} onChange={(c, f) => set({ "shadow.color": c }, "Couleur de l'ombre", f ? "end" : "live")} /></Row>
            <Row label="Flou"><NumberField label="Flou de l'ombre" value={layer.shadow.blur} min={0} max={500} decimals={0} onChange={(v) => set({ "shadow.blur": v }, "Flou de l'ombre")} /></Row>
            <Row label="Décalage">
              <NumberField label="Décalage X de l'ombre" value={layer.shadow.offsetX} decimals={0} onChange={(v) => set({ "shadow.offsetX": v }, "Décalage de l'ombre")} />
              <NumberField label="Décalage Y de l'ombre" value={layer.shadow.offsetY} decimals={0} onChange={(v) => set({ "shadow.offsetY": v }, "Décalage de l'ombre")} />
            </Row>
            <Row label="Opacité"><NumberField label="Opacité de l'ombre" value={layer.shadow.opacity * 100} min={0} max={100} decimals={0} suffix="%" onChange={(v) => set({ "shadow.opacity": v / 100 }, "Opacité de l'ombre")} /></Row>
          </>
        )}
      </Section>
    </>
  );
}

function cropWith(c: { x: number; y: number; width: number; height: number }, side: "left" | "right" | "top" | "bottom", v: number) {
  const min = 0.01;
  let { x, y, width, height } = c;
  if (side === "left") {
    const right = x + width;
    x = Math.min(v, right - min);
    width = right - x;
  }
  if (side === "right") width = Math.max(min, 1 - v - x);
  if (side === "top") {
    const bottom = y + height;
    y = Math.min(v, bottom - min);
    height = bottom - y;
  }
  if (side === "bottom") height = Math.max(min, 1 - v - y);
  return { x, y, width, height };
}

function StrokeSection({ stroke, set, unitTo, unitFrom, u, dec }: { stroke: Stroke; set: ReturnType<typeof makeSetter>; unitTo: (v: number) => number; unitFrom: (v: number) => number; u: string; dec: number }) {
  const dashValue = DASHES.find((d) => JSON.stringify(d.dash) === JSON.stringify(stroke.dash))?.value ?? "dashed";
  return (
    <Section title="Contour">
      <Toggle label="Activer le contour" testId="prop-stroke" checked={stroke.enabled} onChange={(v) => set({ "stroke.enabled": v }, "Contour")} />
      {stroke.enabled && (
        <>
          <Row label="Couleur"><ColorPicker label="Couleur du contour" testId="prop-stroke-color" value={stroke.color} onChange={(c, f) => set({ "stroke.color": c }, "Couleur du contour", f ? "end" : "live")} /></Row>
          <Row label="Épaisseur"><NumberField label="Épaisseur du contour" testId="prop-stroke-width" value={unitTo(stroke.width)} min={0} decimals={dec} suffix={u} onChange={(v) => set({ "stroke.width": unitFrom(v) }, "Épaisseur du contour")} /></Row>
          <Row label="Style"><SelectField label="Style du contour" value={dashValue} options={DASHES.map((d) => ({ value: d.value, label: d.label }))} onChange={(v) => set({ "stroke.dash": DASHES.find((d) => d.value === v)!.dash }, "Style du contour")} /></Row>
        </>
      )}
    </Section>
  );
}

function TextSection({ layer, set }: { layer: TextLayer; set: (p: Record<string, unknown>, l: string, m?: SetMode) => void }) {
  const fontOptions = FONTS.includes(layer.fontFamily) ? FONTS : [layer.fontFamily, ...FONTS];
  return (
    <Section title="Typographie">
      <textarea aria-label="Contenu du texte" data-testid="prop-text" className="min-h-16 w-full rounded border border-[var(--border)] bg-[var(--panel-2)] p-2 text-xs outline-none focus:border-[var(--accent)]" defaultValue={layer.text} key={layer.id + layer.text} onBlur={(e) => e.target.value !== layer.text && set({ text: e.target.value }, "Modification du texte")} />
      <Row label="Police">
        <SelectField label="Police" testId="prop-font" value={layer.fontFamily} options={fontOptions.map((f) => ({ value: f, label: f }))} onChange={(v) => set({ fontFamily: v }, "Police")} />
      </Row>
      <Row label="Autre police">
        <TextField label="Nom d'une police installée" placeholder="ex. Cinzel" value="" onCommit={(v) => v.trim() && set({ fontFamily: v.trim() }, "Police")} />
      </Row>
      <Row label="Taille">
        <NumberField label="Taille de police" testId="prop-font-size" value={layer.fontSize} min={1} max={2000} decimals={1} suffix="px" onChange={(v) => set({ fontSize: v }, "Taille de police")} />
      </Row>
      <div className="flex flex-wrap gap-0.5">
        <IconButton label="Gras" active={layer.bold} onClick={() => set({ bold: !layer.bold }, "Gras")}><Bold size={15} /></IconButton>
        <IconButton label="Italique" active={layer.italic} onClick={() => set({ italic: !layer.italic }, "Italique")}><Italic size={15} /></IconButton>
        <IconButton label="Souligné" active={layer.underline} onClick={() => set({ underline: !layer.underline }, "Souligné")}><Underline size={15} /></IconButton>
        <span className="mx-1 w-px bg-[var(--border)]" />
        <IconButton label="Aligner à gauche" active={layer.align === "left"} onClick={() => set({ align: "left" }, "Alignement du texte")}><AlignLeft size={15} /></IconButton>
        <IconButton label="Centrer" active={layer.align === "center"} onClick={() => set({ align: "center" }, "Alignement du texte")}><AlignCenter size={15} /></IconButton>
        <IconButton label="Aligner à droite" active={layer.align === "right"} onClick={() => set({ align: "right" }, "Alignement du texte")}><AlignRight size={15} /></IconButton>
        <IconButton label="Justifier" active={layer.align === "justify"} onClick={() => set({ align: "justify" }, "Alignement du texte")}><AlignJustify size={15} /></IconButton>
      </div>
      <Row label="Interligne"><NumberField label="Interligne" value={layer.lineHeight} min={0.3} max={5} step={0.05} decimals={2} onChange={(v) => set({ lineHeight: v }, "Interligne")} /></Row>
      <Row label="Espacement"><NumberField label="Espacement des caractères" value={layer.letterSpacing} min={-50} max={200} step={0.5} decimals={1} suffix="px" onChange={(v) => set({ letterSpacing: v }, "Espacement des caractères")} /></Row>
      <Row label="Marge int."><NumberField label="Marge intérieure" value={layer.padding} min={0} max={1000} decimals={0} suffix="px" onChange={(v) => set({ padding: v }, "Marge intérieure")} /></Row>
      <Toggle label="Hauteur ajustée au contenu" testId="prop-autoheight" checked={layer.autoHeight} onChange={(autoHeight) => set({ autoHeight }, "Ajustement automatique")} />
      {!layer.autoHeight && (
        <Row label="Vertical">
          <SelectField label="Alignement vertical" value={layer.verticalAlign} options={[{ value: "top", label: "Haut" }, { value: "middle", label: "Milieu" }, { value: "bottom", label: "Bas" }]} onChange={(v) => set({ verticalAlign: v }, "Alignement vertical")} />
        </Row>
      )}
    </Section>
  );
}
