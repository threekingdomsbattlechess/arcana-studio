"use client";
/**
 * Créateur de carte pas à pas : 1. cadre, 2. textes, 3. illustration,
 * 4. symbole d'extension, 5. infos de collection. Aperçu réel à droite (même moteur
 * de rendu que l'éditeur) ; à la fin, la carte s'ouvre dans l'éditeur, entièrement modifiable.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, ImagePlus, Loader2, Sparkles, Trash2, Upload } from "lucide-react";
import { Dialog } from "../ui/Dialog";
import { Button, Slider, Toggle, cx } from "../ui/primitives";
import { faceThumbnail } from "../canvas/offscreen";
import { CARD_TYPES } from "@/lib/templates/cardTypes";
import { FRAME_BORDERS, FRAME_COLORS, FRAME_ERAS, STYLES, classicStyleId, type FrameBorder, type FrameColor, type FrameEra } from "@/lib/templates/styles";
import { FRAME_EFFECTS, type FrameEffect } from "@/lib/templates/effects";
import { SHAPES } from "@/lib/shapes/catalog";
import { shapeSvg } from "@/lib/shapes/instantiate";
import { ACCEPT_ATTR, MAX_IMAGE_BYTES, guessType, loadImage } from "@/lib/assets/import";
import { parseItemFile } from "@/lib/library/types";
import { findTransparentWindow, framePayloadFromImage, framePayloadFromLayers, guessLayerRole, type ImportedLayer } from "@/lib/wizard/importFrame";
import { framePreview } from "@/store/library-actions";
import * as lib from "@/lib/library/store";
import type { FramePayload, LibraryItem } from "@/lib/library/types";
import { api, previewUrl } from "@/lib/community/client";
import type { FrameListResponse, FrameSummary } from "@/lib/community/types";
import { aiPost } from "@/lib/ai/client";
import type { TextPlan } from "@/lib/ai/protocol";
import {
  RARITIES,
  RARITY_LABELS,
  SYMBOL_SHAPES,
  SYMBOL_SHAPE_LABELS,
  buildWizardCard,
  defaultWizardState,
  textsForType,
  zoneBoxes,
  ADJUST_ZONES,
  NO_ADJUST,
  type AdjustKey,
  type ZoneAdjust,
  type WizardImage,
  type WizardState,
} from "@/lib/wizard/build";
import { mmToDoc } from "@/lib/geometry/units";
import { canAddToCurrent, closeWizard, finishWizard, useWizard, wizardImageFromDataUrl, wizardImageFromFile } from "@/store/wizard";
import { useAi } from "@/store/ai";
import { errorText, generateImages, refreshAiStatus } from "@/store/ai-actions";
import { requireLogin, useCommunity } from "@/store/community";
import { getState } from "@/store/editor";
import { walkLayers } from "@/lib/document/tree";
import { IconSetPanel, useIconSetLoader } from "./IconSetPanel";
import { AdjustPanel, TEXT_ZONES } from "./AdjustPanel";
import { TKBC_SYMBOLS, renderTkbcSymbol, tkbcSymbolUrl } from "@/lib/tkbc/symbols";
import { filesFromZip } from "./zipFiles";

const STEPS = [
  { id: "frame", label: "Cadre" },
  { id: "texts", label: "Zones de texte" },
  { id: "art", label: "Illustration" },
  { id: "symbol", label: "Symbole d'extension" },
  { id: "watermark", label: "Filigrane" },
  { id: "collector", label: "Collectionneur" },
] as const;

const input = "w-full rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 py-1.5 text-[13px] outline-none focus:border-[var(--accent)]";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[var(--muted)]">{hint}</span>}
    </label>
  );
}

function Tabs<T extends string>({ value, options, onChange, testId }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testId: string }) {
  return (
    <div className="flex flex-wrap gap-1" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} data-testid={`${testId}-${o.value}`} onClick={() => onChange(o.value)} className={cx("rounded-md px-2.5 py-1 text-xs", value === o.value ? "bg-[var(--accent)] text-[var(--accent-contrast)]" : "border border-[var(--border)] bg-[var(--panel-2)] hover:bg-[var(--panel-3)]")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Aperçu réel de la carte, recalculé après chaque modification (rendus sérialisés). */
function Preview({ state, update, step }: { state: WizardState; update: (f: (s: WizardState) => void) => void; step: number }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(() => {
      try {
        const { card, assetData } = buildWizardCard(state);
        faceThumbnail(card, card.faces[0]!, assetData, 520)
          .then((u) => {
            if (n === seq.current) {
              setSrc(u);
              setError(null);
            }
          })
          .catch((e) => n === seq.current && setError(String(e)));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }, 120);
    return () => clearTimeout(t);
  }, [state]);

  // Zones réglables à la souris : textes (étape 2), illustration (étape 3)
  const zones: AdjustKey[] = step === 1 ? TEXT_ZONES : step === 2 && state.art.image ? ["art"] : [];
  const [zone, setZone] = useState<AdjustKey>("title");
  const geo = useMemo(() => {
    if (!zones.length) return null;
    try {
      const { card } = buildWizardCard(state);
      return { W: mmToDoc(card.widthMm), H: mmToDoc(card.heightMm), boxes: zoneBoxes(card.faces[0]!.layers) };
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, step]);
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ key: AdjustKey; x: number; y: number; dx: number; dy: number } | null>(null);
  const current = zones.includes(zone) ? zone : zones[0];
  const setAdjust = (key: AdjustKey, patch: Partial<ZoneAdjust>) => update((s) => {
    const prev = s.adjust?.[key] ?? NO_ADJUST;
    s.adjust = { ...s.adjust, [key]: { ...prev, ...patch } };
  });
  const onDown = (key: AdjustKey) => (e: React.PointerEvent) => {
    e.preventDefault();
    setZone(key);
    const a = state.adjust?.[key] ?? NO_ADJUST;
    drag.current = { key, x: e.clientX, y: e.clientY, dx: a.dx, dy: a.dy };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = boxRef.current;
    if (!d || !el) return;
    const r = el.getBoundingClientRect();
    const round = (v: number) => Math.round(Math.max(-30, Math.min(30, v)) * 10) / 10;
    setAdjust(d.key, { dx: round(d.dx + ((e.clientX - d.x) / r.width) * 100), dy: round(d.dy + ((e.clientY - d.y) / r.height) * 100) });
  };
  const onUp = () => {
    drag.current = null;
  };
  const onKey = (key: AdjustKey) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 2 : 0.3;
    const a = state.adjust?.[key] ?? NO_ADJUST;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    setAdjust(key, { dx: Math.round((a.dx + m[0]) * 10) / 10, dy: Math.round((a.dy + m[1]) * 10) / 10 });
  };

  return (
    <div className="sticky top-0 space-y-2">
      <div ref={boxRef} className="relative select-none" data-testid="wizard-preview-box">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="Aperçu de la carte" data-testid="wizard-preview" className="pointer-events-none w-full rounded-xl shadow-lg" draggable={false} />
        ) : (
          <div className="flex aspect-[63/88] w-full items-center justify-center rounded-xl bg-[var(--panel-2)] text-xs text-[var(--muted)]">
            <Loader2 className="animate-spin" size={18} />
          </div>
        )}
        {src && geo && zones.map((key) => {
          const b = geo.boxes[key];
          if (!b) return null;
          const pad = 0.6;
          return (
            <div
              key={key}
              role="button"
              tabIndex={0}
              aria-label={`Déplacer : ${ADJUST_ZONES[key]}`}
              title={`${ADJUST_ZONES[key]} : glisser pour déplacer`}
              data-testid={`wizard-zone-${key}`}
              aria-pressed={current === key}
              className={cx("absolute cursor-move rounded-sm border-2 outline-none transition-colors", current === key ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)]" : "border-dashed border-transparent hover:border-[var(--accent)]")}
              style={{ left: `${(b.x / geo.W) * 100 - pad}%`, top: `${(b.y / geo.H) * 100 - pad}%`, width: `${(b.width / geo.W) * 100 + 2 * pad}%`, height: `${(b.height / geo.H) * 100 + 2 * pad}%`, touchAction: "none" }}
              onPointerDown={onDown(key)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onKeyDown={onKey(key)}
              onFocus={() => setZone(key)}
            />
          );
        })}
      </div>
      {error && <p className="text-[11px] text-[var(--danger)]">{error}</p>}
      {zones.length > 0 && current ? (
        <AdjustPanel state={state} update={update} zones={zones} zone={current} onZone={setZone} title={zones.length > 1 ? "Ajuster la position et la taille" : "Position et taille de l'image sur la carte"} />
      ) : (
        <p className="text-[11px] text-[var(--muted)]">Aperçu réel. Après création, chaque élément reste un calque modifiable dans l'éditeur.</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Étape 1 : cadre                                                      */
/* ------------------------------------------------------------------ */

const COLOR_KEYS = Object.keys(FRAME_COLORS) as FrameColor[];

/** Apparence d'un modèle : cadre classique (couleurs, bordure, époque) ou style original ; effets ; marge d'impression. */
function TemplateLook({ state, update }: { state: WizardState; update: (f: (s: WizardState) => void) => void }) {
  const fr = state.frame.kind === "template" ? state.frame : null;
  const styleId = fr?.styleId ?? "";
  const classic = styleId.startsWith("classic:");
  const [, colors = "W", border = "black", era = "modern"] = classic ? styleId.split(":") : ["", "W", "black", "modern"];
  const setTpl = (patch: Partial<{ styleId: string; effects: FrameEffect[]; printMargin: boolean }>) => update((s) => {
    const cur = s.frame.kind === "template" ? s.frame : { kind: "template" as const, typeId: "creature", styleId: classicStyleId("W", "black", "modern") };
    s.frame = { ...cur, ...patch };
  });
  const setClassic = (c: string, b: string, e: string) => setTpl({ styleId: classicStyleId(c, b as FrameBorder, e as FrameEra) });
  const toggleColor = (k: FrameColor) => {
    const mono = ["A", "L", "C", "M"].includes(k);
    let next = colors.split("").filter((x) => x in FRAME_COLORS);
    if (mono) next = next.length === 1 && next[0] === k ? ["W"] : [k];
    else {
      next = next.filter((x) => !["A", "L", "C", "M"].includes(x));
      next = next.includes(k) ? next.filter((x) => x !== k) : [...next, k];
      if (next.length === 0) next = [k];
    }
    setClassic(next.join(""), border, era);
  };
  const effects = fr?.effects ?? [];
  const sw = (p: (typeof STYLES)[number]["outer"]) => (p.kind === "solid" ? p.color : p.kind === "none" ? "transparent" : p.stops[0]!.color);
  return (
    <div className="space-y-3">
      <Tabs value={classic ? "classic" : "styles"} testId="wizard-look" onChange={(v) => setTpl({ styleId: v === "classic" ? classicStyleId("W", "black", "modern") : "fantasy" })} options={[{ value: "classic", label: "Cadre classique (couleurs)" }, { value: "styles", label: "Styles originaux" }]} />
      {classic ? (
        <div className="space-y-2">
          <div>
            <span className="text-xs font-medium">Couleur du cadre</span>
            <p className="text-[11px] text-[var(--muted)]">Une couleur, deux pour un cadre hybride, trois et plus pour l'or. Artefact, terrain, incolore et or sont exclusifs.</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {COLOR_KEYS.map((k) => {
                const on = colors.split("").includes(k);
                return (
                  <button key={k} type="button" aria-pressed={on} data-testid={`wizard-color-${k}`} onClick={() => toggleColor(k)} className={cx("flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs", on ? "border-[var(--accent)] bg-[var(--panel-3)]" : "border-[var(--border)] hover:bg-[var(--panel-2)]")}>
                    <span className="h-3.5 w-3.5 rounded-full border border-black/40" style={{ background: `linear-gradient(90deg, ${FRAME_COLORS[k].light}, ${FRAME_COLORS[k].dark})` }} />
                    {FRAME_COLORS[k].name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Bordure">
              <select className={input} data-testid="wizard-border" value={border} onChange={(e) => setClassic(colors, e.target.value, era)}>
                {Object.entries(FRAME_BORDERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Époque du cadre">
              <select className={input} data-testid="wizard-era" value={era} onChange={(e) => setClassic(colors, border, e.target.value)}>
                {Object.entries(FRAME_ERAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {STYLES.map((st) => {
            const active = styleId === st.id;
            return (
              <button key={st.id} type="button" data-testid={`wizard-style-${st.id}`} aria-pressed={active} onClick={() => setTpl({ styleId: st.id })} className={cx("flex items-center gap-2 rounded-md border px-2 py-1.5 text-left text-xs", active ? "border-[var(--accent)] bg-[var(--panel-3)]" : "border-[var(--border)] hover:bg-[var(--panel-2)]")}>
                <span className="flex shrink-0 overflow-hidden rounded border border-[var(--border)]">
                  <span className="h-5 w-2.5" style={{ background: sw(st.outer) }} />
                  <span className="h-5 w-2.5" style={{ background: sw(st.frame) }} />
                  <span className="h-5 w-2.5" style={{ background: st.accent }} />
                </span>
                {st.name}
              </button>
            );
          })}
        </div>
      )}
      <div>
        <span className="text-xs font-medium">Effets du cadre</span>
        <div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-3">
          {(Object.keys(FRAME_EFFECTS) as FrameEffect[]).map((e) => (
            <Toggle key={e} label={FRAME_EFFECTS[e]} checked={effects.includes(e)} testId={`wizard-effect-${e}`} onChange={(on) => setTpl({ effects: on ? [...effects, e] : effects.filter((x) => x !== e) })} />
          ))}
        </div>
      </div>
      <Toggle label="Marge d'impression de 1/8 de pouce (fond perdu de 3,175 mm)" checked={fr?.printMargin ?? false} onChange={(v) => setTpl({ printMargin: v })} testId="wizard-print-margin" />
    </div>
  );
}

function FrameStep({ state, update }: { state: WizardState; update: (f: (s: WizardState) => void) => void }) {
  const [source, setSource] = useState<"template" | "library" | "community" | "import">(state.frame.kind === "frame" ? state.frame.origin : "template");
  const communityConfigured = useCommunity((s) => s.status?.configured ?? false);
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [community, setCommunity] = useState<FrameSummary[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (source === "library" && !items) lib.listItems().then((l) => setItems(l.filter((i) => i.payload.kind === "frame"))).catch((e) => setError(String(e)));
  }, [source, items]);
  useEffect(() => {
    if (source !== "community" || !communityConfigured) return;
    const t = setTimeout(() => {
      const p = new URLSearchParams({ section: "validated", sort: "popular", page: "1" });
      if (q.trim()) p.set("q", q.trim());
      api<FrameListResponse>(`/api/frames?${p}`).then((r) => { setCommunity(r.frames); setError(null); }).catch((e) => setError(e instanceof Error ? e.message : String(e)));
    }, 250);
    return () => clearTimeout(t);
  }, [source, q, communityConfigured]);

  const fr = state.frame;
  const pickCommunity = async (f: FrameSummary) => {
    if (!requireLogin(() => void pickCommunity(f))) return;
    setBusy(f.id);
    try {
      const { payload, name } = await api<{ payload: FramePayload; name: string }>(`/api/frames/${f.id}/use`, { body: {} });
      update((s) => { s.frame = { kind: "frame", origin: "community", name, payload, communityId: f.id }; });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--muted)]">Choisissez le cadre de la carte : un modèle original, un cadre de votre bibliothèque, un cadre validé par la communauté, ou importez le vôtre.</p>
      <Tabs value={source} onChange={setSource} testId="wizard-source" options={[{ value: "template", label: "Modèles originaux" }, { value: "library", label: "Ma bibliothèque" }, { value: "community", label: "Communauté" }, { value: "import", label: "Importer" }]} />
      {source === "template" && (
        <div className="space-y-3">
          <Field label="Famille de carte">
            <select className={input} data-testid="wizard-type" value={fr.kind === "template" ? fr.typeId : "creature"} onChange={(e) => {
              const typeId = e.target.value;
              update((s) => {
                s.frame = s.frame.kind === "template" ? { ...s.frame, typeId } : { kind: "template", typeId, styleId: classicStyleId("W", "black", "modern") };
                s.texts = textsForType(typeId, s.texts);
              });
            }}>
              {CARD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <TemplateLook state={state} update={update} />
        </div>
      )}
      {source === "library" && (
        <div>
          {!items && <p className="text-xs text-[var(--muted)]">Chargement…</p>}
          {items?.length === 0 && <p className="text-xs text-[var(--muted)]" data-testid="wizard-library-empty">Aucun cadre dans votre bibliothèque. Créez-en un avec l'éditeur de cadres ou l'IA, ou choisissez un modèle original.</p>}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {items?.map((it) => {
              const active = fr.kind === "frame" && fr.origin === "library" && fr.name === it.name && it.payload.kind === "frame" && fr.payload === it.payload.data;
              return (
                <button key={it.id} type="button" data-testid="wizard-library-frame" aria-pressed={active} onClick={() => it.payload.kind === "frame" && update((s) => { s.frame = { kind: "frame", origin: "library", name: it.name, payload: (it.payload as { data: FramePayload }).data }; })} className={cx("rounded-lg border p-1.5 text-left text-[11px]", active ? "border-[var(--accent)] bg-[var(--panel-3)]" : "border-[var(--border)] hover:bg-[var(--panel-2)]")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {it.thumbnail ? <img src={it.thumbnail} alt="" className="mb-1 w-full rounded" /> : <div className="mb-1 aspect-[63/88] w-full rounded bg-[var(--panel-2)]" />}
                  <span className="line-clamp-2">{it.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {source === "community" && (
        <div className="space-y-2">
          {!communityConfigured ? (
            <p className="text-xs text-[var(--muted)]">La communauté n'est pas disponible sur ce serveur.</p>
          ) : (
            <>
              <input className={input} placeholder="Rechercher un cadre validé…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un cadre communautaire" />
              <p className="text-[11px] text-[var(--muted)]">Utiliser un cadre communautaire demande d'être connecté. L'original publié n'est jamais modifié.</p>
              {community?.length === 0 && <p className="text-xs text-[var(--muted)]">Aucun cadre validé pour le moment.</p>}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {community?.map((f) => {
                  const active = fr.kind === "frame" && fr.communityId === f.id;
                  return (
                    <button key={f.id} type="button" data-testid="wizard-community-frame" aria-pressed={active} disabled={busy === f.id} onClick={() => void pickCommunity(f)} className={cx("rounded-lg border p-1.5 text-left text-[11px]", active ? "border-[var(--accent)] bg-[var(--panel-3)]" : "border-[var(--border)] hover:bg-[var(--panel-2)]")}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={previewUrl(f.id)} alt="" className="mb-1 w-full rounded" />
                      <span className="line-clamp-2">{f.publicName ?? f.title}</span>
                      {busy === f.id && <Loader2 size={12} className="animate-spin" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
      {source === "import" && <ImportFrame onFrame={(name, payload) => update((s) => {
        s.frame = { kind: "frame", origin: "import", name, payload };
        // Le cadre a son propre symbole d'extension : on le garde par défaut
        let own = false;
        walkLayers(payload.layers, (l) => { if (l.role === "rarity") own = true; });
        if (own) s.symbol.mode = "none";
      })} />}
      {fr.kind === "frame" && <p className="text-xs" data-testid="wizard-frame-chosen">Cadre choisi : <strong>{fr.name}</strong>{fr.origin === "community" ? " (communauté)" : fr.origin === "import" ? " (importé)" : " (bibliothèque)"}</p>}
      {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
    </div>
  );
}

/** Cadre en calques : chaque image recadrée sur son contenu ; fenêtre détectée sur l'empilement. */
async function layeredFrame(files: File[]) {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }));
  const decoded = [];
  for (const f of sorted) {
    const img = await wizardImageFromFile(f);
    decoded.push({ file: f, img, el: await loadImage(img.dataUrl) });
  }
  const srcW = decoded[0]!.img.meta.width, srcH = decoded[0]!.img.meta.height;
  const odd = decoded.filter((d) => d.img.meta.width !== srcW || d.img.meta.height !== srcH);
  if (odd.length) throw new Error(`Tous les calques doivent avoir la même taille (${srcW} × ${srcH}) : ${odd.map((d) => d.file.name).join(", ")}.`);
  // Empilement réduit pour trouver la fenêtre transparente
  const cw = 240, ch = Math.max(1, Math.round((cw * srcH) / srcW));
  const comp = document.createElement("canvas");
  comp.width = cw;
  comp.height = ch;
  const cctx = comp.getContext("2d")!;
  const full = document.createElement("canvas");
  full.width = srcW;
  full.height = srcH;
  const fctx = full.getContext("2d", { willReadFrequently: true })!;
  const layers: ImportedLayer[] = [];
  for (const d of decoded) {
    const name = d.file.name.replace(/\.[^.]+$/, "");
    const { isText } = guessLayerRole(name);
    if (!isText) cctx.drawImage(d.el, 0, 0, cw, ch);
    fctx.clearRect(0, 0, srcW, srcH);
    fctx.drawImage(d.el, 0, 0, srcW, srcH);
    const px = fctx.getImageData(0, 0, srcW, srcH).data;
    let x0 = srcW, y0 = srcH, x1 = -1, y1 = -1;
    for (let y = 0; y < srcH; y++) for (let x = 0; x < srcW; x++) {
      if (px[(y * srcW + x) * 4 + 3]! > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) {
      layers.push({ name, image: null, bbox: null });
      continue;
    }
    const bbox = { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
    const crop = document.createElement("canvas");
    crop.width = bbox.width;
    crop.height = bbox.height;
    crop.getContext("2d")!.drawImage(full, bbox.x, bbox.y, bbox.width, bbox.height, 0, 0, bbox.width, bbox.height);
    const cropped = await wizardImageFromDataUrl(crop.toDataURL("image/png"), name);
    layers.push({ name, image: { meta: cropped.meta, dataUrl: cropped.dataUrl }, bbox });
  }
  const data = cctx.getImageData(0, 0, cw, ch).data;
  const alpha = new Uint8Array(cw * ch);
  for (let i = 0; i < cw * ch; i++) alpha[i] = data[i * 4 + 3]!;
  const win = findTransparentWindow(alpha, cw, ch);
  const r = framePayloadFromLayers(layers, srcW, srcH, win);
  return { ...r, count: layers.filter((l) => l.image).length };
}

/** Import d'un cadre : image (fenêtre transparente détectée) ou fichier de cadre Arcana. */
function ImportFrame({ onFrame }: { onFrame: (name: string, payload: FramePayload) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [save, setSave] = useState(true);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [info, setInfo] = useState<{ text: string; warn: boolean } | null>(null);
  const take = async (input: File[]) => {
    if (!input.length) return;
    setBusy(true);
    setInfo(null);
    try {
      const notes: string[] = [];
      let warn = false;
      let name: string;
      let payload: FramePayload;
      const zip = input.find((f) => /\.zip$/i.test(f.name));
      const json = input.find((f) => /\.json$/i.test(f.name));
      const images = input.filter((f) => !/\.(zip|json)$/i.test(f.name));
      if (json) {
        const item = parseItemFile(await json.text());
        if (item.payload.kind !== "frame") throw new Error("Ce fichier n'est pas un cadre (c'est une ressource d'un autre type).");
        payload = item.payload.data;
        name = item.name;
        notes.push("Fichier de cadre importé : ses zones (titre, type, capacités…) sont utilisées.");
      } else if (zip || images.length > 1) {
        const files = zip ? await filesFromZip(zip) : images;
        name = (zip ?? images[0]!).name.replace(/\.[^.]+$/, "").replace(/^\d+[_\-\s]*/, "").slice(0, 120) || "Cadre en calques";
        if (zip) name = zip.name.replace(/\.zip$/i, "").slice(0, 120);
        const r = await layeredFrame(files);
        payload = r.payload;
        notes.push(`${r.count} calque(s) importé(s), un par fichier, dans l'ordre des noms (le premier tout en bas).`);
        const labels: Record<string, string> = { art: "illustration", title: "titre", type: "type", text: "règles", stats: "force/endurance", rarity: "symbole d'extension", mana: "coût de mana", loyalty: "loyauté", flavor: "ambiance", signature: "signature" };
        if (r.roles.length) notes.push(`Zones reconnues : ${[...new Set(r.roles)].map((x) => labels[x] ?? x).join(", ")}.`);
        if (r.hiddenTexts.length) notes.push(`Textes d'exemple en image masqués et remplacés par des textes modifiables : ${r.hiddenTexts.join(", ")}.`);
        if (!r.roles.includes("art")) {
          warn = true;
          notes.push("Aucune fenêtre d'illustration trouvée (calque « illustration » ou zone transparente).");
        }
      } else {
        const f = images[0]!;
        name = f.name.replace(/\.(png|jpe?g|webp|svg)$/i, "").slice(0, 120) || "Cadre importé";
        const img = await wizardImageFromFile(f);
        const el = await loadImage(img.dataUrl);
        const w = 240, h = Math.max(1, Math.round((w * img.meta.height) / Math.max(1, img.meta.width)));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(el, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        const alpha = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) alpha[i] = data[i * 4 + 3]!;
        const win = findTransparentWindow(alpha, w, h);
        payload = framePayloadFromImage(img.meta, img.dataUrl, win);
        if (win) notes.push("Fenêtre transparente détectée : l'illustration sera placée dessous.");
        else {
          warn = true;
          notes.push("Aucune fenêtre transparente détectée : l'illustration serait cachée par le cadre. Utilisez un PNG dont la fenêtre d'illustration est transparente.");
        }
        const ratio = img.meta.width / img.meta.height;
        if (Math.abs(ratio - 63 / 88) > 0.04) {
          warn = true;
          notes.push(`Proportions de l'image (${img.meta.width} × ${img.meta.height}) différentes d'une carte 63 × 88 mm : le cadre est étiré.`);
        }
      }
      onFrame(name, payload);
      if (save) {
        const thumbnail = await framePreview(payload, 240).catch(() => undefined);
        await lib.createItem({ name, payload: { kind: "frame", data: payload }, tags: ["importé"], thumbnail });
        notes.push("Cadre ajouté à votre bibliothèque.");
      }
      setInfo({ text: notes.join(" "), warn });
    } catch (e) {
      setInfo({ text: e instanceof Error ? e.message : String(e), warn: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void take([...e.dataTransfer.files]); }} className={cx("flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-xs", drag ? "border-[var(--accent)] bg-[var(--panel-3)]" : "border-[var(--border)]")}>
        <Button size="sm" disabled={busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} Importer un cadre</Button>
        <span className="text-center text-[11px] text-[var(--muted)]">Une image PNG, WebP ou SVG (fenêtre d'illustration transparente) ; un cadre en calques : archive ZIP ou plusieurs PNG de même taille (un calque par fichier, ordre des noms, zones reconnues par leur nom : nom, type, règles, stats, symbole, illustration…) ; ou un fichier de cadre Arcana (.arcana-frame.json). Glisser-déposer possible.</span>
      </div>
      <input ref={ref} type="file" hidden multiple accept={`${ACCEPT_ATTR},.json,.zip,application/zip`} data-testid="wizard-frame-file" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void take(f); }} />
      <Toggle label="Enregistrer aussi le cadre dans ma bibliothèque" checked={save} onChange={setSave} testId="wizard-frame-save" />
      {info && <p className={cx("text-xs", info.warn ? "text-[var(--warning,#e0a030)]" : "text-[var(--muted)]")} data-testid="wizard-frame-import-info">{info.text}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Étape 2 : zones de texte                                             */
/* ------------------------------------------------------------------ */

function TextsStep({ state, update }: { state: WizardState; update: (f: (s: WizardState) => void) => void }) {
  const status = useAi((s) => s.status);
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = state.texts;
  const set = (k: keyof WizardState["texts"]) => (e: { target: { value: string } }) => {
    const v = e.target.value;
    update((s) => { s.texts[k] = v; });
  };
  const isPlaneswalker = state.frame.kind === "template" && state.frame.typeId === "planeswalker";
  const suggest = async () => {
    setBusy(true);
    setError(null);
    try {
      const { text } = await aiPost<{ text: TextPlan }>("text", { brief, current: { nom: t.title, type: t.type, capacités: t.rules, ambiance: t.flavor, statistiques: t.stats } });
      update((s) => {
        if (text.name) s.texts.title = text.name;
        if (text.typeLine) s.texts.type = text.typeLine;
        if (text.rules) s.texts.rules = text.rules;
        if (text.flavor) s.texts.flavor = text.flavor;
        const stat = isPlaneswalker ? text.loyalty : text.stats;
        if (stat && s.texts.stats) s.texts.stats = stat;
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_9rem] gap-2">
        <Field label="Titre"><input className={input} data-testid="wizard-title" value={t.title} onChange={set("title")} maxLength={120} /></Field>
        <Field label="Coût de mana" hint="Ex. 2WU ou {3}{R}{R}, hybride {W/U}. Vide = aucun."><input className={input} data-testid="wizard-mana" value={t.mana} onChange={set("mana")} maxLength={60} /></Field>
      </div>
      <Field label="Ligne de type"><input className={input} data-testid="wizard-type-line" value={t.type} onChange={set("type")} maxLength={160} /></Field>
      <Field label="Texte des règles"><textarea className={cx(input, "min-h-24")} data-testid="wizard-rules" value={t.rules} onChange={set("rules")} maxLength={1500} /></Field>
      <Field label="Texte d'ambiance (facultatif)"><textarea className={cx(input, "min-h-12")} data-testid="wizard-flavor" value={t.flavor} onChange={set("flavor")} maxLength={500} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={isPlaneswalker ? "Loyauté" : "Force / Endurance"} hint="Vide = pas de statistiques."><input className={input} data-testid="wizard-stats" value={t.stats} onChange={set("stats")} maxLength={12} /></Field>
        <Field label="Signature" hint="Crédit de l'illustration."><input className={input} data-testid="wizard-signature" value={t.signature} onChange={set("signature")} maxLength={120} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Surnom (facultatif)" hint="Remplace le titre ; le vrai nom s'affiche en petit sur l'illustration."><input className={input} data-testid="wizard-nickname" value={t.nickname} onChange={set("nickname")} maxLength={120} /></Field>
        <Field label="Tampon de date (facultatif)" hint="Ex. « 12 déc. 2026 », en bas de l'illustration."><input className={input} data-testid="wizard-date" value={t.dateStamp} onChange={set("dateStamp")} maxLength={40} /></Field>
      </div>
      <label className="flex items-center gap-2 text-xs"><span className="w-36">Taille du texte des règles</span><Slider label="Taille du texte des règles" min={0.6} max={1.6} step={0.05} value={state.textOptions.rulesScale} onChange={(v) => update((s) => { s.textOptions.rulesScale = v; })} testId="wizard-rules-scale" /><span className="w-10 text-right">{Math.round(state.textOptions.rulesScale * 100)} %</span></label>
      <Toggle label="Masquer les textes de rappel (entre parenthèses)" checked={state.textOptions.hideReminder} onChange={(v) => update((s) => { s.textOptions.hideReminder = v; })} testId="wizard-hide-reminder" />
      <IconSetPanel state={state} update={update} />
      <div className="space-y-2 rounded-lg border border-[var(--border)] p-2.5">
        <span className="flex items-center gap-1.5 text-xs font-medium"><Sparkles size={13} className="text-[var(--accent)]" /> Proposer les textes avec l'IA</span>
        {status?.chat.available ? (
          <>
            <input className={input} placeholder="Idée de la carte : ex. un golem de glace qui protège les autres créatures" value={brief} onChange={(e) => setBrief(e.target.value)} data-testid="wizard-ai-brief" />
            <Button size="sm" disabled={busy || !brief.trim()} onClick={() => void suggest()} data-testid="wizard-ai-texts">{busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Proposer</Button>
          </>
        ) : (
          <p className="text-[11px] text-[var(--muted)]">{status ? "L'IA de texte n'est pas configurée sur ce serveur." : "Vérification de l'IA…"}</p>
        )}
        {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Étape 3 : illustration                                               */
/* ------------------------------------------------------------------ */

function ImagePicker({ onImage, testId, label }: { onImage: (img: WizardImage) => void; testId: string; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const take = async (f: File | undefined) => {
    if (!f) return;
    try {
      onImage(await wizardImageFromFile(f));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div>
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void take(e.dataTransfer.files[0]); }} className={cx("flex flex-col items-center gap-2 rounded-lg border border-dashed p-3 text-xs", drag ? "border-[var(--accent)] bg-[var(--panel-3)]" : "border-[var(--border)]")}>
        <Button size="sm" onClick={() => ref.current?.click()}><Upload size={13} /> {label}</Button>
        <span className="text-[11px] text-[var(--muted)]">ou glissez une image ici (PNG, JPEG, WebP, SVG)</span>
      </div>
      <input ref={ref} type="file" hidden accept={ACCEPT_ATTR} data-testid={testId} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void take(f); }} />
      {error && <p className="mt-1 text-xs text-[var(--danger)]">{error}</p>}
    </div>
  );
}

function LibraryImages({ onImage }: { onImage: (img: WizardImage) => void }) {
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  useEffect(() => {
    lib.listItems().then((l) => setItems(l.filter((i) => i.payload.kind === "image"))).catch(() => setItems([]));
  }, []);
  if (!items?.length) return null;
  return (
    <div className="space-y-1">
      <span className="text-xs font-medium">Images de ma bibliothèque</span>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {items.map((it) => it.payload.kind === "image" && (
          <button key={it.id} type="button" title={it.name} className="h-14 w-14 shrink-0 overflow-hidden rounded border border-[var(--border)] hover:border-[var(--accent)]" onClick={async () => { const d = (it.payload as { data: { dataUrl: string } }).data; onImage(await wizardImageFromDataUrl(d.dataUrl, it.name)); }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={it.thumbnail ?? (it.payload.data as { dataUrl: string }).dataUrl} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}

function ArtStep({ state, update }: { state: WizardState; update: (f: (s: WizardState) => void) => void }) {
  const status = useAi((s) => s.status);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const a = state.art;
  const setImage = (image: WizardImage | null) => update((s) => { s.art = { image, zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, grayscale: false, original: null }; });
  const setGray = async (on: boolean) => {
    if (!a.image) return;
    if (!on) return update((s) => { if (s.art.original) s.art.image = s.art.original; s.art.grayscale = false; s.art.original = null; });
    const el = await loadImage(a.image.dataUrl);
    const c = document.createElement("canvas");
    c.width = a.image.meta.width;
    c.height = a.image.meta.height;
    const ctx = c.getContext("2d")!;
    ctx.filter = "grayscale(1)";
    ctx.drawImage(el, 0, 0, c.width, c.height);
    const gray = await wizardImageFromDataUrl(c.toDataURL("image/png"), `${a.image.meta.name} (noir et blanc)`);
    const original = a.image;
    update((s) => { s.art.original = original; s.art.image = gray; s.art.grayscale = true; });
  };
  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await generateImages({ prompt, size: "1536x1024", count: 1, refine: status?.chat.available ?? false });
      const img = res.images[0];
      if (!img) throw new Error("Aucune image reçue.");
      setImage(await wizardImageFromDataUrl(`data:${img.mime};base64,${img.data}`, `IA — ${prompt.slice(0, 60)}`));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--muted)]">L'image remplit la fenêtre d'illustration du cadre, sous le cadre. Ajustez le cadrage avec le zoom et le décalage.</p>
      <ImagePicker label="Importer une illustration" testId="wizard-art-file" onImage={setImage} />
      <LibraryImages onImage={setImage} />
      <div className="space-y-2 rounded-lg border border-[var(--border)] p-2.5">
        <span className="flex items-center gap-1.5 text-xs font-medium"><ImagePlus size={13} className="text-[var(--accent)]" /> Générer avec l'IA</span>
        {status?.imageGeneration.available ? (
          <>
            <textarea className={cx(input, "min-h-14")} placeholder="Décrivez l'illustration : sujet, ambiance, couleurs, style…" value={prompt} onChange={(e) => setPrompt(e.target.value)} data-testid="wizard-ai-art-prompt" />
            <Button size="sm" disabled={busy || !prompt.trim()} onClick={() => void generate()} data-testid="wizard-ai-art">{busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Générer l'illustration</Button>
          </>
        ) : (
          <p className="text-[11px] text-[var(--muted)]">{status ? "La génération d'images n'est pas configurée sur ce serveur." : "Vérification de l'IA…"}</p>
        )}
        {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
      </div>
      {a.image && (
        <div className="space-y-2 rounded-lg border border-[var(--border)] p-2.5" data-testid="wizard-art-controls">
          <div className="flex items-center justify-between text-xs">
            <span className="truncate">Illustration : {a.image.meta.name} ({a.image.meta.width} × {a.image.meta.height})</span>
            <Button size="sm" variant="ghost" onClick={() => setImage(null)} data-testid="wizard-art-remove"><Trash2 size={13} /> Retirer</Button>
          </div>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Zoom</span><Slider label="Zoom" min={1} max={4} step={0.05} value={a.zoom} onChange={(v) => update((s) => { s.art.zoom = v; })} testId="wizard-art-zoom" /><span className="w-10 text-right">{Math.round(a.zoom * 100)} %</span></label>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Horizontal</span><Slider label="Décalage horizontal" min={-1} max={1} step={0.02} value={a.offsetX} onChange={(v) => update((s) => { s.art.offsetX = v; })} testId="wizard-art-x" /></label>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Vertical</span><Slider label="Décalage vertical" min={-1} max={1} step={0.02} value={a.offsetY} onChange={(v) => update((s) => { s.art.offsetY = v; })} testId="wizard-art-y" /></label>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Rotation</span><Slider label="Rotation de l'illustration" min={-180} max={180} step={1} value={a.rotation} onChange={(v) => update((s) => { s.art.rotation = v; })} testId="wizard-art-rotation" /><span className="w-10 text-right">{Math.round(a.rotation)}°</span></label>
          <Toggle label="Noir et blanc" checked={a.grayscale} onChange={(v) => void setGray(v)} testId="wizard-art-gray" />
          <p className="text-[11px] text-[var(--muted)]">Avec un zoom à 100 %, le décalage déplace l'image seulement dans le sens où elle dépasse de la fenêtre.</p>
        </div>
      )}
      {a.image && (
        <p className="text-[11px] text-[var(--muted)]">Pour déplacer ou agrandir l'image sur la carte (le cadre ne bouge pas) : faites-la glisser sur l'aperçu, ou utilisez les réglages sous l'aperçu.</p>
      )}
      <Field label="Signature de l'artiste" hint="Même champ qu'à l'étape 2.">
        <input className={input} value={state.texts.signature} onChange={(e) => { const v = e.target.value; update((s) => { s.texts.signature = v; }); }} maxLength={120} data-testid="wizard-art-signature" />
      </Field>
    </div>
  );
}

/** Symboles d'extension de Three Kingdoms Battle Chess, teintés selon la rareté choisie. */
function TkbcSymbolPicker({ rarity, onPick }: { rarity: (typeof RARITIES)[number]; onPick: (img: WizardImage) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <div>
      <span className="text-xs font-medium">Three Kingdoms Battle Chess</span>
      <p className="text-[11px] text-[var(--muted)]">Teinte de la rareté choisie ci-dessus (rechoisis le symbole si tu changes la rareté).</p>
      <div className="mt-1 grid grid-cols-5 gap-1">
        {TKBC_SYMBOLS.map((t) => (
          <button key={t.id} type="button" title={t.label} data-testid={`wizard-tkbc-${t.id}`} disabled={!!busy}
            onClick={async () => {
              setBusy(t.id);
              try {
                const url = await renderTkbcSymbol(t.id, rarity);
                onPick(await wizardImageFromDataUrl(url, `TKBC ${t.label}`));
              } finally {
                setBusy(null);
              }
            }}
            className="flex flex-col items-center gap-0.5 rounded-md border border-[var(--border)] p-1 text-[10px] hover:border-[var(--accent)] hover:bg-[var(--panel-2)] disabled:opacity-50">
            <span aria-hidden className="size-7 bg-gradient-to-br from-[#f8e39a] to-[#8a6a1f]" style={{ WebkitMask: `url(${tkbcSymbolUrl(t.id)}) center/contain no-repeat`, mask: `url(${tkbcSymbolUrl(t.id)}) center/contain no-repeat` }} />
            <span className="w-full truncate text-center">{busy === t.id ? "…" : t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Étape 4 : symbole d'extension                                        */
/* ------------------------------------------------------------------ */

function SymbolStep({ state, update }: { state: WizardState; update: (f: (s: WizardState) => void) => void }) {
  const s = state.symbol;
  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--muted)]">Le symbole se place à droite de la ligne de type. Sa couleur suit la rareté.</p>
      <Tabs value={s.mode} testId="wizard-symbol-mode" onChange={(mode) => update((st) => { st.symbol.mode = mode; })} options={[{ value: "generated", label: "Symbole original" }, { value: "image", label: "Mon image" }, { value: "none", label: "Aucun (ou celui du cadre)" }]} />
      <Field label="Rareté">
        <select className={input} data-testid="wizard-rarity" value={state.collector.rarity} onChange={(e) => { const r = e.target.value as (typeof RARITIES)[number]; update((st) => { st.collector.rarity = r; }); }}>
          {RARITIES.map((r) => <option key={r} value={r}>{RARITY_LABELS[r]}</option>)}
        </select>
      </Field>
      {s.mode === "generated" && (
        <>
          <div>
            <span className="text-xs font-medium">Forme</span>
            <div className="mt-1 flex flex-wrap gap-1">
              {SYMBOL_SHAPES.map((sh) => (
                <button key={sh} type="button" aria-pressed={s.shape === sh} data-testid={`wizard-shape-${sh}`} onClick={() => update((st) => { st.symbol.shape = sh; })} className={cx("rounded-md border px-2 py-1 text-xs", s.shape === sh ? "border-[var(--accent)] bg-[var(--panel-3)]" : "border-[var(--border)] hover:bg-[var(--panel-2)]")}>{SYMBOL_SHAPE_LABELS[sh]}</button>
              ))}
            </div>
          </div>
          <Field label="Lettres du symbole" hint="1 à 3 caractères. Vide = code d'extension (étape 5).">
            <input className={input} data-testid="wizard-symbol-letters" value={s.letters} maxLength={3} onChange={(e) => { const v = e.target.value; update((st) => { st.symbol.letters = v; }); }} />
          </Field>
        </>
      )}
      {s.mode === "image" && (
        <>
          <ImagePicker label="Importer un symbole" testId="wizard-symbol-file" onImage={(img) => update((st) => { st.symbol.image = img; })} />
          {s.image && <p className="text-xs">Symbole : {s.image.meta.name}</p>}
          <TkbcSymbolPicker rarity={state.collector.rarity} onPick={(img) => update((st) => { st.symbol.image = img; })} />
        </>
      )}
      {s.mode !== "none" && (
        <>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Taille</span><Slider label="Taille du symbole" min={0.5} max={1.6} step={0.05} value={s.scale} onChange={(v) => update((st) => { st.symbol.scale = v; })} testId="wizard-symbol-scale" /><span className="w-10 text-right">{Math.round(s.scale * 100)} %</span></label>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Horizontal</span><Slider label="Position horizontale du symbole" min={-3} max={1} step={0.05} value={s.offsetX} onChange={(v) => update((st) => { st.symbol.offsetX = v; })} testId="wizard-symbol-x" /></label>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Vertical</span><Slider label="Position verticale du symbole" min={-1} max={1} step={0.05} value={s.offsetY} onChange={(v) => update((st) => { st.symbol.offsetY = v; })} testId="wizard-symbol-y" /></label>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Étape 5 : filigrane                                                  */
/* ------------------------------------------------------------------ */

const WM_PRESETS: { label: string; left: string; right: string }[] = [
  { label: "Noir", left: "#000000", right: "#000000" },
  { label: "Blanc", left: "#FFFFFF", right: "#FFFFFF" },
  { label: "Or", left: "#B8962E", right: "#B8962E" },
  { label: "Bleu", left: "#2B5F92", right: "#2B5F92" },
  { label: "Rouge", left: "#9C3A25", right: "#9C3A25" },
  { label: "Vert", left: "#2F5E37", right: "#2F5E37" },
  { label: "Bleu / Rouge", left: "#2B5F92", right: "#9C3A25" },
  { label: "Blanc / Noir", left: "#FFFFFF", right: "#000000" },
  { label: "Vert / Or", left: "#2F5E37", right: "#B8962E" },
];

function WatermarkStep({ state, update }: { state: WizardState; update: (f: (s: WizardState) => void) => void }) {
  const w = state.watermark;
  const [q, setQ] = useState("");
  const shapes = useMemo(() => {
    const n = q.trim().toLowerCase();
    return SHAPES.filter((d) => ["symbol", "rosette", "star", "badge", "polygon"].includes(d.category) && (!n || d.name.toLowerCase().includes(n) || d.tags.some((t) => t.includes(n)))).slice(0, 120);
  }, [q]);
  const set = (f: (x: WizardState["watermark"]) => void) => update((s) => f(s.watermark));
  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--muted)]">Le filigrane est un motif pâle au centre de l'encadré des règles, sous le texte.</p>
      <Tabs value={w.mode} testId="wizard-wm-mode" onChange={(m) => set((x) => { x.mode = m; if (m === "shape" && !x.shapeId) x.shapeId = shapes[0]?.id ?? ""; })} options={[{ value: "none", label: "Aucun" }, { value: "shape", label: "Forme" }, { value: "letters", label: "Lettres" }, { value: "image", label: "Mon image" }]} />
      {w.mode === "shape" && (
        <div className="space-y-1.5">
          <input className={input} placeholder="Rechercher une forme (flamme, soleil, crâne, arbre…)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une forme de filigrane" data-testid="wizard-wm-search" />
          <div className="grid max-h-48 grid-cols-6 gap-1 overflow-y-auto sm:grid-cols-8">
            {shapes.map((d) => (
              <button key={d.id} type="button" title={d.name} aria-pressed={w.shapeId === d.id} data-testid="wizard-wm-shape" onClick={() => set((x) => { x.shapeId = d.id; })} className={cx("flex h-12 items-center justify-center rounded border bg-white/90 p-1 [&>svg]:max-h-10 [&>svg]:max-w-full", w.shapeId === d.id ? "border-[var(--accent)] ring-2 ring-[var(--accent)]" : "border-[var(--border)]")} dangerouslySetInnerHTML={{ __html: shapeSvg(d, 40, { main: "#333333", accent: "#777777", dark: "#111111", light: "#DDDDDD" }) }} />
            ))}
          </div>
        </div>
      )}
      {w.mode === "letters" && (
        <Field label="Lettres (1 à 4)"><input className={input} maxLength={4} value={w.letters} onChange={(e) => { const v = e.target.value; set((x) => { x.letters = v; }); }} data-testid="wizard-wm-letters" /></Field>
      )}
      {w.mode === "image" && <ImagePicker label="Importer un filigrane" testId="wizard-wm-file" onImage={(img) => set((x) => { x.image = img; })} />}
      {w.mode !== "none" && (
        <>
          <div>
            <span className="text-xs font-medium">Couleur (gauche / droite)</span>
            <div className="mt-1 flex flex-wrap gap-1">
              {WM_PRESETS.map((p) => (
                <button key={p.label} type="button" data-testid={`wizard-wm-color-${p.label}`} aria-pressed={w.colorLeft === p.left && w.colorRight === p.right} onClick={() => set((x) => { x.colorLeft = p.left; x.colorRight = p.right; })} className={cx("flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs", w.colorLeft === p.left && w.colorRight === p.right ? "border-[var(--accent)] bg-[var(--panel-3)]" : "border-[var(--border)]")}>
                  <span className="h-3.5 w-3.5 rounded-full border border-black/40" style={{ background: `linear-gradient(90deg, ${p.left} 50%, ${p.right} 50%)` }} />
                  {p.label}
                </button>
              ))}
              <label className="flex items-center gap-1 text-xs">Gauche <input type="color" value={w.colorLeft} onChange={(e) => { const v = e.target.value; set((x) => { x.colorLeft = v; }); }} aria-label="Couleur gauche du filigrane" /></label>
              <label className="flex items-center gap-1 text-xs">Droite <input type="color" value={w.colorRight} onChange={(e) => { const v = e.target.value; set((x) => { x.colorRight = v; }); }} aria-label="Couleur droite du filigrane" /></label>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Opacité</span><Slider label="Opacité du filigrane" min={0.05} max={1} step={0.01} value={w.opacity} onChange={(v) => set((x) => { x.opacity = v; })} testId="wizard-wm-opacity" /><span className="w-10 text-right">{Math.round(w.opacity * 100)} %</span></label>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Taille</span><Slider label="Taille du filigrane" min={0.3} max={2} step={0.05} value={w.scale} onChange={(v) => set((x) => { x.scale = v; })} testId="wizard-wm-scale" /></label>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Horizontal</span><Slider label="Position horizontale du filigrane" min={-1} max={1} step={0.02} value={w.offsetX} onChange={(v) => set((x) => { x.offsetX = v; })} /></label>
          <label className="flex items-center gap-2 text-xs"><span className="w-20">Vertical</span><Slider label="Position verticale du filigrane" min={-1} max={1} step={0.02} value={w.offsetY} onChange={(v) => set((x) => { x.offsetY = v; })} /></label>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Étape 6 : collectionneur                                             */
/* ------------------------------------------------------------------ */

function CollectorStep({ state, update }: { state: WizardState; update: (f: (s: WizardState) => void) => void }) {
  const c = state.collector;
  const set = (k: "number" | "total" | "setCode" | "setName" | "language" | "year" | "note" | "artist" | "serial") => (e: { target: { value: string } }) => {
    const v = e.target.value;
    update((s) => { s.collector[k] = v; });
  };
  return (
    <div className="space-y-3">
      <Toggle label="Afficher les infos de collection en bas de la carte" checked={c.enabled} onChange={(v) => update((s) => { s.collector.enabled = v; })} testId="wizard-collector-enabled" />
      <div className="grid grid-cols-3 gap-2">
        <Field label="Numéro"><input className={input} data-testid="wizard-number" value={c.number} onChange={set("number")} maxLength={10} /></Field>
        <Field label="Sur un total de"><input className={input} data-testid="wizard-total" value={c.total} onChange={set("total")} maxLength={10} /></Field>
        <Field label="Rareté">
          <select className={input} value={c.rarity} onChange={(e) => { const r = e.target.value as (typeof RARITIES)[number]; update((s) => { s.collector.rarity = r; }); }} data-testid="wizard-collector-rarity">
            {RARITIES.map((r) => <option key={r} value={r}>{RARITY_LABELS[r]}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Code d'extension"><input className={input} data-testid="wizard-set-code" value={c.setCode} onChange={set("setCode")} maxLength={12} /></Field>
        <Field label="Langue"><input className={input} data-testid="wizard-language" value={c.language} onChange={set("language")} maxLength={5} /></Field>
        <Field label="Année"><input className={input} data-testid="wizard-year" value={c.year} onChange={set("year")} maxLength={10} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Artiste" hint="Affiché dans les infos (nouveau style)."><input className={input} data-testid="wizard-artist" value={c.artist} onChange={set("artist")} maxLength={80} /></Field>
        <Field label="Numéro de série (facultatif)" hint="Ex. 042/500, en pastille sur l'illustration."><input className={input} data-testid="wizard-serial" value={c.serial} onChange={set("serial")} maxLength={20} /></Field>
      </div>
      <Toggle label="Afficher la lettre de rareté (C, U, R, M)" checked={c.rarityLetter !== false} onChange={(v) => update((s) => { s.collector.rarityLetter = v; })} testId="wizard-rarity-letter" />
      <p className="text-[11px] text-[var(--muted)]">Pour ne rien écrire en bas de la carte : videz les champs (numéro, total, code, langue, année, mention) et la signature, décochez la lettre de rareté, ou décochez tout en haut « Afficher les infos de collection ».</p>
      <Toggle label="Nouveau style d'infos (rareté et numéro, puis code, langue et artiste)" checked={c.newStyle} onChange={(v) => update((s) => { s.collector.newStyle = v; })} testId="wizard-new-style" />
      <Field label="Nom de l'extension (facultatif)" hint="Devient le nom de la collection du projet."><input className={input} data-testid="wizard-set-name" value={c.setName} onChange={set("setName")} maxLength={120} /></Field>
      <Field label="Mention (facultatif)" hint="Ex. « Création personnelle », votre pseudo…"><input className={input} data-testid="wizard-note" value={c.note} onChange={set("note")} maxLength={120} /></Field>
      <Field label="Couleur du texte">
        <select className={input} value={c.textColor} onChange={(e) => { const v = e.target.value as typeof c.textColor; update((s) => { s.collector.textColor = v; }); }} data-testid="wizard-collector-color">
          <option value="auto">Automatique</option>
          <option value="light">Clair</option>
          <option value="dark">Foncé</option>
        </select>
      </Field>
      <Field label="Nom de la carte dans le projet" hint="Par défaut : le titre.">
        <input className={input} data-testid="wizard-card-name" value={state.cardName} placeholder={state.texts.title} onChange={(e) => { const v = e.target.value; update((s) => { s.cardName = v; }); }} maxLength={120} />
      </Field>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Fenêtre                                                              */
/* ------------------------------------------------------------------ */

export function CardWizardDialog() {
  const open = useWizard((s) => s.open);
  if (!open) return null;
  return <WizardInner />;
}

function WizardInner() {
  const initialFrame = useWizard((s) => s.initialFrame);
  const [state, setState] = useState<WizardState>(() => {
    const s = defaultWizardState();
    if (initialFrame) {
      s.frame = initialFrame;
      if (initialFrame.kind === "frame") s.texts.mana = "";
    }
    return s;
  });
  const [step, setStep] = useState(initialFrame ? 1 : 0);
  const [busy, setBusy] = useState(false);
  useIconSetLoader((icons) => setState((prev) => ({ ...prev, icons })));
  const aiStatus = useAi((s) => s.status);
  useEffect(() => {
    if (!aiStatus) void refreshAiStatus();
  }, [aiStatus]);
  // Copie sur deux niveaux : les données de cadre et d'images (volumineuses, immuables) restent partagées
  const update = (f: (s: WizardState) => void) => setState((prev) => {
    const next: WizardState = { ...prev, texts: { ...prev.texts }, textOptions: { ...prev.textOptions }, art: { ...prev.art }, symbol: { ...prev.symbol }, watermark: { ...prev.watermark }, collector: { ...prev.collector } };
    f(next);
    return next;
  });
  const addPossible = useMemo(() => canAddToCurrent(), []);
  const last = step === STEPS.length - 1;
  const finish = async (mode: "new" | "add") => {
    setBusy(true);
    try {
      await finishWizard(state, mode);
    } catch (e) {
      getState().toast(`Création impossible : ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Créateur de carte pas à pas"
      onClose={closeWizard}
      width={1180}
      footer={
        <>
          <Button onClick={closeWizard}>Annuler</Button>
          <Button disabled={step === 0} onClick={() => setStep((s) => s - 1)} data-testid="wizard-prev"><ChevronLeft size={14} /> Précédent</Button>
          {!last && <Button variant="primary" onClick={() => setStep((s) => s + 1)} data-testid="wizard-next">Suivant <ChevronRight size={14} /></Button>}
          {addPossible && <Button disabled={busy} onClick={() => void finish("add")} data-testid="wizard-add" title="Ajoute la carte à la collection ouverte">Ajouter au projet ouvert</Button>}
          <Button variant={last ? "primary" : "default"} disabled={busy} onClick={() => void finish("new")} data-testid="wizard-finish">{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Créer la carte</Button>
        </>
      }
    >
      <div data-testid="card-wizard">
        <ol className="mb-4 flex flex-wrap gap-1.5" aria-label="Étapes">
          {STEPS.map((s, i) => (
            <li key={s.id}>
              <button type="button" aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)} data-testid={`wizard-step-${s.id}`} className={cx("flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs", i === step ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]" : i < step ? "border-[var(--accent)] text-[var(--text)]" : "border-[var(--border)] text-[var(--muted)]")}>
                <span className="font-semibold">{i + 1}</span> {s.label}
              </button>
            </li>
          ))}
        </ol>
        <div className="grid gap-5 md:grid-cols-[1fr_340px]">
          <section aria-label={STEPS[step]!.label}>
            <h3 className="mb-2 text-sm font-semibold">Étape {step + 1} : {STEPS[step]!.label}</h3>
            {step === 0 && <FrameStep state={state} update={update} />}
            {step === 1 && <TextsStep state={state} update={update} />}
            {step === 2 && <ArtStep state={state} update={update} />}
            {step === 3 && <SymbolStep state={state} update={update} />}
            {step === 4 && <WatermarkStep state={state} update={update} />}
            {step === 5 && <CollectorStep state={state} update={update} />}
          </section>
          <Preview state={state} update={update} step={step} />
        </div>
      </div>
    </Dialog>
  );
}
