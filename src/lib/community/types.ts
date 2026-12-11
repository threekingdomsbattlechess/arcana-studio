/** Types échangés entre le serveur communautaire et le navigateur. */
import { z } from "zod";

export type FrameStatus = "pending" | "in_review" | "validated" | "rejected" | "removed" | "withdrawn";

export const STATUS_LABELS: Record<FrameStatus, string> = {
  pending: "En attente de votes",
  in_review: "Seuil atteint — en modération",
  validated: "Validé",
  rejected: "Refusé",
  removed: "Retiré de la publication",
  withdrawn: "Retiré par le créateur",
};

export type Role = "user" | "moderator" | "admin";

export interface Me {
  id: string;
  username: string;
  email: string;
  role: Role;
  createdAt: string;
  hasAvatar: boolean;
  bio: string;
}

export interface FrameSummary {
  id: string;
  title: string;
  description: string;
  style: string;
  tags: string[];
  dominantColors: string[];
  colorFamilies: string[];
  status: FrameStatus;
  creator: { id: string; username: string; hasAvatar: boolean };
  /** Pseudonyme du créateur au moment de la proposition */
  creatorNameAtSubmission: string;
  submittedAt: string;
  validatedAt: string | null;
  publicName: string | null;
  positive: number;
  negative: number;
  positiveAtValidation: number | null;
  useCount: number;
  origin: { id: string; publicName: string | null; title: string; creatorUsername: string } | null;
  /** Vote du compte connecté : 1, -1 ou 0 */
  myVote: number;
  moderationNote: string | null;
  openReports?: number;
}

export interface FrameListResponse {
  frames: FrameSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface NotificationItem {
  id: string;
  type: string;
  message: string;
  frameId: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface ProfileResponse {
  id: string;
  username: string;
  hasAvatar: boolean;
  bio: string;
  createdAt: string;
  stats: {
    proposed: number;
    pending: number;
    validated: number;
    rejected: number;
    positiveReceived: number;
    uses: number;
  };
  badges: { threshold: number; label: string }[];
  gallery: FrameSummary[];
}

export interface ReportItem {
  id: string;
  frameId: string;
  frameTitle: string;
  framePublicName: string | null;
  frameStatus: FrameStatus;
  reporter: string;
  reason: string;
  details: string;
  createdAt: string;
}

export interface CommunityStatus {
  configured: boolean;
  threshold: number;
  moderation: "manual" | "auto";
  /** Réinitialisation du mot de passe par e-mail disponible (SMTP configuré) */
  passwordReset: boolean;
}

export interface CommunityError {
  error: string;
  code: string;
}

/* ---------- Corps des requêtes ---------- */

export const registerSchema = z.object({
  email: z.string().trim().max(320),
  username: z.string().trim().max(60),
  password: z.string().max(400),
});

export const loginSchema = z.object({
  login: z.string().trim().min(1).max(320),
  password: z.string().min(1).max(400),
});

export const profileUpdateSchema = z.object({
  username: z.string().trim().max(60).optional(),
  bio: z.string().max(500).optional(),
  /** data URL PNG/JPEG/WebP, ou null pour supprimer l'avatar */
  avatar: z.string().max(1_000_000).nullable().optional(),
});

export const REPORT_REASONS = { droits: "Problème de droits", contenu: "Contenu inapproprié", fraude: "Fraude aux votes", copie: "Copie d'un autre cadre", autre: "Autre" } as const;

export const reportSchema = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS, ...(keyof typeof REPORT_REASONS)[]]),
  details: z.string().max(1000).default(""),
});

export const voteSchema = z.object({ value: z.union([z.literal(1), z.literal(-1), z.literal(0)]) });

export const moderationSchema = z.object({
  action: z.enum(["approve", "reject", "remove"]),
  note: z.string().max(1000).default(""),
});

export const MAX_FRAME_JSON_BYTES = 8 * 1024 * 1024;
export const MAX_PREVIEW_BYTES = 1_500_000;
export const MAX_AVATAR_BYTES = 512 * 1024;
