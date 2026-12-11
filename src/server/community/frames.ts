/**
 * Cadres communautaires : proposition, votes, seuil de 20, modération, noms publics,
 * bibliothèque publique, utilisations, signalements. Toutes les règles sont vérifiées ici,
 * côté serveur, dans des transactions PostgreSQL.
 */
import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import {
  MAX_SIMILARITY,
  VOTE_THRESHOLD,
  canonicalFrame,
  dominantColors,
  fingerprintSimilarity,
  frameFingerprint,
  milestonesReached,
  publicFrameName,
} from "@/lib/community/rules";
import { MAX_PREVIEW_BYTES, type FrameListResponse, type FrameStatus, type FrameSummary, type Me, type ReportItem } from "@/lib/community/types";
import { formatZodError } from "@/lib/document/schema";
import { payloadSchema, type FramePayload } from "@/lib/library/types";
import { STYLES } from "@/lib/templates/styles";
import { minVoterAccountAgeHours, moderationMode } from "./config";
import { tx, type Db, type Queryable, type Tx } from "./db";
import { CommunityError, conflict, forbidden, invalid, notFound, unauthorized } from "./errors";
import { decodeImageDataUrl } from "./images";
import { notify, notifyModerators } from "./notifications";

export const STYLE_IDS = [...STYLES.map((s) => s.id), "autre"] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function assertUuid(id: string, what = "Cadre"): void {
  if (!UUID_RE.test(id)) throw notFound(`${what} introuvable.`);
}

export const isModerator = (me: Me | null) => !!me && (me.role === "moderator" || me.role === "admin");

/* ---------- Lecture ---------- */

interface FrameRow {
  id: string;
  title: string;
  description: string;
  style: string;
  tags: string[];
  dominant_colors: string[];
  color_families: string[];
  status: FrameStatus;
  creator_id: string;
  creator_username: string;
  creator_avatar: string | null;
  creator_name_at_submission: string;
  submitted_at: Date;
  validated_at: Date | null;
  public_name: string | null;
  positive_count: number;
  negative_count: number;
  positive_at_validation: number | null;
  use_count: number;
  original_frame_id: string | null;
  origin_public_name: string | null;
  origin_title: string | null;
  origin_creator: string | null;
  my_vote: number | null;
  moderation_note: string | null;
  open_reports: string;
}

const SUMMARY_SELECT = `
  SELECT f.id, f.title, f.description, f.style, f.tags, f.dominant_colors, f.color_families, f.status,
         f.creator_id, u.username AS creator_username, u.avatar_mime AS creator_avatar, f.creator_name_at_submission,
         f.submitted_at, f.validated_at, f.public_name, f.positive_count, f.negative_count, f.positive_at_validation,
         f.use_count, f.original_frame_id, o.public_name AS origin_public_name, o.title AS origin_title, ou.username AS origin_creator,
         v.value AS my_vote, f.moderation_note,
         (SELECT count(*) FROM moderation_reports r WHERE r.frame_id = f.id AND r.status = 'open') AS open_reports
  FROM frames f
  JOIN users u ON u.id = f.creator_id
  LEFT JOIN frames o ON o.id = f.original_frame_id
  LEFT JOIN users ou ON ou.id = o.creator_id
  LEFT JOIN frame_votes v ON v.frame_id = f.id AND v.voter_id = $1::uuid`;

function toSummary(r: FrameRow, viewer: Me | null): FrameSummary {
  const showNote = viewer && (viewer.id === r.creator_id || isModerator(viewer));
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    style: r.style,
    tags: r.tags,
    dominantColors: r.dominant_colors,
    colorFamilies: r.color_families,
    status: r.status,
    creator: { id: r.creator_id, username: r.creator_username, hasAvatar: !!r.creator_avatar },
    creatorNameAtSubmission: r.creator_name_at_submission,
    submittedAt: r.submitted_at.toISOString(),
    validatedAt: r.validated_at?.toISOString() ?? null,
    publicName: r.public_name,
    positive: r.positive_count,
    negative: r.negative_count,
    positiveAtValidation: r.positive_at_validation,
    useCount: r.use_count,
    origin: r.original_frame_id
      ? { id: r.original_frame_id, publicName: r.origin_public_name, title: r.origin_title ?? "", creatorUsername: r.origin_creator ?? "" }
      : null,
    myVote: r.my_vote ?? 0,
    moderationNote: showNote ? r.moderation_note : null,
    ...(isModerator(viewer) ? { openReports: Number(r.open_reports) } : {}),
  };
}

const PUBLIC_STATUSES: FrameStatus[] = ["pending", "in_review", "validated"];

function canSee(status: FrameStatus, creatorId: string, viewer: Me | null): boolean {
  return PUBLIC_STATUSES.includes(status) || (!!viewer && (viewer.id === creatorId || isModerator(viewer)));
}

export async function getFrameSummary(db: Queryable, viewer: Me | null, id: string): Promise<FrameSummary> {
  assertUuid(id);
  const { rows } = await db.query<FrameRow>(`${SUMMARY_SELECT} WHERE f.id = $2`, [viewer?.id ?? null, id]);
  const r = rows[0];
  if (!r || !canSee(r.status, r.creator_id, viewer)) throw notFound("Cadre introuvable.");
  return toSummary(r, viewer);
}

export const listQuerySchema = z.object({
  section: z.enum(["vote", "validated", "mine", "review"]).default("validated"),
  sort: z.enum(["recent", "popular", "used"]).default("recent"),
  style: z.string().max(40).optional(),
  color: z.string().max(20).optional(),
  creator: z.string().max(60).optional(),
  creatorId: z.string().max(60).optional(),
  q: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export async function listFrames(db: Queryable, viewer: Me | null, q: ListQuery): Promise<FrameListResponse> {
  const where: string[] = [];
  const params: unknown[] = [viewer?.id ?? null];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (q.section === "vote") where.push("f.status IN ('pending', 'in_review')");
  if (q.section === "validated") where.push("f.status = 'validated'");
  if (q.section === "mine") {
    if (!viewer) throw unauthorized();
    where.push(`f.creator_id = ${p(viewer.id)}`);
  }
  if (q.section === "review") {
    if (!isModerator(viewer)) throw forbidden("Réservé aux modérateurs.");
    where.push("(f.status = 'in_review' OR EXISTS (SELECT 1 FROM moderation_reports r WHERE r.frame_id = f.id AND r.status = 'open'))");
  }
  if (q.style) where.push(`f.style = ${p(q.style)}`);
  if (q.color) where.push(`${p(q.color)} = ANY(f.color_families)`);
  if (q.creatorId && UUID_RE.test(q.creatorId)) where.push(`f.creator_id = ${p(q.creatorId)}`);
  if (q.creator) where.push(`(u.username ILIKE ${p(`%${escapeLike(q.creator)}%`)} OR f.creator_name_at_submission ILIKE $${params.length})`);
  if (q.q) {
    const k = p(`%${escapeLike(q.q)}%`);
    where.push(`(f.title ILIKE ${k} OR f.public_name ILIKE ${k} OR f.description ILIKE ${k} OR u.username ILIKE ${k} OR array_to_string(f.tags, ' ') ILIKE ${k})`);
  }
  const order =
    q.sort === "popular"
      ? "f.positive_count DESC, f.submitted_at DESC"
      : q.sort === "used"
        ? "f.use_count DESC, f.validated_at DESC NULLS LAST"
        : q.section === "validated"
          ? "f.validated_at DESC NULLS LAST, f.id"
          : "f.submitted_at DESC, f.id";
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = await db.query<{ n: string }>(`SELECT count(*) AS n FROM frames f JOIN users u ON u.id = f.creator_id CROSS JOIN (SELECT $1::uuid AS viewer) _v ${w}`, params);
  const limit = p(q.pageSize);
  const offset = p((q.page - 1) * q.pageSize);
  const { rows } = await db.query<FrameRow>(`${SUMMARY_SELECT} ${w} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, params);
  return { frames: rows.map((r) => toSummary(r, viewer)), total: Number(total.rows[0]?.n ?? 0), page: q.page, pageSize: q.pageSize };
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Données éditables : cadre publié → tout le monde ; sinon créateur et modérateurs seulement. */
export async function getFrameData(db: Queryable, viewer: Me | null, id: string): Promise<{ payload: FramePayload; name: string }> {
  assertUuid(id);
  const { rows } = await db.query<{ editable_data: FramePayload; status: FrameStatus; creator_id: string; public_name: string | null; title: string }>(
    "SELECT editable_data, status, creator_id, public_name, title FROM frames WHERE id = $1",
    [id],
  );
  const r = rows[0];
  if (!r) throw notFound("Cadre introuvable.");
  const allowed = r.status === "validated" || (!!viewer && (viewer.id === r.creator_id || isModerator(viewer)));
  if (!allowed) throw forbidden("Les données éditables d'un cadre ne sont disponibles qu'après sa validation.");
  return { payload: r.editable_data, name: r.public_name ?? r.title };
}

export async function getPreview(db: Queryable, viewer: Me | null, id: string): Promise<{ mime: string; data: Buffer }> {
  assertUuid(id);
  const { rows } = await db.query<{ preview: Buffer; preview_mime: string; status: FrameStatus; creator_id: string }>(
    "SELECT preview, preview_mime, status, creator_id FROM frames WHERE id = $1",
    [id],
  );
  const r = rows[0];
  if (!r || !canSee(r.status, r.creator_id, viewer)) throw notFound("Cadre introuvable.");
  return { mime: r.preview_mime, data: r.preview };
}

/* ---------- Proposition ---------- */

export const submitSchema = z.object({
  title: z.string().trim().min(1, "Titre obligatoire").max(80),
  description: z.string().trim().max(1000).default(""),
  style: z.string().max(40),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  payload: z.unknown(),
  preview: z.string().max(Math.ceil(MAX_PREVIEW_BYTES * 1.4) + 100),
});
export type SubmitInput = z.infer<typeof submitSchema>;

export async function submitFrame(db: Db, me: Me, input: SubmitInput): Promise<FrameSummary> {
  if (!(STYLE_IDS as readonly string[]).includes(input.style)) throw invalid("Style inconnu.");
  const parsed = payloadSchema.safeParse({ kind: "frame", data: input.payload });
  if (!parsed.success) throw invalid(`Cadre invalide — ${formatZodError(parsed.error)}`);
  if (parsed.data.kind !== "frame") throw invalid("Cadre attendu.");
  const payload = parsed.data.data as FramePayload;
  if (!payload.layers.length) throw invalid("Le cadre est vide.");
  for (const id of Object.keys(payload.assets)) if (!payload.assetData[id]) throw invalid("Une image du cadre est manquante.");
  const preview = decodeImageDataUrl(input.preview, MAX_PREVIEW_BYTES, "Miniature");
  const hash = crypto.createHash("sha256").update(canonicalFrame(payload)).digest("hex");
  const fp = frameFingerprint(payload);
  const { colors, families } = dominantColors(payload);
  const originId = payload.communityOriginId;
  if (originId) assertUuid(originId, "Cadre d'origine");

  return tx(db, async (c) => {
    let originCreator: string | null = null;
    if (originId) {
      const o = await c.query<{ status: FrameStatus; creator_id: string }>("SELECT status, creator_id FROM frames WHERE id = $1", [originId]);
      if (!o.rows[0] || o.rows[0].status !== "validated") throw invalid("Le cadre d'origine n'est pas un cadre communautaire publié.");
      originCreator = o.rows[0].creator_id;
    }
    const same = await c.query<{ title: string; public_name: string | null }>(
      "SELECT title, public_name FROM frames WHERE content_hash = $1 AND status IN ('pending', 'in_review', 'validated') LIMIT 1",
      [hash],
    );
    if (same.rows[0]) throw conflict("duplicate", `Ce cadre est identique à un cadre déjà proposé ou publié (« ${same.rows[0].public_name ?? same.rows[0].title} »).`);
    // Contrôle de similarité avec les cadres proposés ou publiés
    const others = await c.query<{ id: string; title: string; public_name: string | null; fingerprint: string[] }>(
      "SELECT id, title, public_name, fingerprint FROM frames WHERE status IN ('pending', 'in_review', 'validated')",
    );
    let worst: { sim: number; name: string } | null = null;
    for (const o of others.rows) {
      const sim = fingerprintSimilarity(fp, o.fingerprint);
      if (!worst || sim > worst.sim) worst = { sim, name: o.public_name ?? o.title };
    }
    if (worst && worst.sim >= MAX_SIMILARITY) {
      throw conflict(
        "too_similar",
        `Modifications insuffisantes : ce cadre est similaire à ${Math.round(worst.sim * 100)} % à « ${worst.name} » (maximum ${Math.round(MAX_SIMILARITY * 100)} %). Modifiez-le davantage avant de le proposer.`,
      );
    }
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO frames (creator_id, creator_name_at_submission, title, description, style, tags, dominant_colors, color_families,
         editable_data, content_hash, fingerprint, preview, preview_mime, status, original_frame_id, original_creator_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'pending', $14, $15) RETURNING id`,
      [me.id, me.username, input.title, input.description, input.style, [...new Set(input.tags)], colors, families, payload, hash, fp, preview.data, preview.mime, originId ?? null, originCreator],
    );
    const id = rows[0]!.id;
    await c.query("INSERT INTO audit_log (actor_id, action, frame_id, details) VALUES ($1, 'submit', $2, $3)", [me.id, id, { title: input.title, origin: originId ?? null }]);
    return getFrameSummary(c, me, id);
  });
}

export async function withdrawFrame(db: Db, me: Me, id: string): Promise<FrameSummary> {
  assertUuid(id);
  return tx(db, async (c) => {
    const f = await lockFrame(c, id);
    if (f.creator_id !== me.id) throw forbidden("Seul le créateur peut retirer sa proposition.");
    if (f.status !== "pending" && f.status !== "in_review") throw conflict("bad_status", "Seule une proposition en cours de vote peut être retirée.");
    await c.query("UPDATE frames SET status = 'withdrawn', closed_at = now() WHERE id = $1", [id]);
    await c.query("INSERT INTO audit_log (actor_id, action, frame_id) VALUES ($1, 'withdraw', $2)", [me.id, id]);
    return getFrameSummary(c, me, id);
  });
}

/* ---------- Votes ---------- */

interface LockedFrame {
  id: string;
  creator_id: string;
  status: FrameStatus;
  title: string;
  original_creator_id: string | null;
}

async function lockFrame(c: Tx, id: string): Promise<LockedFrame> {
  const { rows } = await c.query<LockedFrame>("SELECT id, creator_id, status, title, original_creator_id FROM frames WHERE id = $1 FOR UPDATE", [id]);
  if (!rows[0]) throw notFound("Cadre introuvable.");
  return rows[0];
}

async function countVotes(c: Queryable, f: LockedFrame): Promise<{ positive: number; negative: number }> {
  // Les votes du créateur sont impossibles (vérifiés à l'écriture) et exclus par sécurité.
  const { rows } = await c.query<{ pos: string; neg: string }>(
    "SELECT count(*) FILTER (WHERE value = 1) AS pos, count(*) FILTER (WHERE value = -1) AS neg FROM frame_votes WHERE frame_id = $1 AND voter_id <> $2",
    [f.id, f.creator_id],
  );
  return { positive: Number(rows[0]!.pos), negative: Number(rows[0]!.neg) };
}

function milestoneMessage(m: number, title: string): string {
  if (m === VOTE_THRESHOLD) {
    return moderationMode() === "auto"
      ? `Votre cadre « ${title} » a atteint 20 votes positifs : les contrôles de modération sont en cours.`
      : `Votre cadre « ${title} » a atteint 20 votes positifs : il passe en modération avant sa publication.`;
  }
  if (m === VOTE_THRESHOLD - 1) return `Votre cadre « ${title} » a reçu 19 votes positifs : plus qu'un vote avant le seuil de validation.`;
  return `Votre cadre « ${title} » a reçu ${m} votes positifs (${m}/20).`;
}

/** Vote positif (1), négatif (-1) ou retrait (0). Un seul vote actif par compte et par cadre. */
export async function vote(db: Db, me: Me, id: string, value: 1 | -1 | 0): Promise<FrameSummary> {
  assertUuid(id);
  const minAge = minVoterAccountAgeHours();
  if (minAge > 0 && Date.now() - new Date(me.createdAt).getTime() < minAge * 3600_000) {
    throw forbidden(`Les comptes de moins de ${minAge} h ne peuvent pas encore voter.`);
  }
  return tx(db, async (c) => {
    const f = await lockFrame(c, id);
    if (f.creator_id === me.id) throw forbidden("Vous ne pouvez pas voter pour votre propre cadre.");
    if (f.status === "validated") throw conflict("votes_closed", "Ce cadre est déjà validé : les votes sont clos.");
    if (f.status !== "pending" && f.status !== "in_review") throw conflict("votes_closed", "Les votes sont clos pour ce cadre.");
    if (value === 0) {
      await c.query("DELETE FROM frame_votes WHERE frame_id = $1 AND voter_id = $2", [id, me.id]);
    } else {
      await c.query(
        `INSERT INTO frame_votes (frame_id, voter_id, value) VALUES ($1, $2, $3)
         ON CONFLICT (frame_id, voter_id) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [id, me.id, value],
      );
    }
    const { positive, negative } = await countVotes(c, f);
    await c.query("UPDATE frames SET positive_count = $2, negative_count = $3 WHERE id = $1", [id, positive, negative]);
    for (const m of milestonesReached(positive)) {
      const ins = await c.query("INSERT INTO frame_vote_milestones (frame_id, threshold) VALUES ($1, $2) ON CONFLICT DO NOTHING", [id, m]);
      if (ins.rowCount) await notify(c, f.creator_id, "vote_milestone", milestoneMessage(m, f.title), id);
    }
    if (f.status === "pending" && positive >= VOTE_THRESHOLD) {
      await c.query("UPDATE frames SET status = 'in_review', eligible_at = now() WHERE id = $1", [id]);
      await c.query("INSERT INTO audit_log (action, frame_id, details) VALUES ('threshold_reached', $1, $2)", [id, { positive, negative }]);
      if (moderationMode() === "auto") {
        const reports = await c.query("SELECT 1 FROM moderation_reports WHERE frame_id = $1 AND status = 'open' LIMIT 1", [id]);
        if (!reports.rowCount) await validateLocked(c, { ...f, status: "in_review" }, null, "Validation automatique : aucun signalement ouvert.");
        else await notifyModerators(c, "review_needed", `Le cadre « ${f.title} » a atteint 20 votes mais fait l'objet d'un signalement : modération nécessaire.`, id);
      } else {
        await notifyModerators(c, "review_needed", `Le cadre « ${f.title} » a atteint 20 votes positifs et attend votre modération.`, id);
      }
    } else if (f.status === "in_review" && positive < VOTE_THRESHOLD) {
      // Avant la validation, un votant peut retirer ou changer son vote : le cadre repasse en attente.
      await c.query("UPDATE frames SET status = 'pending', eligible_at = NULL WHERE id = $1", [id]);
      await c.query("INSERT INTO audit_log (action, frame_id, details) VALUES ('threshold_lost', $1, $2)", [id, { positive, negative }]);
    }
    return getFrameSummary(c, me, id);
  });
}

/* ---------- Validation et modération ---------- */

/**
 * Validation définitive, dans la transaction appelante (cadre déjà verrouillé) :
 * revérifie le seuil, verrouille le compte du créateur, attribue le nom (Pseudo, Pseudo+01…),
 * incrémente le compteur et publie. Deux validations simultanées pour un même créateur
 * sont sérialisées par le verrou sur sa ligne : elles obtiennent des numéros différents.
 */
async function validateLocked(c: Tx, f: LockedFrame, actorId: string | null, note: string): Promise<string> {
  if (f.status !== "in_review") throw conflict("bad_status", "Ce cadre n'a pas atteint le seuil de 20 votes positifs.");
  const { positive } = await countVotes(c, f);
  if (positive < VOTE_THRESHOLD) throw conflict("threshold_not_reached", `Seuil non atteint : ${positive}/20 votes positifs.`);
  const u = await c.query<{ username: string; validated_frame_count: number }>("SELECT username, validated_frame_count FROM users WHERE id = $1 FOR UPDATE", [f.creator_id]);
  const creator = u.rows[0]!;
  const name = publicFrameName(creator.username, creator.validated_frame_count);
  await c.query(
    `UPDATE frames SET status = 'validated', public_name = $2, validation_sequence = $3, validated_at = now(),
       positive_at_validation = $4, moderation_note = NULLIF($5, '') WHERE id = $1`,
    [f.id, name, creator.validated_frame_count + 1, positive, note],
  );
  await c.query("UPDATE users SET validated_frame_count = validated_frame_count + 1, updated_at = now() WHERE id = $1", [f.creator_id]);
  await c.query("INSERT INTO audit_log (actor_id, action, frame_id, details) VALUES ($1, 'validate', $2, $3)", [actorId, f.id, { name, positive, sequence: creator.validated_frame_count + 1 }]);
  await notify(c, f.creator_id, "frame_validated", `Félicitations ! Votre cadre ${name} a été validé par la communauté. Il est maintenant disponible pour tous les utilisateurs.`, f.id);
  if (f.original_creator_id && f.original_creator_id !== f.creator_id) {
    await notify(c, f.original_creator_id, "derivative_validated", `Une variante de l'un de vos cadres, créée par ${creator.username}, a été validée sous le nom ${name}. Vous êtes crédité comme créateur d'origine.`, f.id);
  }
  return name;
}

export async function moderate(db: Db, me: Me, id: string, action: "approve" | "reject" | "remove", note: string): Promise<FrameSummary> {
  if (!isModerator(me)) throw forbidden("Réservé aux modérateurs.");
  assertUuid(id);
  return tx(db, async (c) => {
    const f = await lockFrame(c, id);
    if (action === "approve") {
      await validateLocked(c, f, me.id, note);
    } else if (action === "reject") {
      if (f.status !== "pending" && f.status !== "in_review") throw conflict("bad_status", "Seule une proposition en cours peut être refusée.");
      if (!note.trim()) throw invalid("Indiquez le motif du refus.");
      await c.query("UPDATE frames SET status = 'rejected', closed_at = now(), moderation_note = $2 WHERE id = $1", [id, note.trim()]);
      await notify(c, f.creator_id, "frame_rejected", `Votre cadre « ${f.title} » a été refusé par la modération. Motif : ${note.trim()}`, id);
      await c.query("INSERT INTO audit_log (actor_id, action, frame_id, details) VALUES ($1, 'reject', $2, $3)", [me.id, id, { note }]);
    } else {
      if (f.status !== "validated") throw conflict("bad_status", "Seul un cadre publié peut être retiré de la publication.");
      if (!note.trim()) throw invalid("Indiquez le motif du retrait.");
      // Le nom et le numéro restent attribués (jamais réutilisés).
      await c.query("UPDATE frames SET status = 'removed', closed_at = now(), moderation_note = $2 WHERE id = $1", [id, note.trim()]);
      const name = (await c.query<{ public_name: string }>("SELECT public_name FROM frames WHERE id = $1", [id])).rows[0]!.public_name;
      await notify(c, f.creator_id, "frame_removed", `Votre cadre ${name} a été retiré de la publication. Motif : ${note.trim()}`, id);
      await c.query("INSERT INTO audit_log (actor_id, action, frame_id, details) VALUES ($1, 'remove', $2, $3)", [me.id, id, { note }]);
    }
    if (action !== "approve") {
      await c.query("UPDATE moderation_reports SET status = 'actioned', resolved_at = now(), resolved_by = $2 WHERE frame_id = $1 AND status = 'open'", [id, me.id]);
    }
    return getFrameSummary(c, me, id);
  });
}

/* ---------- Utilisation, signalements ---------- */

/** « Utiliser ce cadre » : renvoie une copie des données éditables ; l'original n'est jamais modifié. */
export async function useFrame(db: Db, me: Me, id: string): Promise<{ payload: FramePayload; name: string; useCount: number }> {
  assertUuid(id);
  return tx(db, async (c) => {
    const { rows } = await c.query<{ status: FrameStatus; editable_data: FramePayload; public_name: string }>(
      "SELECT status, editable_data, public_name FROM frames WHERE id = $1",
      [id],
    );
    const r = rows[0];
    if (!r || r.status !== "validated") throw notFound("Ce cadre n'est pas (ou plus) publié.");
    const ins = await c.query("INSERT INTO frame_uses (frame_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [id, me.id]);
    if (ins.rowCount) await c.query("UPDATE frames SET use_count = use_count + 1 WHERE id = $1", [id]);
    const n = await c.query<{ use_count: number }>("SELECT use_count FROM frames WHERE id = $1", [id]);
    return { payload: r.editable_data, name: r.public_name, useCount: n.rows[0]!.use_count };
  });
}

export async function reportFrame(db: Db, me: Me, id: string, reason: string, details: string): Promise<void> {
  assertUuid(id);
  await tx(db, async (c) => {
    const { rows } = await c.query<{ status: FrameStatus; creator_id: string; title: string; public_name: string | null }>(
      "SELECT status, creator_id, title, public_name FROM frames WHERE id = $1",
      [id],
    );
    const f = rows[0];
    if (!f || !PUBLIC_STATUSES.includes(f.status)) throw notFound("Cadre introuvable.");
    if (f.creator_id === me.id) throw forbidden("Vous ne pouvez pas signaler votre propre cadre.");
    try {
      await c.query("INSERT INTO moderation_reports (frame_id, reporter_id, reason, details) VALUES ($1, $2, $3, $4)", [id, me.id, reason, details.trim()]);
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw conflict("already_reported", "Vous avez déjà signalé ce cadre ; le signalement est en cours d'examen.");
      throw e;
    }
    await notifyModerators(c, "report", `Nouveau signalement (${reason}) sur le cadre « ${f.public_name ?? f.title} ».`, id, me.id);
  });
}

export async function listReports(db: Queryable, me: Me): Promise<ReportItem[]> {
  if (!isModerator(me)) throw forbidden("Réservé aux modérateurs.");
  const { rows } = await db.query<{ id: string; frame_id: string; title: string; public_name: string | null; status: FrameStatus; reporter: string; reason: string; details: string; created_at: Date }>(
    `SELECT r.id, r.frame_id, f.title, f.public_name, f.status, u.username AS reporter, r.reason, r.details, r.created_at
     FROM moderation_reports r JOIN frames f ON f.id = r.frame_id JOIN users u ON u.id = r.reporter_id
     WHERE r.status = 'open' ORDER BY r.created_at`,
  );
  return rows.map((r) => ({ id: r.id, frameId: r.frame_id, frameTitle: r.title, framePublicName: r.public_name, frameStatus: r.status, reporter: r.reporter, reason: r.reason, details: r.details, createdAt: r.created_at.toISOString() }));
}

export async function dismissReport(db: Queryable, me: Me, reportId: string): Promise<void> {
  if (!isModerator(me)) throw forbidden("Réservé aux modérateurs.");
  assertUuid(reportId, "Signalement");
  const r = await db.query("UPDATE moderation_reports SET status = 'dismissed', resolved_at = now(), resolved_by = $2 WHERE id = $1 AND status = 'open'", [reportId, me.id]);
  if (!r.rowCount) throw notFound("Signalement introuvable ou déjà traité.");
}

export { CommunityError };
