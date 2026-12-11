"use client";
/** Suivi des coûts IA (administrateur) : chargement et saisie du crédit de départ. */
import { create } from "zustand";
import { api, CommunityRequestError } from "@/lib/community/client";
import type { AiUsageSummary } from "@/lib/ai/usage";

interface UsageState {
  summary: AiUsageSummary | null;
  error: string | null;
  loading: boolean;
}

export const useAiUsage = create<UsageState>(() => ({ summary: null, error: null, loading: false }));

const message = (e: unknown) =>
  e instanceof CommunityRequestError && e.code === "not_configured"
    ? "Suivi indisponible : aucune base de données (DATABASE_URL) n'est configurée sur le serveur."
    : e instanceof Error
      ? e.message
      : String(e);

export async function loadAiUsage(): Promise<void> {
  useAiUsage.setState({ loading: true });
  try {
    useAiUsage.setState({ summary: await api<AiUsageSummary>("/api/ai/usage"), error: null });
  } catch (e) {
    useAiUsage.setState({ error: message(e) });
  } finally {
    useAiUsage.setState({ loading: false });
  }
}

export async function setAiCredit(provider: "anthropic" | "openai", creditUsd: number | null): Promise<void> {
  const summary = await api<AiUsageSummary>("/api/ai/usage", { method: "PUT", body: { provider, creditUsd } });
  useAiUsage.setState({ summary, error: null });
}
