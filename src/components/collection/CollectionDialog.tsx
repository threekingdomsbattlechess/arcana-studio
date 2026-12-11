"use client";
import { useMemo, useState } from "react";
import { cardColors, COLOR_GROUP_LABELS, COLOR_GROUPS, collectionStats, COLORS, colorGroup, filterCards, rarityLabel, RARITIES, sortCards, typeLabel, type SortKey } from "@/lib/collection/collection";
import { CARD_TYPES } from "@/lib/templates/cardTypes";
import type { Paint } from "@/lib/document/types";
import { useEditor, useProject } from "@/store/editor";
import { duplicateCards, removeCards, renameCard, renumber, setCardsBackground, setCardsMetadata, setCollection } from "@/store/collection-actions";
import { Dialog } from "../ui/Dialog";
import { Button, cx } from "../ui/primitives";
import { CardThumb } from "./CardThumb";

const field = "h-7 rounded border border-[var(--border)] bg-[var(--panel-2)] px-1.5 text-xs";

/** Vue « collection » : grille de miniatures, tri, filtres, sélection multiple et modification en série. */
export function CollectionDialog({ onClose }: { onClose: () => void }) {
  const project = useProject();
  const activeCardId = useEditor((s) => s.activeCardId);
  const [sort, setSort] = useState<SortKey>("order");
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const [q, setQ] = useState("");
  const [fType, setFType] = useState("");
  const [fColor, setFColor] = useState("");
  const [fRarity, setFRarity] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [start, setStart] = useState(1);
  const [bg, setBg] = useState("#FFFFFF");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const cards = useMemo(() => project?.cards ?? [], [project]);
  const shown = useMemo(() => sortCards(filterCards(cards, { q, type: fType, color: fColor, rarity: fRarity }), sort, dir), [cards, q, fType, fColor, fRarity, sort, dir]);
  const stats = useMemo(() => collectionStats(cards), [cards]);
  if (!project) return null;

  // La sélection ne garde que les cartes encore présentes
  const sel = selected.filter((id) => cards.some((c) => c.id === id));
  const selSet = new Set(sel);
  const toggle = (id: string) => setSelected(selSet.has(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const allShownSelected = shown.length > 0 && shown.every((c) => selSet.has(c.id));
  const selInOrder = shown.filter((c) => selSet.has(c.id)).map((c) => c.id);
  const none = sel.length === 0;
  const batch = (patch: Record<string, string | null>, label: string) => setCardsMetadata(sel, patch, label);
  const col = project.collection;

  return (
    <Dialog title="Collection" onClose={onClose} width={1040} footer={<Button onClick={onClose}>Fermer</Button>}>
      <div className="space-y-3" data-testid="collection-dialog">
        <fieldset className="grid grid-cols-[1fr_8rem] gap-2 rounded-lg border border-[var(--border)] p-2">
          <legend className="px-1 text-[11px] text-[var(--muted)]">Extension / collection</legend>
          <label className="text-xs">Nom
            <input className={cx(field, "mt-0.5 w-full")} data-testid="collection-name" key={`n-${col.name}`} defaultValue={col.name} maxLength={200} onBlur={(e) => e.target.value !== col.name && setCollection({ name: e.target.value })} />
          </label>
          <label className="text-xs">Code
            <input className={cx(field, "mt-0.5 w-full uppercase")} data-testid="collection-code" key={`c-${col.code}`} defaultValue={col.code} maxLength={12} onBlur={(e) => e.target.value.toUpperCase() !== col.code && setCollection({ code: e.target.value.toUpperCase() })} />
          </label>
          <label className="col-span-2 text-xs">Description
            <textarea className={cx(field, "mt-0.5 h-12 w-full py-1")} data-testid="collection-description" key={`d-${col.description}`} defaultValue={col.description} maxLength={2000} onBlur={(e) => e.target.value !== col.description && setCollection({ description: e.target.value })} />
          </label>
        </fieldset>

        <p className="text-[11px] text-[var(--muted)]" data-testid="collection-stats">
          {stats.total} carte{stats.total > 1 ? "s" : ""} · {RARITIES.filter((r) => stats.byRarity[r.id]).map((r) => `${stats.byRarity[r.id]} ${r.label.toLowerCase()}`).join(", ") || "aucune rareté renseignée"} · {COLOR_GROUPS.filter((g) => stats.byColor[g]).map((g) => `${stats.byColor[g]} ${COLOR_GROUP_LABELS[g].toLowerCase()}`).join(", ")}
        </p>

        <div className="flex flex-wrap items-end gap-2" role="search">
          <input className={cx(field, "w-44")} placeholder="Rechercher (nom, numéro)" aria-label="Rechercher une carte" value={q} onChange={(e) => setQ(e.target.value)} data-testid="collection-search" />
          <select className={field} aria-label="Filtrer par type" value={fType} onChange={(e) => setFType(e.target.value)} data-testid="collection-filter-type">
            <option value="">Tous les types</option>
            {CARD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select className={field} aria-label="Filtrer par couleur" value={fColor} onChange={(e) => setFColor(e.target.value)} data-testid="collection-filter-color">
            <option value="">Toutes les couleurs</option>
            {COLOR_GROUPS.map((g) => <option key={g} value={g}>{COLOR_GROUP_LABELS[g]}</option>)}
          </select>
          <select className={field} aria-label="Filtrer par rareté" value={fRarity} onChange={(e) => setFRarity(e.target.value)} data-testid="collection-filter-rarity">
            <option value="">Toutes les raretés</option>
            {RARITIES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          <span className="ml-auto text-xs text-[var(--muted)]">Trier par</span>
          <select className={field} aria-label="Trier par" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} data-testid="collection-sort">
            <option value="order">Ordre du projet</option>
            <option value="number">Numéro</option>
            <option value="name">Nom</option>
            <option value="type">Type</option>
            <option value="color">Couleur</option>
            <option value="rarity">Rareté</option>
          </select>
          <Button size="sm" onClick={() => setDir(dir === "asc" ? "desc" : "asc")} aria-label={dir === "asc" ? "Ordre croissant (cliquer pour décroissant)" : "Ordre décroissant (cliquer pour croissant)"} data-testid="collection-dir">{dir === "asc" ? "↑" : "↓"}</Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-2 text-xs" aria-label="Actions sur la sélection" role="toolbar">
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={allShownSelected} onChange={() => setSelected(allShownSelected ? sel.filter((id) => !shown.some((c) => c.id === id)) : [...new Set([...sel, ...shown.map((c) => c.id)])])} data-testid="collection-select-all" />
            Tout sélectionner
          </label>
          <span data-testid="collection-selected-count" className="text-[var(--muted)]">{sel.length} sélectionnée{sel.length > 1 ? "s" : ""}</span>
          <select className={field} aria-label="Rareté des cartes sélectionnées" disabled={none} value="" onChange={(e) => e.target.value && batch({ rarity: e.target.value === "-" ? null : e.target.value }, "Rareté de plusieurs cartes")} data-testid="batch-rarity">
            <option value="">Rareté…</option>
            {RARITIES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            <option value="-">(retirer)</option>
          </select>
          <select className={field} aria-label="Type des cartes sélectionnées" disabled={none} value="" onChange={(e) => e.target.value && batch({ cardType: e.target.value === "-" ? null : e.target.value }, "Type de plusieurs cartes")} data-testid="batch-type">
            <option value="">Type…</option>
            {CARD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value="-">(retirer)</option>
          </select>
          <select className={field} aria-label="Couleur des cartes sélectionnées" disabled={none} value="" onChange={(e) => e.target.value && batch({ colors: e.target.value === "auto" ? null : e.target.value === "C" ? "" : e.target.value }, "Couleurs de plusieurs cartes")} data-testid="batch-colors">
            <option value="">Couleur…</option>
            {COLORS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            <option value="C">Incolore</option>
            <option value="auto">Automatique (coût de mana)</option>
          </select>
          <span className="flex items-center gap-1">
            <input type="number" className={cx(field, "w-14")} min={0} max={9999} value={start} onChange={(e) => setStart(Math.max(0, Math.min(9999, parseInt(e.target.value, 10) || 0)))} aria-label="Premier numéro" data-testid="batch-renumber-start" />
            <Button size="sm" disabled={none} onClick={() => renumber(selInOrder, start)} data-testid="batch-renumber" title="Numérote les cartes sélectionnées dans l'ordre affiché">Numéroter</Button>
          </span>
          <span className="flex items-center gap-1">
            <input type="color" value={bg} onChange={(e) => setBg(e.target.value.toUpperCase())} aria-label="Couleur de fond à appliquer" className="h-7 w-8 rounded border border-[var(--border)] bg-transparent" />
            <Button size="sm" disabled={none} onClick={() => setCardsBackground(sel, { kind: "solid", color: bg } satisfies Paint)} data-testid="batch-background">Fond</Button>
          </span>
          <Button size="sm" disabled={none} onClick={() => duplicateCards(selInOrder)} data-testid="batch-duplicate">Dupliquer</Button>
          <Button size="sm" disabled={none} onClick={() => duplicateCards(selInOrder, true)} data-testid="batch-variant">Variantes</Button>
          <Button size="sm" disabled={none} onClick={() => useEditor.getState().exportCards(selInOrder)} data-testid="batch-export">Exporter…</Button>
          {confirmDelete ? (
            <span className="flex items-center gap-1" role="alert">
              Supprimer {sel.length} carte(s) ?
              <Button size="sm" variant="danger" onClick={() => { removeCards(sel); setSelected([]); setConfirmDelete(false); }} data-testid="batch-delete-confirm">Oui</Button>
              <Button size="sm" onClick={() => setConfirmDelete(false)}>Non</Button>
            </span>
          ) : (
            <Button size="sm" disabled={none || sel.length >= cards.length} title={sel.length >= cards.length ? "Un projet garde au moins une carte" : undefined} onClick={() => setConfirmDelete(true)} data-testid="batch-delete">Supprimer</Button>
          )}
        </div>

        {shown.length === 0 && <p className="py-6 text-center text-xs text-[var(--muted)]">Aucune carte ne correspond aux filtres.</p>}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3" aria-label="Cartes de la collection" data-testid="collection-grid">
          {shown.map((c) => {
            const colors = cardColors(c);
            return (
              <li key={c.id} data-testid="collection-card" data-card-id={c.id} className={cx("rounded-lg border p-1.5", selSet.has(c.id) ? "border-[var(--accent)] bg-[var(--panel-3)]" : "border-[var(--border)]")}>
                <div className="mb-1 flex items-center gap-1">
                  <input type="checkbox" checked={selSet.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Sélectionner ${c.name}`} data-testid="collection-card-check" />
                  <span className="text-[11px] text-[var(--muted)]" data-testid="collection-card-number">{c.metadata.number ? `n° ${c.metadata.number}` : "—"}</span>
                  {c.id === activeCardId && <span className="ml-auto rounded bg-[var(--accent)] px-1 text-[10px] text-[var(--accent-contrast)]">active</span>}
                </div>
                <button type="button" className="block w-full rounded outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]" onClick={() => { useEditor.getState().setActiveCard(c.id); onClose(); }} aria-label={`Ouvrir ${c.name} dans l'éditeur`} data-testid="collection-card-open">
                  <CardThumb card={c} width={136} className="checker mx-auto rounded-sm border border-[var(--border)]" />
                </button>
                <input className="mt-1 w-full rounded border border-transparent bg-transparent px-1 text-xs hover:border-[var(--border)] focus:border-[var(--accent)]" defaultValue={c.name} key={c.name} aria-label={`Nom de la carte ${c.name}`} maxLength={200} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && renameCard(c.id, e.target.value.trim())} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} data-testid="collection-card-name" />
                <div className="px-1 text-[10px] leading-tight text-[var(--muted)]" data-testid="collection-card-meta">
                  {[c.metadata.cardType && typeLabel(c.metadata.cardType), c.metadata.rarity && rarityLabel(c.metadata.rarity), colors || COLOR_GROUP_LABELS[colorGroup(colors)], c.metadata.variantOf && "variante"].filter(Boolean).join(" · ")}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}
