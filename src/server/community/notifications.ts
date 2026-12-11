/** Centre de notifications. */
import "server-only";
import type { NotificationItem } from "@/lib/community/types";
import type { Queryable } from "./db";

export async function notify(db: Queryable, userId: string, type: string, message: string, frameId: string | null = null): Promise<void> {
  await db.query("INSERT INTO notifications (user_id, type, message, frame_id) VALUES ($1, $2, $3, $4)", [userId, type, message, frameId]);
}

export async function notifyModerators(db: Queryable, type: string, message: string, frameId: string | null, exceptUserId?: string): Promise<void> {
  await db.query(
    "INSERT INTO notifications (user_id, type, message, frame_id) SELECT id, $1, $2, $3 FROM users WHERE role IN ('moderator', 'admin') AND id <> COALESCE($4::uuid, '00000000-0000-0000-0000-000000000000'::uuid)",
    [type, message, frameId, exceptUserId ?? null],
  );
}

export async function listNotifications(db: Queryable, userId: string, limit = 50): Promise<{ items: NotificationItem[]; unread: number }> {
  const { rows } = await db.query<{ id: string; type: string; message: string; frame_id: string | null; created_at: Date; read_at: Date | null }>(
    "SELECT id, type, message, frame_id, created_at, read_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT $2",
    [userId, limit],
  );
  const unread = await db.query<{ n: string }>("SELECT count(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL", [userId]);
  return {
    items: rows.map((r) => ({ id: r.id, type: r.type, message: r.message, frameId: r.frame_id, createdAt: r.created_at.toISOString(), readAt: r.read_at?.toISOString() ?? null })),
    unread: Number(unread.rows[0]?.n ?? 0),
  };
}

export async function markRead(db: Queryable, userId: string, ids: string[] | "all"): Promise<void> {
  if (ids === "all") await db.query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL", [userId]);
  else if (ids.length) await db.query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2::uuid[]) AND read_at IS NULL", [userId, ids]);
}
