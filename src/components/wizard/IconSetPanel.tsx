"use client";
/**
 * Jeu d'icônes personnel : l'utilisateur importe ses propres icônes (ZIP ou fichiers),
 * reconnues d'après leur nom (W.svg, mana_u.png, tap.png, {2}.png…). Elles remplacent les
 * pastilles du coût de mana et s'affichent dans les textes à la place de « {W} », « {T} »…
 */
import { useEffect, useRef, useState } from "react";
import { Shapes, Trash2, Upload, X } from "lucide-react";
import { Button, Toggle, cx } from "../ui/primitives";
import { ACCEPT_ATTR, MAX_IMAGE_BYTES } from "@/lib/assets/import";
import { KNOWN_CODES, codeFromFileName, normalizeSymbolCode } from "@/lib/iconset/codes";
import * as iconStore from "@/lib/iconset/store";
import type { WizardIcons, WizardState } from "@/lib/wizard/build";
import { wizardImageFromFile } from "@/store/wizard";
import { filesFromZip } from "./zipFiles";

const MAX_ICONS = 200;

function toWizardIcons(all: Record<string, iconStore.StoredIcon>, enabled: boolean): WizardIcons {
  return { enabled, set: Object.fromEntries(Object.values(all).map((i) => [i.code, { assetId: i.assetId, dataUrl: i.dataUrl, meta: i.meta }])) };
}

/** Charge le jeu d'icônes enregistré à l'ouverture du créateur. */
export function useIconSetLoader(apply: (icons: WizardIcons) => void) {
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    let alive = true;
    void iconStore.listIcons().then((all) => {
      if (alive && Object.keys(all).length) applyRef.current(toWizardIcons(all, true));
    }).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
}

const sortCodes = (a: string, b: string) => {
  const ia = KNOWN_CODES.indexOf(a), ib = KNOWN_CODES.indexOf(b);
  return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b);
};

export function IconSetPanel({ state, update }: { state: WizardState; update: (f: (s: WizardState) => void) => void }) {
  const icons = state.icons ?? { enabled: true, set: {} };
  const codes = Object.keys(icons.set).sort(sortCodes);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unknown, setUnknown] = useState<File[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = async (enabled = icons.enabled) => {
    const all = await iconStore.listIcons();
    update((s) => { s.icons = toWizardIcons(all, enabled); });
  };

  const addFile = async (file: File, code: string) => {
    const img = await wizardImageFromFile(file);
    await iconStore.putIcon({ code, assetId: img.assetId, dataUrl: img.dataUrl, meta: img.meta });
  };

  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    try {
      const files: File[] = [];
      for (const f of Array.from(list)) {
        if (/\.zip$/i.test(f.name) || f.type === "application/zip" || f.type === "application/x-zip-compressed") files.push(...(await filesFromZip(f, MAX_ICONS, "icônes")));
        else files.push(f);
      }
      const rejected: File[] = [];
      let added = 0;
      for (const f of files.slice(0, MAX_ICONS)) {
        if (f.size > MAX_IMAGE_BYTES) continue;
        const code = codeFromFileName(f.name);
        if (!code) {
          rejected.push(f);
          continue;
        }
        await addFile(f, code);
        added++;
      }
      setUnknown(rejected);
      if (!added && !rejected.length) setError("Aucune image utilisable (PNG, WebP, JPEG ou SVG).");
      await reload(true);
      setOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const assign = async (file: File, raw: string) => {
    const code = normalizeSymbolCode(raw);
    if (!code) {
      setError(`« ${raw} » n'est pas un code reconnu (ex. W, 2, T, W/U).`);
      return;
    }
    setError(null);
    await addFile(file, code);
    setUnknown((u) => u.filter((f) => f !== file));
    await reload();
  };

  const remove = async (code: string) => {
    await iconStore.removeIcon(code);
    await reload();
  };

  const clearAll = async () => {
    await iconStore.clearIcons();
    setUnknown([]);
    await reload();
  };

  return (
    <div className="space-y-2 rounded-lg border border-[var(--border)] p-2.5" data-testid="wizard-icons">
      <button type="button" className="flex w-full items-center gap-1.5 text-left text-xs font-medium" onClick={() => setOpen((o) => !o)} data-testid="wizard-icons-toggle">
        <Shapes size={13} className="text-[var(--accent)]" /> Mon jeu d'icônes
        <span className="ml-auto text-[11px] font-normal text-[var(--text-muted)]">{codes.length ? `${codes.length} icône${codes.length > 1 ? "s" : ""}` : "aucune"}</span>
      </button>
      {open && (
        <div className="space-y-2">
          <p className="text-[11px] text-[var(--text-muted)]">
            Importez vos propres icônes (ZIP ou images), nommées d'après leur symbole : <code>W.svg</code>, <code>mana_u.png</code>, <code>2.png</code>, <code>tap.png</code>, <code>W-U.png</code>… Elles remplacent les pastilles du coût et s'affichent à la place de <code>{"{W}"}</code>, <code>{"{T}"}</code> dans les textes. Elles restent dans ce navigateur, rien n'est publié.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" multiple accept={`${ACCEPT_ATTR},.zip,application/zip`} className="hidden" onChange={(e) => void onFiles(e.target.files)} data-testid="wizard-icons-file" />
            <Button size="sm" disabled={busy} onClick={() => fileRef.current?.click()}><Upload size={13} /> Importer des icônes</Button>
            {codes.length > 0 && <Button size="sm" onClick={() => void clearAll()} data-testid="wizard-icons-clear"><Trash2 size={13} /> Tout retirer</Button>}
            {codes.length > 0 && <Toggle label="Utiliser mes icônes" checked={icons.enabled} onChange={(v) => update((s) => { s.icons = { ...icons, enabled: v }; })} testId="wizard-icons-enabled" />}
          </div>
          {codes.length > 0 && (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(3.2rem,1fr))] gap-1.5">
              {codes.map((c) => (
                <div key={c} className="group relative flex flex-col items-center rounded border border-[var(--border)] p-1" data-testid={`wizard-icon-${c}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={icons.set[c]!.dataUrl} alt={`Icône ${c}`} className="h-7 w-7 object-contain" />
                  <span className="text-[10px]">{`{${c}}`}</span>
                  <button type="button" aria-label={`Retirer l'icône ${c}`} className="absolute right-0 top-0 hidden rounded bg-[var(--surface)] group-hover:block" onClick={() => void remove(c)}><X size={11} /></button>
                </div>
              ))}
            </div>
          )}
          {unknown.length > 0 && (
            <div className="space-y-1" data-testid="wizard-icons-unknown">
              <p className="text-[11px] font-medium">Fichiers non reconnus : indiquez leur symbole.</p>
              {unknown.map((f) => (
                <UnknownRow key={f.name} file={f} onAssign={(code) => void assign(f, code)} />
              ))}
            </div>
          )}
          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
        </div>
      )}
    </div>
  );
}

function UnknownRow({ file, onAssign }: { file: File; onAssign: (code: string) => void }) {
  const [code, setCode] = useState("");
  return (
    <form className="flex items-center gap-1.5 text-[11px]" onSubmit={(e) => { e.preventDefault(); if (code.trim()) onAssign(code); }}>
      <span className="min-w-0 flex-1 truncate">{file.name}</span>
      <input className={cx("w-16 rounded border border-[var(--border)] bg-transparent px-1 py-0.5")} placeholder="ex. W" value={code} onChange={(e) => setCode(e.target.value)} aria-label={`Symbole de ${file.name}`} />
      <Button size="sm" type="submit">Ajouter</Button>
    </form>
  );
}
