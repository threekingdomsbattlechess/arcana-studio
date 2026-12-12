"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Star, Copy, Trash2, Download, Pencil, History, FolderInput, Plus } from "lucide-react";
import { useEditor } from "@/store/editor";
import { useSettings } from "@/store/settings";
import * as lib from "@/lib/library/store";
import { KIND_LABELS, LIBRARY_KINDS, matchesQuery, parseItemFile, serializeItem, type LibraryItem, type LibraryKind } from "@/lib/library/types";
import { proposeLibraryItem } from "@/store/community-actions";
import { openWizard } from "@/store/wizard";
import { applyFrame, createCardFromLibraryFrame, applyPersonalTemplate, insertElement, insertImageItem, applyImageItemAsBackground, openFrameInEditor, saveImageToLibrary } from "@/store/library-actions";
import { downloadBlob, safeFilename } from "@/lib/export/raster";
import { getState } from "@/store/editor";
import { Dialog } from "../ui/Dialog";
import { Button, cx, IconButton } from "../ui/primitives";
import { ColorSwatch } from "../color/ColorPicker";

/** Bibliothèque personnelle (privée, stockée dans ce navigateur). */
export function LibraryDialog({ onClose }: { onClose: () => void }) {
  const hasProject = useEditor((s) => !!s.history);
  const selected = useEditor((s) => s.selectedIds.length);
  const openDialog = useEditor((s) => s.openDialog);
  const setSettings = useSettings((s) => s.set);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [kind, setKind] = useState<LibraryKind>("frame");
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [editing, setEditing] = useState<LibraryItem | null>(null);
  const [versionsOf, setVersionsOf] = useState<LibraryItem | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => lib.listItems().then(setItems).catch(() => setItems([])), []);
  useEffect(() => void refresh(), [refresh]);

  const ofKind = items.filter((i) => i.payload.kind === kind);
  const folders = useMemo(() => [...new Set(ofKind.map((i) => i.folder).filter(Boolean))].sort(), [ofKind]);
  const visible = ofKind.filter((i) => matchesQuery(i, query) && (!folder || i.folder === folder) && (!favOnly || i.favorite));

  const doImport = async (files: File[]) => {
    for (const f of files) {
      try {
        if (/\.json$/i.test(f.name)) {
          const { name, tags, payload } = parseItemFile(await f.text());
          await lib.createItem({ name, tags, payload });
          getState().toast(`« ${name} » importé dans la bibliothèque`, "success");
          setKind(payload.kind);
        } else {
          await saveImageToLibrary(f);
          setKind("image");
        }
      } catch (e) {
        getState().toast(e instanceof Error ? e.message : String(e), "error");
      }
    }
    void refresh();
  };

  const use = async (item: LibraryItem) => {
    switch (item.payload.kind) {
      case "frame": if (await applyFrame(item)) onClose(); break;
      case "template": await applyPersonalTemplate(item); onClose(); break;
      case "element": await insertElement(item); onClose(); break;
      case "image": await insertImageItem(item); onClose(); break;
      case "palette": setSettings({ favoriteColors: item.payload.data.colors }); getState().toast("Palette chargée dans vos couleurs favorites", "success"); break;
    }
  };

  return (
    <Dialog title="Ma bibliothèque" onClose={onClose} width={1000} footer={<>
      <Button onClick={() => importRef.current?.click()} data-testid="library-import">Importer…</Button>
      <input ref={importRef} type="file" hidden multiple accept=".json,.png,.jpg,.jpeg,.webp,.svg" data-testid="library-import-input" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void doImport(f); }} />
      <Button onClick={onClose}>Fermer</Button>
    </>}>
      <div className="flex gap-4">
        <nav className="w-44 shrink-0 space-y-0.5" aria-label="Catégories">
          {LIBRARY_KINDS.map((k) => (
            <button key={k} type="button" data-testid={`library-tab-${k}`} aria-current={k === kind} onClick={() => { setKind(k); setFolder(""); }} className={cx("flex w-full justify-between rounded px-2 py-1.5 text-left text-xs", k === kind ? "bg-[var(--accent)] text-[var(--accent-contrast)]" : "hover:bg-[var(--panel-3)]")}>
              {KIND_LABELS[k]} <span className="opacity-70">{items.filter((i) => i.payload.kind === k).length}</span>
            </button>
          ))}
          <div className="pt-3 text-[11px] font-semibold text-[var(--muted)] uppercase">Ajouter</div>
          {hasProject && (
            <>
              <AddButton testId="lib-add-frame" onClick={() => openDialog("saveFrame")}>Cadre (sélection ou éditeur de cadres)</AddButton>
              <AddButton onClick={() => openDialog("saveTemplate")}>Carte actuelle comme modèle</AddButton>
              <AddButton disabled={!selected} onClick={() => openDialog("saveElement")}>Sélection comme élément</AddButton>
            </>
          )}
          <AddButton onClick={() => openDialog("savePalette")}>Palette (couleurs favorites)</AddButton>
          <AddButton onClick={() => importRef.current?.click()}>Image ou fichier de ressource</AddButton>
          <p className="pt-3 text-[10px] leading-snug text-[var(--muted)]">Vos ressources sont privées et restent dans ce navigateur. Un cadre n’est partagé que si vous cliquez sur « Proposer ».</p>
        </nav>
        <div className="min-w-0 flex-1">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input aria-label="Rechercher dans la bibliothèque" data-testid="library-search" placeholder="Rechercher (nom, étiquette, dossier)…" value={query} onChange={(e) => setQuery(e.target.value)} className="h-8 min-w-48 flex-1 rounded border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs" />
            <select aria-label="Dossier" value={folder} onChange={(e) => setFolder(e.target.value)} className="h-8 rounded border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs">
              <option value="">Tous les dossiers</option>
              {folders.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} className="accent-[var(--accent)]" /> Favoris</label>
          </div>
          {visible.length === 0 && <p className="py-8 text-center text-xs text-[var(--muted)]">Aucune ressource ici pour l&apos;instant.</p>}
          <ul className="grid grid-cols-3 gap-3" data-testid="library-items">
            {visible.map((item) => (
              <li key={item.id} className="flex flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--panel-2)]" data-testid={`library-item-${item.name}`}>
                <div className="flex h-36 items-center justify-center" style={{ background: "repeating-conic-gradient(#3a3a46 0% 25%, #2c2c36 0% 50%) 50% / 14px 14px" }}>
                  {item.payload.kind === "palette" ? (
                    <div className="flex flex-wrap justify-center gap-1 p-2">{item.payload.data.colors.map((c, i) => <ColorSwatch key={i} color={c} size={20} />)}</div>
                  ) : item.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.thumbnail} alt="" className="max-h-32 max-w-full object-contain" />
                  ) : (
                    <span className="text-[11px] text-[var(--muted)]">Pas d&apos;aperçu</span>
                  )}
                </div>
                <div className="space-y-1 p-2">
                  <div className="flex items-center gap-1">
                    <span className="min-w-0 flex-1 truncate text-xs font-medium" title={item.name}>{item.name}</span>
                    <IconButton label={item.favorite ? "Retirer des favoris" : "Ajouter aux favoris"} active={item.favorite} onClick={async () => { await lib.updateMeta(item.id, { favorite: !item.favorite }); void refresh(); }}><Star size={13} /></IconButton>
                  </div>
                  <div className="truncate text-[10px] text-[var(--muted)]">
                    {item.folder && <>📁 {item.folder} · </>}
                    {item.tags.length ? item.tags.map((t) => `#${t}`).join(" ") : "sans étiquette"}
                  </div>
                  {item.payload.kind === "frame" && item.payload.data.originName && <div className="truncate text-[10px] text-[var(--muted)]">Variante de « {item.payload.data.originName} »</div>}
                  <div className="flex flex-wrap items-center gap-0.5 pt-1">
                    {(hasProject || item.payload.kind === "template" || item.payload.kind === "palette") && (
                      <Button size="sm" variant="primary" onClick={() => void use(item)} data-testid="library-use">
                        {item.payload.kind === "frame" ? "Utiliser ce cadre" : item.payload.kind === "template" ? "Nouveau projet" : item.payload.kind === "palette" ? "Charger" : "Insérer"}
                      </Button>
                    )}
                    {item.payload.kind === "image" && hasProject && (
                      <Button size="sm" onClick={async () => { await applyImageItemAsBackground(item); onClose(); }} title="Couvre toute la carte, sous les zones et les textes" data-testid="library-use-background">Comme fond</Button>
                    )}
                    {item.payload.kind === "frame" && (
                      <>
                        <Button size="sm" onClick={async () => { await createCardFromLibraryFrame(item); onClose(); }} title="Nouvelle carte : fenêtre d'illustration prête sous le cadre, textes placés dans ses zones" data-testid="library-card-from-frame">Créer une carte</Button>
                        <Button size="sm" onClick={() => { if (item.payload.kind !== "frame") return; onClose(); openWizard({ kind: "frame", origin: "library", name: item.name, payload: item.payload.data }); }} title="Créateur de carte en 5 étapes avec ce cadre" data-testid="library-wizard">Pas à pas</Button>
                        <Button size="sm" onClick={async () => { await openFrameInEditor(item); onClose(); }} data-testid="library-edit-frame">Modifier</Button>
                        <Button size="sm" onClick={async () => { await openFrameInEditor(item, true); onClose(); }} title="Crée une nouvelle ressource qui conserve la référence au cadre d'origine">Variante</Button>
                        <Button size="sm" onClick={() => { onClose(); proposeLibraryItem(item); }} title="Proposer mon cadre à la communauté" data-testid="library-propose">Proposer</Button>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5">
                    <IconButton label="Renommer, dossier et étiquettes" onClick={() => setEditing(item)}><Pencil size={13} /></IconButton>
                    <IconButton label="Dupliquer" onClick={async () => { await lib.duplicateItem(item.id); void refresh(); }}><Copy size={13} /></IconButton>
                    <IconButton label="Exporter (fichier .json)" onClick={() => downloadBlob(new Blob([serializeItem(item)], { type: "application/json" }), `${safeFilename(item.name)}.arcana-${item.payload.kind}.json`)} data-testid="library-export"><Download size={13} /></IconButton>
                    <IconButton label={`Versions (${item.history.length})`} disabled={!item.history.length} onClick={() => setVersionsOf(item)}><History size={13} /></IconButton>
                    {confirm === item.id ? (
                      <span className="ml-auto flex items-center gap-1 text-[10px]">Supprimer ?
                        <Button size="sm" variant="danger" onClick={async () => { await lib.deleteItem(item.id); setConfirm(null); void refresh(); }}>Oui</Button>
                        <Button size="sm" onClick={() => setConfirm(null)}>Non</Button>
                      </span>
                    ) : (
                      <IconButton label="Supprimer" className="ml-auto" onClick={() => setConfirm(item.id)}><Trash2 size={13} /></IconButton>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {editing && <EditMeta item={editing} folders={folders} onClose={() => { setEditing(null); void refresh(); }} />}
      {versionsOf && <Versions item={versionsOf} onClose={() => { setVersionsOf(null); void refresh(); }} />}
    </Dialog>
  );
}

function AddButton({ children, onClick, disabled, testId }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; testId?: string }) {
  return (
    <button type="button" disabled={disabled} data-testid={testId} onClick={onClick} className="flex w-full items-start gap-1 rounded px-2 py-1 text-left text-[11px] text-[var(--accent)] hover:bg-[var(--panel-3)] disabled:opacity-40">
      <Plus size={12} className="mt-0.5 shrink-0" /> {children}
    </button>
  );
}

function EditMeta({ item, folders, onClose }: { item: LibraryItem; folders: string[]; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [folder, setFolder] = useState(item.folder);
  const [tags, setTags] = useState(item.tags.join(", "));
  return (
    <Dialog title="Modifier la ressource" onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" data-testid="meta-save" onClick={async () => {
      await lib.updateMeta(item.id, { name: name.trim() || item.name, folder: folder.trim().slice(0, 80), tags: tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 30) });
      onClose();
    }}>Enregistrer</Button></>}>
      <div className="space-y-2 text-xs">
        <label className="block">Nom<input aria-label="Nom" className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--panel-2)] px-2" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block"><span className="flex items-center gap-1"><FolderInput size={12} /> Dossier</span>
          <input aria-label="Dossier de la ressource" list="lib-folders" className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--panel-2)] px-2" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="ex. Japon" />
          <datalist id="lib-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
        </label>
        <label className="block">Étiquettes (séparées par des virgules)<input aria-label="Étiquettes" className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--panel-2)] px-2" value={tags} onChange={(e) => setTags(e.target.value)} /></label>
      </div>
    </Dialog>
  );
}

function Versions({ item, onClose }: { item: LibraryItem; onClose: () => void }) {
  return (
    <Dialog title={`Versions de « ${item.name} »`} onClose={onClose} footer={<Button onClick={onClose}>Fermer</Button>}>
      <p className="mb-2 text-[11px] text-[var(--muted)]">Restaurer une version la remet en contenu actuel ; le contenu actuel devient à son tour une version.</p>
      <ul className="divide-y divide-[var(--border)]">
        {item.history.map((v, i) => (
          <li key={i} className="flex items-center gap-2 py-2 text-xs">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {v.thumbnail && <img src={v.thumbnail} alt="" className="h-12 rounded" />}
            <span className="flex-1">{new Date(v.savedAt).toLocaleString("fr-FR")}</span>
            <Button size="sm" onClick={async () => { await lib.restoreItemVersion(item.id, i); onClose(); }}>Restaurer</Button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
