"use client";
import { Loader2 } from "lucide-react";

export const textareaCls = "w-full resize-y rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 py-1.5 text-xs";

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-2 py-1.5 text-xs text-red-300" data-testid="ai-error">{error}</p>;
}

export function Busy({ on, label }: { on: boolean; label: string }) {
  if (!on) return null;
  return <p className="flex items-center gap-2 text-xs text-[var(--muted)]" data-testid="ai-dialog-busy"><Loader2 size={14} className="animate-spin" /> {label}</p>;
}

export function Unavailable({ reason }: { reason: string | null | undefined }) {
  return <p className="rounded-md bg-amber-500/15 px-2 py-1.5 text-xs text-amber-300" data-testid="ai-unavailable">Fonction indisponible : {reason ?? "configuration inconnue"}</p>;
}

