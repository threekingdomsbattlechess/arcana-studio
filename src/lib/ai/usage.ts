/** Format partagé (client/serveur) du suivi des coûts IA. Montants en dollars US. */

export interface AiProviderUsage {
  provider: string;
  /** Crédit de départ saisi par l'administrateur (null = non renseigné) */
  creditUsd: number | null;
  creditSetAt: string | null;
  spentSinceCreditUsd: number;
  /** Solde estimé = crédit − coûts enregistrés depuis la saisie */
  remainingUsd: number | null;
  /** Appels dont le modèle n'a pas de tarif connu (non comptés dans le coût) */
  unpricedSinceCredit: number;
  totalCalls: number;
  totalCostUsd: number;
  totalUnpriced: number;
}

export interface AiUsageSummary {
  configured: true;
  providers: AiProviderUsage[];
  byTask: { provider: string; task: string; calls: number; costUsd: number; avgCostUsd: number | null }[];
  recent: {
    at: string;
    provider: string;
    model: string;
    task: string;
    inputTokens: number;
    outputTokens: number;
    imageInputTokens: number;
    images: number;
    costUsd: number | null;
  }[];
}
