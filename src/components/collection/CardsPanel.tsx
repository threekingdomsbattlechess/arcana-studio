"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, GitBranch, LayoutGrid, Plus, Trash2 } from "lucide-react";
import { rarityLabel } from "@/lib/collection/collection";
import { CARD_TYPES } from "@/lib/templates/cardTypes";
import { STYLES } from "@/lib/templates/styles";
import { useEditor, useProject } from "@/store/editor";
import { addCard, moveCard, removeCards } from "@/store/collection-actions";
import { cx, IconButton } from "../ui/primitives";
import { CardThumb } from "./CardThumb";

/** Liste des cartes du projet (panneau gauche, onglet « Cartes »). */
export function CardsPanel() {
  const project = useProject();
  const activeCardId = useEditor((s) => s.activeCardId);
  const setActiveCard = useEditor((s) => s.setActiveCard);
  const openDialog = useEditor((s) => s.openDialog);
  const [menu, setMenu] = useState(false);
  const [typeId, setTypeId] = useState("creature");
  const [styleId, setStyleId] = useState("fantasy");
  if (!project) return null;
  const cards = project.cards;
  const onKey = (e: React.KeyboardEvent, i: number) => {
    // Navigation clavier : flèches haut/bas pour changer de carte
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = cards[Math.max(0, Math.min(cards.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]!;
      setActiveCard(next.id);
      (document.querySelector(`[data-card-id="${next.id}"]`) as HTMLElement | null)?.focus();
    }
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="cards-panel">
      <div className="flex items-center gap-0.5 border-b border-[var(--border)] px-1 py-1">
        <span className="flex-1 px-1 text-[11px] text-[var(--muted)]" data-testid="cards-count" aria-live="polite">{cards.length} carte{cards.length > 1 ? "s" : ""}</span>
        <IconButton label="Ajouter une carte" active={menu} onClick={() => setMenu(!menu)} data-testid="card-add"><Plus size={14} /></IconButton>
        <IconButton label="Dupliquer la carte" onClick={() => addCard({ kind: "duplicate" })} data-testid="card-duplicate"><Copy size={14} /></IconButton>
        <IconButton label="Créer une variante de la carte" onClick={() => addCard({ kind: "variant" })} data-testid="card-variant"><GitBranch size={14} /></IconButton>
        <IconButton label="Collection (grille, tri, modification en série)" onClick={() => openDialog("collection")} data-testid="open-collection"><LayoutGrid size={14} /></IconButton>
      </div>
      {menu && (
        <div className="space-y-1 border-b border-[var(--border)] p-2 text-xs" data-testid="card-add-menu">
          <button type="button" className="w-full rounded px-2 py-1 text-left hover:bg-[var(--panel-3)]" onClick={() => { addCard({ kind: "blank" }); setMenu(false); }} data-testid="card-add-blank">Carte vierge (même format)</button>
          <div className="space-y-1 rounded border border-[var(--border)] p-1.5">
            <div className="text-[10px] text-[var(--muted)]">Depuis un modèle</div>
            <select aria-label="Type de carte" className="h-7 w-full rounded border border-[var(--border)] bg-[var(--panel-2)] px-1" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
              {CARD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <select aria-label="Style" className="h-7 w-full rounded border border-[var(--border)] bg-[var(--panel-2)] px-1" value={styleId} onChange={(e) => setStyleId(e.target.value)}>
              {STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button type="button" className="w-full rounded bg-[var(--accent)] px-2 py-1 text-[var(--accent-contrast)]" onClick={() => { addCard({ kind: "template", typeId, styleId }); setMenu(false); }} data-testid="card-add-template">Ajouter</button>
          </div>
        </div>
      )}
      <ul className="scroll-thin min-h-0 flex-1 space-y-1 overflow-y-auto p-1" aria-label="Cartes du projet">
        {cards.map((c, i) => (
          <li key={c.id} className={cx("group flex items-center gap-1 rounded-md p-1", c.id === activeCardId ? "bg-[var(--panel-3)] ring-1 ring-[var(--accent)]" : "hover:bg-[var(--panel-2)]")}>
            <button
              type="button"
              aria-current={c.id === activeCardId ? "true" : undefined}
              data-card-id={c.id}
              data-testid="card-item"
              onClick={() => setActiveCard(c.id)}
              onKeyDown={(e) => onKey(e, i)}
              className="flex min-w-0 flex-1 items-center gap-2 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <CardThumb card={c} width={40} className="checker shrink-0 rounded-sm border border-[var(--border)]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs" data-testid="card-item-name">{c.name || `Carte ${i + 1}`}</span>
                <span className="block truncate text-[10px] text-[var(--muted)]">{[c.metadata.number && `n° ${c.metadata.number}`, c.metadata.rarity && rarityLabel(c.metadata.rarity), c.metadata.variantOf && "variante", c.faces.length > 1 && "recto/verso"].filter(Boolean).join(" · ") || "—"}</span>
              </span>
            </button>
            <span className="flex flex-col opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
              <button type="button" aria-label={`Monter ${c.name}`} className="rounded p-0.5 hover:bg-[var(--panel-3)] disabled:opacity-30" disabled={i === 0} onClick={() => moveCard(c.id, -1)}><ArrowUp size={11} /></button>
              <button type="button" aria-label={`Descendre ${c.name}`} className="rounded p-0.5 hover:bg-[var(--panel-3)] disabled:opacity-30" disabled={i === cards.length - 1} onClick={() => moveCard(c.id, 1)}><ArrowDown size={11} /></button>
            </span>
            <button type="button" aria-label={`Supprimer ${c.name}`} className="rounded p-1 opacity-0 hover:bg-[var(--panel-3)] group-hover:opacity-100 group-focus-within:opacity-100 disabled:hidden" disabled={cards.length <= 1} onClick={() => removeCards([c.id])} data-testid="card-remove"><Trash2 size={12} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
