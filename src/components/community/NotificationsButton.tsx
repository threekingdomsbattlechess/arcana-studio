"use client";
import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { IconButton } from "../ui/primitives";
import { markAllRead, openCommunity, refreshNotifications, useCommunity } from "@/store/community";
import { fmtDate } from "./parts";

/** Centre de notifications (actualisé toutes les 30 s tant que la page est visible). */
export function NotificationsButton() {
  const me = useCommunity((s) => s.me);
  const items = useCommunity((s) => s.notifications);
  const unread = useCommunity((s) => s.unread);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!me) return;
    const id = setInterval(() => document.visibilityState === "visible" && void refreshNotifications(), 30_000);
    return () => clearInterval(id);
  }, [me]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  if (!me) return null;
  return (
    <div className="relative" ref={ref}>
      <IconButton label={unread ? `Notifications (${unread} non lues)` : "Notifications"} active={open} onClick={() => { setOpen(!open); void refreshNotifications(); }} data-testid="btn-notifications">
        <Bell size={16} />
        {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-[#ff7ac6] px-1 text-[9px] font-bold text-black" data-testid="notifications-unread">{unread}</span>}
      </IconButton>
      {open && (
        <div className="absolute top-9 right-0 z-50 w-96 rounded-lg border border-[var(--border)] bg-[var(--panel)] shadow-2xl" data-testid="notifications-panel">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
            <span className="text-xs font-semibold">Notifications</span>
            <button type="button" className="text-[11px] text-[var(--accent)] hover:underline disabled:opacity-40" disabled={!unread} onClick={() => void markAllRead()} data-testid="notifications-read-all">Tout marquer comme lu</button>
          </div>
          <ul className="scroll-thin max-h-96 overflow-y-auto">
            {items.length === 0 && <li className="px-3 py-4 text-xs text-[var(--muted)]">Aucune notification.</li>}
            {items.map((n) => (
              <li key={n.id} className={n.readAt ? "border-b border-[var(--border)] px-3 py-2 text-xs text-[var(--muted)]" : "border-b border-[var(--border)] bg-[var(--panel-2)] px-3 py-2 text-xs"} data-testid="notification">
                <button type="button" className="text-left" onClick={() => { if (n.frameId) { openCommunity(n.type === "report" || n.type === "review_needed" ? "review" : "mine"); setOpen(false); } }}>{n.message}</button>
                <div className="mt-0.5 text-[10px] text-[var(--muted)]">{fmtDate(n.createdAt)}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
