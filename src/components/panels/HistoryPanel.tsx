"use client";
import { useEditor } from "@/store/editor";
import { cx } from "../ui/primitives";

/** Historique des actions : cliquer sur une entrée y revient (annulable). */
export function HistoryPanel() {
  const history = useEditor((s) => s.history);
  const jumpTo = useEditor((s) => s.jumpTo);
  if (!history) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="history-panel">
      <h2 className="border-b border-[var(--border)] px-2 py-1.5 text-xs font-semibold">Historique ({history.entries.length})</h2>
      <ol className="scroll-thin min-h-0 flex-1 overflow-y-auto py-1">
        {history.entries.map((e, i) => (
          <li key={`${i}-${e.at}`}>
            <button type="button" onClick={() => jumpTo(i)} className={cx("w-full truncate px-3 py-1 text-left text-xs", i === history.pointer ? "bg-[var(--accent)]/25 font-medium" : i > history.pointer ? "text-[var(--muted)] italic hover:bg-[var(--panel-3)]" : "hover:bg-[var(--panel-3)]")}>
              {e.label}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
