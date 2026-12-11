"use client";
import { Loader2, UserCircle } from "lucide-react";
import { avatarUrl } from "@/lib/community/client";
import { voteProgress } from "@/lib/community/rules";
import { useCommunity } from "@/store/community";

export const fieldCls = "h-8 w-full min-w-0 rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]";

export function ErrorText({ error, testId = "community-error" }: { error: string | null; testId?: string }) {
  if (!error) return null;
  return <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-2 py-1.5 text-xs text-red-300" data-testid={testId}>{error}</p>;
}

export function Spinner({ label }: { label: string }) {
  return <p className="flex items-center gap-2 text-xs text-[var(--muted)]"><Loader2 size={14} className="animate-spin" /> {label}</p>;
}

export function Avatar({ userId, has, size = 24 }: { userId: string; has: boolean; size?: number }) {
  const v = useCommunity((s) => s.avatarVersion);
  if (!has) return <UserCircle size={size} className="shrink-0 text-[var(--muted)]" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={avatarUrl(userId, v)} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
}

export function VoteBar({ positive }: { positive: number }) {
  const p = voteProgress(positive);
  return (
    <div className="space-y-1" data-testid="vote-progress" data-positive={p.positive}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--panel-3)]" role="progressbar" aria-valuemin={0} aria-valuemax={20} aria-valuenow={Math.min(20, p.positive)} aria-label="Progression vers 20 votes positifs">
        <div className="h-full rounded-full bg-gradient-to-r from-[#a58dff] to-[#ff7ac6]" style={{ width: `${p.percent}%` }} />
      </div>
      <p className="text-[10px] text-[var(--muted)]">
        👍 {Math.min(p.positive, 999)}/20 votes · Progression : {p.percent} % — {p.message}
      </p>
    </div>
  );
}

export const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—");
