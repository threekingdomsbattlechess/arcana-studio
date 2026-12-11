"use client";
import { X } from "lucide-react";
import { useEditor } from "@/store/editor";
import { cx } from "./ui/primitives";

export function Toasts() {
  const toasts = useEditor((s) => s.toasts);
  const dismiss = useEditor((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div key={t.id} data-testid="toast" className={cx("pointer-events-auto flex max-w-lg items-start gap-2 rounded-lg border px-3 py-2 text-xs shadow-xl", t.kind === "error" ? "border-[var(--danger)] bg-[var(--panel)] text-[var(--danger)]" : t.kind === "success" ? "border-[var(--success)] bg-[var(--panel)]" : "border-[var(--border)] bg-[var(--panel)]")}>
          <span className="flex-1">{t.message}</span>
          <button type="button" aria-label="Fermer la notification" onClick={() => dismiss(t.id)}><X size={13} /></button>
        </div>
      ))}
    </div>
  );
}
