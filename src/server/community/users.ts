/** Profils publics, modification du profil (pseudonyme, présentation, avatar). */
import "server-only";
import { earnedBadges, usernameError, usernameKey } from "@/lib/community/rules";
import { MAX_AVATAR_BYTES, type Me, type ProfileResponse } from "@/lib/community/types";
import { toMe } from "./auth";
import { tx, type Db, type Queryable } from "./db";
import { conflict, invalid, notFound } from "./errors";
import { listFrames } from "./frames";
import { decodeImageDataUrl } from "./images";

export async function getProfile(db: Queryable, viewer: Me | null, username: string): Promise<ProfileResponse> {
  const { rows } = await db.query<{ id: string; username: string; avatar_mime: string | null; bio: string; created_at: Date; validated_frame_count: number }>(
    "SELECT id, username, avatar_mime, bio, created_at, validated_frame_count FROM users WHERE lower(username) = $1",
    [usernameKey(username)],
  );
  const u = rows[0];
  if (!u) throw notFound("Profil introuvable.");
  const s = await db.query<{ proposed: string; pending: string; validated: string; rejected: string; positive: string; uses: string }>(
    `SELECT count(*) FILTER (WHERE status <> 'withdrawn') AS proposed,
            count(*) FILTER (WHERE status IN ('pending', 'in_review')) AS pending,
            count(*) FILTER (WHERE status = 'validated') AS validated,
            count(*) FILTER (WHERE status = 'rejected') AS rejected,
            COALESCE(sum(positive_count), 0) AS positive,
            COALESCE(sum(use_count) FILTER (WHERE status = 'validated'), 0) AS uses
     FROM frames WHERE creator_id = $1`,
    [u.id],
  );
  const st = s.rows[0]!;
  const gallery = await listFrames(db, viewer, { section: "validated", sort: "recent", creatorId: u.id, page: 1, pageSize: 60 });
  return {
    id: u.id,
    username: u.username,
    hasAvatar: !!u.avatar_mime,
    bio: u.bio,
    createdAt: u.created_at.toISOString(),
    stats: {
      proposed: Number(st.proposed),
      pending: Number(st.pending),
      validated: Number(st.validated),
      rejected: Number(st.rejected),
      positiveReceived: Number(st.positive),
      uses: Number(st.uses),
    },
    // Les distinctions dépendent du nombre de validations attribuées (un retrait ultérieur ne les annule pas).
    badges: earnedBadges(u.validated_frame_count),
    gallery: gallery.frames,
  };
}

export async function updateProfile(db: Db, me: Me, input: { username?: string; bio?: string; avatar?: string | null }): Promise<Me> {
  return tx(db, async (c) => {
    if (input.username !== undefined && input.username.trim() !== me.username) {
      const name = input.username.trim().normalize("NFC");
      const err = usernameError(name);
      if (err) throw invalid(err);
      const key = usernameKey(name);
      const owner = await c.query<{ user_id: string }>("SELECT user_id FROM usernames WHERE name_key = $1", [key]);
      if (owner.rows[0] && owner.rows[0].user_id !== me.id) throw conflict("username_taken", "Ce pseudonyme est déjà utilisé (ou l'a été par un autre compte).");
      if (!owner.rows[0]) await c.query("INSERT INTO usernames (name_key, user_id, name) VALUES ($1, $2, $3)", [key, me.id, name]);
      try {
        await c.query("UPDATE users SET username = $2, updated_at = now() WHERE id = $1", [me.id, name]);
      } catch (e) {
        if ((e as { code?: string }).code === "23505") throw conflict("username_taken", "Ce pseudonyme est déjà utilisé.");
        throw e;
      }
      // Les noms déjà publiés (public_name) ne changent pas : ils sont stockés sur chaque cadre.
      await c.query("INSERT INTO audit_log (actor_id, action, details) VALUES ($1, 'rename', $2)", [me.id, { from: me.username, to: name }]);
    }
    if (input.bio !== undefined) await c.query("UPDATE users SET bio = $2, updated_at = now() WHERE id = $1", [me.id, input.bio.trim().slice(0, 500)]);
    if (input.avatar === null) await c.query("UPDATE users SET avatar = NULL, avatar_mime = NULL WHERE id = $1", [me.id]);
    else if (input.avatar !== undefined) {
      const img = decodeImageDataUrl(input.avatar, MAX_AVATAR_BYTES, "Avatar");
      await c.query("UPDATE users SET avatar = $2, avatar_mime = $3 WHERE id = $1", [me.id, img.data, img.mime]);
    }
    const { rows } = await c.query("SELECT id, email, username, role, created_at, avatar_mime, bio FROM users WHERE id = $1", [me.id]);
    return toMe(rows[0]);
  });
}

export async function getAvatar(db: Queryable, userId: string): Promise<{ mime: string; data: Buffer } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const { rows } = await db.query<{ avatar: Buffer | null; avatar_mime: string | null }>("SELECT avatar, avatar_mime FROM users WHERE id = $1", [userId]);
  const r = rows[0];
  return r?.avatar && r.avatar_mime ? { mime: r.avatar_mime, data: r.avatar } : null;
}
