"use client";
/** État de l'assistant IA (conversation, propositions en attente, comparaison avant/après). */
import { create } from "zustand";
import type { AiImageTask, AiStatus } from "@/lib/ai/protocol";
import type { Project } from "@/lib/document/types";
import type { Operation, OperationScope } from "@/lib/operations/types";

export interface ProposalChange {
  id: string;
  name: string;
}

export interface Proposal {
  id: string;
  label: string;
  ops: Operation[];
  scope: OperationScope;
  /** Projet sur lequel la proposition a été calculée et validée */
  baseProject: Project;
  added: ProposalChange[];
  removed: ProposalChange[];
  modified: ProposalChange[];
  backgroundChanged: boolean;
  status: "pending" | "applied" | "rejected" | "undone";
  /** Indice d'historique créé par l'application (pour « Annuler cette modification ») */
  historyPointer?: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "error";
  text: string;
  proposalId?: string;
  imageTasks?: AiImageTask[];
}

export interface Comparison {
  label: string;
  before: string;
  after: string;
}

export type AiDialog = "create" | "frames" | "analyze" | "images" | "text" | "retouch" | "compare" | "usage" | null;

interface AiState {
  status: AiStatus | null;
  statusError: string | null;
  messages: ChatMessage[];
  proposals: Record<string, Proposal>;
  busy: boolean;
  comparison: Comparison | null;
  dialog: AiDialog;
  /** Paramètres d'ouverture du dialogue (calque à retoucher, prompt pré-rempli…) */
  dialogArgs: { layerId?: string; prompt?: string; mode?: string } | null;

  setStatus: (s: AiStatus | null, err?: string | null) => void;
  push: (m: ChatMessage) => void;
  setProposal: (p: Proposal) => void;
  patchProposal: (id: string, patch: Partial<Proposal>) => void;
  setBusy: (b: boolean) => void;
  setComparison: (c: Comparison | null) => void;
  openAiDialog: (d: AiDialog, args?: AiState["dialogArgs"]) => void;
  clearChat: () => void;
}

export const useAi = create<AiState>()((set) => ({
  status: null,
  statusError: null,
  messages: [],
  proposals: {},
  busy: false,
  comparison: null,
  dialog: null,
  dialogArgs: null,
  setStatus: (status, err = null) => set({ status, statusError: err }),
  push: (m) => set((s) => ({ messages: [...s.messages, m].slice(-100) })),
  setProposal: (p) => set((s) => ({ proposals: { ...s.proposals, [p.id]: p } })),
  patchProposal: (id, patch) => set((s) => (s.proposals[id] ? { proposals: { ...s.proposals, [id]: { ...s.proposals[id]!, ...patch } } } : s)),
  setBusy: (busy) => set({ busy }),
  setComparison: (comparison) => set({ comparison }),
  openAiDialog: (dialog, dialogArgs = null) => set({ dialog, dialogArgs }),
  clearChat: () => set({ messages: [], proposals: {} }),
}));
