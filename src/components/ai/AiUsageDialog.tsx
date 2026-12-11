"use client";
/**
 * Consommation IA (administrateur) : coûts estimés à partir des jetons que les
 * API déclarent, et solde restant estimé à partir du crédit saisi à la main.
 * Les fournisseurs ne proposent pas d'API publique de solde : le chiffre réel
 * reste celui de leur console.
 */
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { AiProviderUsage } from "@/lib/ai/usage";
import { AI_CALL_EVENT } from "@/lib/ai/client";
import { loadAiUsage, setAiCredit, useAiUsage } from "@/store/ai-usage";
import { useAi } from "@/store/ai";
import { useCommunity } from "@/store/community";
import { Dialog } from "../ui/Dialog";
import { Button } from "../ui/primitives";
import { ErrorBox } from "./parts";

export const PROVIDER_NAME: Record<string, string> = { anthropic: "Claude (Anthropic)", openai: "OpenAI" };
export const TASK_LABEL: Record<string, string> = {
  edit_plan: "Assistant (modification)",
  create_plan: "Création de carte",
  frame_plan: "Cadres vectoriels",
  frame_brief: "Brief de cadre image (Claude)",
  image_prompt: "Prompt d'illustration (Claude)",
  card_analysis: "Analyse d'image",
  card_text: "Textes",
  "image.generate": "Illustration",
  "image.edit": "Retouche d'image",
};

/** Montant en dollars, avec assez de décimales pour les petits coûts. */
export function usd(n: number | null): string {
  if (n === null) return "—";
  const digits = Math.abs(n) < 1 ? 3 : 2;
  return `${n.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`;
}

export function useIsAdmin(): boolean {
  return useCommunity((s) => s.me?.role === "admin");
}

/** Recharge le suivi à l'ouverture et après chaque appel IA réussi. */
export function useUsageAutoRefresh(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    void loadAiUsage();
    const on = () => setTimeout(() => void loadAiUsage(), 300);
    window.addEventListener(AI_CALL_EVENT, on);
    return () => window.removeEventListener(AI_CALL_EVENT, on);
  }, [enabled]);
}

/** Ligne compacte du panneau IA : solde estimé par fournisseur. */
export function AiUsageLine() {
  const admin = useIsAdmin();
  useUsageAutoRefresh(admin);
  const summary = useAiUsage((s) => s.summary);
  if (!admin) return null;
  const parts = (summary?.providers ?? []).map((p) =>
    p.remainingUsd === null ? `${PROVIDER_NAME[p.provider] ?? p.provider} : crédit non saisi` : `${PROVIDER_NAME[p.provider] ?? p.provider} : ${usd(p.remainingUsd)}`,
  );
  return (
    <button
      type="button"
      className="w-full rounded-md bg-[var(--panel-2)] px-2 py-1 text-left text-[11px] text-[var(--muted)] hover:text-[var(--fg)]"
      onClick={() => useAi.getState().openAiDialog("usage")}
      data-testid="ai-usage-line"
    >
      <span className="font-medium">Solde estimé</span> — {summary ? parts.join(" · ") : "chargement…"}
    </button>
  );
}

function CreditForm({ p }: { p: AiProviderUsage }) {
  const [value, setValue] = useState(p.creditUsd === null ? "" : String(p.creditUsd));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const n = Number(value.replace(",", "."));
    if (value.trim() === "" || !Number.isFinite(n) || n < 0) return setError("Montant invalide.");
    setBusy(true);
    setError(null);
    try {
      await setAiCredit(p.provider as "anthropic" | "openai", n);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-1">
      <label className="flex items-center gap-1.5 text-xs">
        <span className="shrink-0">Crédit actuel ($)</span>
        <input
          inputMode="decimal"
          className="w-24 rounded border border-[var(--border)] bg-[var(--panel)] px-1.5 py-0.5 text-xs"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={`Crédit actuel ${PROVIDER_NAME[p.provider] ?? p.provider} en dollars`}
          data-testid={`usage-credit-${p.provider}`}
        />
        <Button size="sm" disabled={busy} onClick={() => void save()} data-testid={`usage-save-${p.provider}`}>Enregistrer</Button>
      </label>
      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </div>
  );
}

function ProviderCard({ p }: { p: AiProviderUsage }) {
  return (
    <section className="space-y-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-2)] p-2.5" data-testid={`usage-provider-${p.provider}`}>
      <h3 className="text-xs font-semibold">{PROVIDER_NAME[p.provider] ?? p.provider}</h3>
      {p.creditUsd === null ? (
        <p className="text-[11px] text-[var(--muted)]">Saisissez le crédit affiché dans la console du fournisseur pour suivre le solde.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-2 text-[11px]">
          <dt className="text-[var(--muted)]">Crédit saisi</dt>
          <dd>{usd(p.creditUsd)} <span className="text-[var(--muted)]">le {new Date(p.creditSetAt!).toLocaleDateString("fr-FR")}</span></dd>
          <dt className="text-[var(--muted)]">Dépensé depuis</dt>
          <dd>{usd(p.spentSinceCreditUsd)}</dd>
          <dt className="font-medium">Solde estimé</dt>
          <dd className={p.remainingUsd !== null && p.remainingUsd < 0.5 ? "font-semibold text-amber-300" : "font-semibold"} data-testid={`usage-remaining-${p.provider}`}>{usd(p.remainingUsd)}</dd>
        </dl>
      )}
      {p.unpricedSinceCredit > 0 && <p className="text-[11px] text-amber-300">{p.unpricedSinceCredit} appel(s) avec un modèle au tarif inconnu, non comptés.</p>}
      <p className="text-[11px] text-[var(--muted)]">Depuis le début : {p.totalCalls} appel(s), {usd(p.totalCostUsd)}.</p>
      <CreditForm key={`${p.creditSetAt ?? "none"}`} p={p} />
    </section>
  );
}

export function AiUsageDialog({ onClose }: { onClose: () => void }) {
  const admin = useIsAdmin();
  useUsageAutoRefresh(admin);
  const { summary, error, loading } = useAiUsage();
  return (
    <Dialog title="Consommation IA" onClose={onClose} width={620}>
      <div className="space-y-3 text-xs" data-testid="ai-usage-dialog">
        {!admin ? (
          <ErrorBox error="Réservé à l'administrateur du site : connectez-vous avec le compte administrateur." />
        ) : (
          <>
            <p className="text-[11px] text-[var(--muted)]">
              Coûts estimés à partir des jetons facturés que renvoie chaque API, aux tarifs publics (en dollars US, devise de facturation des deux fournisseurs). Ni Anthropic ni OpenAI ne donnent le solde par API : le chiffre exact reste celui de leur console. Après une recharge, saisissez le nouveau crédit.
            </p>
            <ErrorBox error={error} />
            <div className="flex justify-end">
              <Button size="sm" disabled={loading} onClick={() => void loadAiUsage()}><RefreshCw size={13} /> Actualiser</Button>
            </div>
            {summary && (
              <>
                <div className="grid gap-2 sm:grid-cols-2">{summary.providers.map((p) => <ProviderCard key={p.provider} p={p} />)}</div>
                <section>
                  <h3 className="mb-1 text-xs font-semibold">30 derniers jours, par type de génération</h3>
                  {summary.byTask.length === 0 ? (
                    <p className="text-[11px] text-[var(--muted)]">Aucune génération enregistrée.</p>
                  ) : (
                    <table className="w-full text-[11px]" data-testid="usage-by-task">
                      <thead className="text-left text-[var(--muted)]"><tr><th className="font-normal">Type</th><th className="font-normal">Appels</th><th className="font-normal">Total</th><th className="font-normal">Moyenne</th></tr></thead>
                      <tbody>
                        {summary.byTask.map((t) => (
                          <tr key={`${t.provider}-${t.task}`}><td>{TASK_LABEL[t.task] ?? t.task}</td><td>{t.calls}</td><td>{usd(t.costUsd)}</td><td>{usd(t.avgCostUsd)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>
                {summary.recent.length > 0 && (
                  <section>
                    <h3 className="mb-1 text-xs font-semibold">Derniers appels</h3>
                    <table className="w-full text-[11px]" data-testid="usage-recent">
                      <thead className="text-left text-[var(--muted)]"><tr><th className="font-normal">Date</th><th className="font-normal">Type</th><th className="font-normal">Modèle</th><th className="font-normal">Jetons (entrée / sortie)</th><th className="font-normal">Coût</th></tr></thead>
                      <tbody>
                        {summary.recent.map((r, i) => (
                          <tr key={i}>
                            <td>{new Date(r.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</td>
                            <td>{TASK_LABEL[r.task] ?? r.task}</td>
                            <td>{r.model}</td>
                            <td>{(r.inputTokens + r.imageInputTokens).toLocaleString("fr-FR")} / {r.outputTokens.toLocaleString("fr-FR")}</td>
                            <td>{r.costUsd === null ? "tarif inconnu" : usd(r.costUsd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
