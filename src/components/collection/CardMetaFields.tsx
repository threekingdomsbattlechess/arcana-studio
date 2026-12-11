"use client";
import { cardColors, COLORS, RARITIES } from "@/lib/collection/collection";
import type { Card } from "@/lib/document/types";
import { CARD_TYPES } from "@/lib/templates/cardTypes";
import { setCardsMetadata } from "@/store/collection-actions";
import { Row, TextField } from "../ui/primitives";

const sel = "h-7 w-full rounded border border-[var(--border)] bg-[var(--panel-2)] px-1 text-xs";

/** Métadonnées de collection d'une carte : numéro, rareté, type, couleurs. */
export function CardMetaFields({ card }: { card: Card }) {
  const m = card.metadata;
  const set = (patch: Record<string, string | null>, label: string) => setCardsMetadata([card.id], patch, label);
  const auto = m.colors === undefined;
  const colors = cardColors(card);
  const toggleColor = (id: string) => {
    const next = COLORS.map((c) => c.id).filter((c) => (c === id ? !colors.includes(c) : colors.includes(c))).join("");
    set({ colors: next }, "Couleurs de la carte");
  };
  return (
    <div className="space-y-2" data-testid="card-meta">
      <Row label="Numéro">
        <TextField label="Numéro de collection" testId="card-meta-number" value={m.number ?? ""} placeholder="ex. 001" onCommit={(v) => set({ number: v.trim() ? v.trim().slice(0, 16) : null }, "Numéro de la carte")} />
      </Row>
      <Row label="Rareté">
        <select aria-label="Rareté" data-testid="card-meta-rarity" className={sel} value={m.rarity ?? ""} onChange={(e) => set({ rarity: e.target.value || null }, "Rareté de la carte")}>
          <option value="">—</option>
          {RARITIES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </Row>
      <Row label="Type">
        <select aria-label="Type de carte" data-testid="card-meta-type" className={sel} value={m.cardType ?? ""} onChange={(e) => set({ cardType: e.target.value || null }, "Type de la carte")}>
          <option value="">—</option>
          {CARD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </Row>
      <Row label="Couleurs">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Couleurs de la carte">
          {COLORS.map((c) => (
            <label key={c.id} className="flex items-center gap-0.5 text-[11px]" title={c.label}>
              <input type="checkbox" checked={colors.includes(c.id)} onChange={() => toggleColor(c.id)} data-testid={`card-meta-color-${c.id}`} aria-label={c.label} />
              {c.id}
            </label>
          ))}
          <label className="flex items-center gap-0.5 text-[11px]" title="Déduire les couleurs du coût de mana écrit sur la carte">
            <input type="checkbox" checked={auto} onChange={() => set({ colors: auto ? colors : null }, "Couleurs automatiques")} data-testid="card-meta-color-auto" />
            auto
          </label>
        </div>
      </Row>
      {m.variantOf && <p className="text-[11px] text-[var(--muted)]">Variante d&apos;une autre carte du projet.</p>}
    </div>
  );
}
