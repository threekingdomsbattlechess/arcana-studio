"use client";
import { useEffect, useRef, useState } from "react";
import { Pipette, Star } from "lucide-react";
import { hslToRgb, hsvToRgb, normalizeHex, parseHex, rgbToHsl, rgbToHsv, toCss, toHex, type HSVA } from "@/lib/color/color";
import { BUILTIN_PALETTES } from "@/lib/color/palettes";
import { useSettings } from "@/store/settings";
import { listItems } from "@/lib/library/store";

/** Palettes enregistrées dans la bibliothèque personnelle. */
function useLibraryPalettes() {
  const [palettes, setPalettes] = useState<{ id: string; name: string; colors: string[] }[]>([]);
  useEffect(() => {
    const load = () =>
      listItems()
        .then((items) => setPalettes(items.flatMap((i) => (i.payload.kind === "palette" ? [{ id: i.id, name: i.name, colors: i.payload.data.colors }] : []))))
        .catch(() => undefined);
    load();
    window.addEventListener("arcana:library-changed", load);
    return () => window.removeEventListener("arcana:library-changed", load);
  }, []);
  return palettes;
}
import { cx } from "../ui/primitives";

interface Props {
  value: string;
  /** final = fin d'un geste (pour l'historique) */
  onChange: (hex: string, final: boolean) => void;
  label: string;
  testId?: string;
}

const CHECKER = "repeating-conic-gradient(#ccc 0% 25%, #fff 0% 50%) 50% / 10px 10px";

export function ColorSwatch({ color, size = 22 }: { color: string; size?: number }) {
  return (
    <span className="relative inline-block shrink-0 overflow-hidden rounded border border-[var(--border)]" style={{ width: size, height: size, background: CHECKER }}>
      <span className="absolute inset-0" style={{ background: toCss(color) }} />
    </span>
  );
}

/** Sélecteur de couleur : TSV visuel, HEX, RVB, TSL, alpha, pipette, palettes, favoris. */
export function ColorPicker({ value, onChange, label, testId }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const toggle = () => {
    if (!open && btnRef.current) {
      // Position fixe : le panneau n'est jamais rogné par un conteneur défilant
      const r = btnRef.current.getBoundingClientRect();
      const W = 272, H = 470;
      const left = Math.max(8, Math.min(r.right - W, window.innerWidth - W - 8));
      const top = r.bottom + 4 + H > window.innerHeight ? Math.max(8, r.top - H - 4) : r.bottom + 4;
      setPos({ left, top });
    }
    setOpen(!open);
  };
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button ref={btnRef} type="button" aria-label={`${label} : ${value}`} aria-expanded={open} data-testid={testId} title={`${label} : ${value}`} className="flex h-7 items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--panel-2)] px-1 pr-2 hover:border-[var(--accent)]" onClick={toggle}>
        <ColorSwatch color={value} size={20} />
        <span className="font-mono text-[11px]">{value}</span>
      </button>
      {open && pos && (
        <div role="dialog" aria-label={label} className="fixed z-40 max-h-[calc(100vh-16px)] w-[272px] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--panel)] p-3 shadow-2xl" style={{ left: pos.left, top: pos.top }}>
          <ColorPanel value={value} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

export function ColorPanel({ value, onChange }: { value: string; onChange: (hex: string, final: boolean) => void }) {
  const settings = useSettings();
  const libraryPalettes = useLibraryPalettes();
  const rgba = parseHex(value) ?? { r: 0, g: 0, b: 0, a: 1 };
  // Teinte conservée localement (indéfinie pour les gris)
  const [hsv, setHsv] = useState<HSVA>(() => rgbToHsv(rgba));
  useEffect(() => {
    const cur = toHex(hsvToRgb(hsv));
    if (cur !== value) setHsv(rgbToHsv(parseHex(value) ?? rgba));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const [hexText, setHexText] = useState(value);
  useEffect(() => setHexText(value), [value]);

  const emit = (next: HSVA, final: boolean) => {
    setHsv(next);
    const hex = toHex(hsvToRgb(next));
    onChange(hex, final);
    if (final) settings.addRecentColor(hex);
  };
  const setHex = (hex: string, final = true) => {
    const n = normalizeHex(hex);
    if (!n) return;
    setHsv(rgbToHsv(parseHex(n)!));
    onChange(n, final);
    if (final) settings.addRecentColor(n);
  };

  const sv = useRef<HTMLDivElement>(null);
  const dragSV = (e: React.PointerEvent) => {
    const el = sv.current!;
    const move = (ev: PointerEvent, final: boolean) => {
      const r = el.getBoundingClientRect();
      const s = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
      const v = Math.min(1, Math.max(0, 1 - (ev.clientY - r.top) / r.height));
      emit({ ...hsvRef.current, s, v }, final);
    };
    move(e.nativeEvent, false);
    const mm = (ev: PointerEvent) => move(ev, false);
    const up = (ev: PointerEvent) => {
      move(ev, true);
      window.removeEventListener("pointermove", mm);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", mm);
    window.addEventListener("pointerup", up);
  };
  const hsvRef = useRef(hsv);
  hsvRef.current = hsv;

  const hueColor = toHex(hsvToRgb({ h: hsv.h, s: 1, v: 1, a: 1 }));
  const opaque = toHex({ ...hsvToRgb(hsv), a: 1 });
  const hsl = rgbToHsl(rgba);
  const hasEyeDropper = typeof window !== "undefined" && "EyeDropper" in window;
  const isFav = settings.favoriteColors.includes(value);

  return (
    <div className="space-y-2.5 text-xs">
      <div
        ref={sv}
        role="slider"
        aria-label="Saturation et luminosité"
        aria-valuenow={Math.round(hsv.s * 100)}
        tabIndex={0}
        onPointerDown={dragSV}
        className="relative h-36 cursor-crosshair touch-none rounded"
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hueColor})` }}
      >
        <span className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }} />
      </div>
      <input type="range" aria-label="Teinte" min={0} max={360} step={1} value={hsv.h} onChange={(e) => emit({ ...hsv, h: +e.target.value }, false)} onPointerUp={() => emit(hsvRef.current, true)} className="h-2.5 w-full cursor-pointer appearance-none rounded" style={{ background: "linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" }} />
      <input type="range" aria-label="Opacité de la couleur" min={0} max={1} step={0.01} value={hsv.a} onChange={(e) => emit({ ...hsv, a: +e.target.value }, false)} onPointerUp={() => emit(hsvRef.current, true)} className="h-2.5 w-full cursor-pointer appearance-none rounded" style={{ background: `linear-gradient(to right, transparent, ${opaque}), ${CHECKER}` }} />
      <div className="flex items-center gap-1.5">
        <ColorSwatch color={value} size={26} />
        <input aria-label="Code HEX" data-testid="color-hex" className="h-7 min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--panel-2)] px-2 font-mono" value={hexText} onChange={(e) => setHexText(e.target.value)} onBlur={() => setHex(hexText)} onKeyDown={(e) => e.key === "Enter" && setHex(hexText)} />
        <button type="button" title={hasEyeDropper ? "Pipette" : "Pipette indisponible dans ce navigateur"} aria-label="Pipette" disabled={!hasEyeDropper} className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border)] disabled:opacity-30" onClick={async () => {
          try {
            const ED = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
            const res = await new ED().open();
            setHex(res.sRGBHex);
          } catch {
            /* annulé */
          }
        }}>
          <Pipette size={14} />
        </button>
        <button type="button" title={isFav ? "Retirer des favoris" : "Ajouter aux favoris"} aria-label="Favori" className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border)]" onClick={() => settings.toggleFavoriteColor(value)}>
          <Star size={14} fill={isFav ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {(["r", "g", "b"] as const).map((k) => (
          <ChannelInput key={k} label={k.toUpperCase()} value={Math.round(rgba[k])} max={255} onCommit={(v) => setHex(toHex({ ...rgba, [k]: v }))} />
        ))}
        <ChannelInput label="A%" value={Math.round(rgba.a * 100)} max={100} onCommit={(v) => setHex(toHex({ ...rgba, a: v / 100 }))} />
        <ChannelInput label="T°" value={Math.round(hsl.h)} max={360} onCommit={(v) => setHex(toHex(hslToRgb({ ...hsl, h: v })))} />
        <ChannelInput label="S%" value={Math.round(hsl.s * 100)} max={100} onCommit={(v) => setHex(toHex(hslToRgb({ ...hsl, s: v / 100 })))} />
        <ChannelInput label="L%" value={Math.round(hsl.l * 100)} max={100} onCommit={(v) => setHex(toHex(hslToRgb({ ...hsl, l: v / 100 })))} />
        <button type="button" className="rounded border border-[var(--border)] text-[10px] hover:bg-[var(--panel-3)]" onClick={() => setHex(withoutAlpha(value, 0))} title="Rendre totalement transparent">
          Transp.
        </button>
      </div>
      {settings.favoriteColors.length > 0 && <SwatchRow title="Favoris" colors={settings.favoriteColors} onPick={setHex} />}
      {settings.recentColors.length > 0 && <SwatchRow title="Récentes" colors={settings.recentColors} onPick={setHex} />}
      <div className="scroll-thin max-h-40 space-y-2 overflow-y-auto">
        {[...libraryPalettes, ...BUILTIN_PALETTES].map((p) => (
          <SwatchRow key={p.id} title={p.name} colors={p.colors} onPick={setHex} />
        ))}
      </div>
    </div>
  );
}

function withoutAlpha(hex: string, a: number) {
  const c = parseHex(hex) ?? { r: 0, g: 0, b: 0, a: 1 };
  return toHex({ ...c, a });
}

function ChannelInput({ label, value, max, onCommit }: { label: string; value: number; max: number; onCommit: (v: number) => void }) {
  const [t, setT] = useState(String(value));
  useEffect(() => setT(String(value)), [value]);
  const commit = () => {
    const v = Math.min(max, Math.max(0, parseInt(t, 10)));
    if (Number.isFinite(v)) onCommit(v);
    else setT(String(value));
  };
  return (
    <label className="flex flex-col items-center gap-0.5 text-[10px] text-[var(--muted)]">
      <input aria-label={label} className="h-6 w-full rounded border border-[var(--border)] bg-[var(--panel-2)] text-center text-[11px] text-[var(--text)]" value={t} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
      {label}
    </label>
  );
}

function SwatchRow({ title, colors, onPick }: { title: string; colors: string[]; onPick: (c: string) => void }) {
  return (
    <div>
      <div className="mb-1 text-[10px] text-[var(--muted)]">{title}</div>
      <div className="flex flex-wrap gap-1">
        {colors.map((c, i) => (
          <button key={`${c}-${i}`} type="button" title={c} aria-label={`Couleur ${c}`} onClick={() => onPick(c)} className={cx("rounded hover:scale-110")}>
            <ColorSwatch color={c} size={18} />
          </button>
        ))}
      </div>
    </div>
  );
}
