"use client";
/** État de la communauté côté navigateur : configuration, compte connecté, notifications, fenêtres. */
import { create } from "zustand";
import { api } from "@/lib/community/client";
import type { CommunityStatus, Me, NotificationItem } from "@/lib/community/types";
import type { FramePayload } from "@/lib/library/types";

export type CommunityTab = "validated" | "vote" | "mine" | "review";

export interface SubmitSource {
  payload: FramePayload;
  defaultTitle: string;
}

interface CommunityState {
  status: CommunityStatus | null;
  me: Me | null;
  loaded: boolean;
  notifications: NotificationItem[];
  unread: number;
  /** Fenêtres */
  open: null | "community" | "auth" | "profile" | "submit" | "cloud" | "account";
  tab: CommunityTab;
  profileName: string | null;
  submitSource: SubmitSource | null;
  /** Action à reprendre après connexion */
  afterLogin: (() => void) | null;
  avatarVersion: string;
  set: (p: Partial<CommunityState>) => void;
}

export const useCommunity = create<CommunityState>((set) => ({
  status: null,
  me: null,
  loaded: false,
  notifications: [],
  unread: 0,
  open: null,
  tab: "validated",
  profileName: null,
  submitSource: null,
  afterLogin: null,
  avatarVersion: "",
  set: (p) => set(p),
}));

const get = () => useCommunity.getState();

export async function initCommunity() {
  try {
    const status = await api<CommunityStatus>("/api/community/status");
    get().set({ status });
    if (status.configured) {
      const { me } = await api<{ me: Me | null }>("/api/auth/me");
      get().set({ me });
      if (me) void refreshNotifications();
    }
  } catch {
    get().set({ status: { configured: false, threshold: 20, moderation: "manual", passwordReset: false } });
  } finally {
    get().set({ loaded: true });
  }
}

export async function refreshNotifications() {
  if (!get().me) return;
  try {
    const r = await api<{ items: NotificationItem[]; unread: number }>("/api/notifications");
    get().set({ notifications: r.items, unread: r.unread });
  } catch {
    /* hors ligne : on réessaiera */
  }
}

export async function markAllRead() {
  await api("/api/notifications/read", { body: { ids: "all" } });
  await refreshNotifications();
}

/** Exige une session ; sinon ouvre la connexion puis reprend l'action. */
export function requireLogin(then: () => void): boolean {
  if (get().me) return true;
  get().set({ open: "auth", afterLogin: then });
  return false;
}

export async function logout() {
  await api("/api/auth/logout", { body: {} }).catch(() => undefined);
  get().set({ me: null, notifications: [], unread: 0 });
}

export function openCommunity(tab: CommunityTab = "validated") {
  get().set({ open: "community", tab });
}

export function openProfile(username: string | null = null) {
  get().set({ open: "profile", profileName: username });
}

export function openSubmit(source: SubmitSource) {
  if (!requireLogin(() => openSubmit(source))) return;
  get().set({ open: "submit", submitSource: source });
}

/** Projets en ligne (connexion requise). */
export function openCloud() {
  if (requireLogin(() => get().set({ open: "cloud" }))) get().set({ open: "cloud" });
}
