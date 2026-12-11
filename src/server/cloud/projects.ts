/**
 * Sauvegarde des projets en ligne : chaque compte enregistre ses projets (format .arcana.json validé),
 * avec détection des conflits (révision attendue) et historique des révisions.
 */
import "server-only";
import { z } from "zod";
import type { Me } from "@/lib/community/types";
import type { CloudListResponse, CloudProjectSummary, CloudRevision, CloudUsage } from "@/lib/cloud/types";
import { parseProjectFile, serializeProjectFile } from "@/lib/document/serialize";
import { tx, type Db, type Queryable } from "../community/db";
import { CommunityError, invalid, notFound } from "../community/errors";
import { keptRevisions, maxProjectBytes, maxProjects, maxUserBytes } from "./config";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function assertId(id: string) {
  if (!UUID.test(id)) throw notFound("Projet introuvable.");
}

interface Row {
  id: string;
  local_id: string;
  title: string;
  revision: number;
  card_count: number;
  size_bytes: number;
  created_at: Date;
  updated_at: Date;
}
const COLS = "id, local_id, title, revision, card_count, size_bytes, created_at, updated_at";
const summary = (r: Row): CloudProjectSummary => ({
  id: r.id,
  localId: r.local_id,
  title: r.title,
  revision: r.revision,
  cardCount: r.card_count,
  sizeBytes: r.size_bytes,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

export class RevisionConflict extends CommunityError {
  constructor(public readonly current: CloudProjectSummary) {
    super(409, "revision_conflict", `La version en ligne a été modifiée ailleurs (révision ${current.revision}). Choisissez de l'écraser ou de l'ouvrir.`, { current });
  }
}

async function usage(db: Queryable, userId: string): Promise<CloudUsage> {
  const { rows } = await db.query<{ n: string; bytes: string | null }>("SELECT count(*) AS n, sum(size_bytes) AS bytes FROM cloud_projects WHERE owner_id = $1", [userId]);
  return { projects: Number(rows[0]!.n), bytes: Number(rows[0]!.bytes ?? 0), maxProjects: maxProjects(), maxBytes: maxUserBytes(), maxProjectBytes: maxProjectBytes() };
}

export async function listCloudProjects(db: Queryable, me: Me): Promise<CloudListResponse> {
  const { rows } = await db.query<Row>(`SELECT ${COLS} FROM cloud_projects WHERE owner_id = $1 ORDER BY updated_at DESC LIMIT 500`, [me.id]);
  return { projects: rows.map(summary), usage: await usage(db, me.id) };
}

export const saveSchema = z.object({
  file: z.string().min(2),
  /** Révision sur laquelle se base l'enregistrement (null : première sauvegarde depuis ce navigateur) */
  baseRevision: z.number().int().min(0).nullable(),
  /** Écrase la version en ligne même si elle a changé */
  force: z.boolean().default(false),
});
export type SaveInput = z.infer<typeof saveSchema>;

/** Valide et normalise le fichier (schéma complet du projet, images limitées aux formats autorisés). */
function normalize(file: string): { data: string; localId: string; title: string; cardCount: number } {
  if (Buffer.byteLength(file, "utf8") > maxProjectBytes()) throw new CommunityError(413, "too_large", `Projet trop volumineux (limite : ${Math.round(maxProjectBytes() / 1048576)} Mo, images comprises).`);
  let parsed;
  try {
    parsed = parseProjectFile(file);
  } catch (e) {
    throw invalid(e instanceof Error ? e.message : "Fichier de projet invalide.");
  }
  const data = serializeProjectFile(parsed.project, parsed.assetData);
  return { data, localId: parsed.project.id, title: parsed.project.title.slice(0, 200), cardCount: parsed.project.cards.length };
}

export async function saveCloudProject(db: Db, me: Me, input: SaveInput): Promise<CloudProjectSummary> {
  const n = normalize(input.file);
  const size = Buffer.byteLength(n.data, "utf8");
  return tx(db, async (c) => {
    // Verrou sur le compte : quotas cohérents même avec des enregistrements simultanés
    await c.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [me.id]);
    const existing = (await c.query<Row>(`SELECT ${COLS} FROM cloud_projects WHERE owner_id = $1 AND local_id = $2 FOR UPDATE`, [me.id, n.localId])).rows[0];
    const u = await usage(c, me.id);
    const bytesAfter = u.bytes - (existing?.size_bytes ?? 0) + size;
    if (bytesAfter > u.maxBytes) throw new CommunityError(413, "quota_exceeded", `Espace en ligne insuffisant (${Math.round(u.maxBytes / 1048576)} Mo par compte). Supprimez d'anciens projets en ligne.`);
    let row: Row;
    if (!existing) {
      if (u.projects >= u.maxProjects) throw new CommunityError(413, "quota_exceeded", `Nombre maximal de projets en ligne atteint (${u.maxProjects}).`);
      row = (await c.query<Row>(`INSERT INTO cloud_projects (owner_id, local_id, title, card_count, size_bytes, data) VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLS}`, [me.id, n.localId, n.title, n.cardCount, size, n.data])).rows[0]!;
    } else {
      if (!input.force && input.baseRevision !== existing.revision) throw new RevisionConflict(summary(existing));
      row = (await c.query<Row>(`UPDATE cloud_projects SET title = $2, card_count = $3, size_bytes = $4, data = $5, revision = revision + 1, updated_at = now() WHERE id = $1 RETURNING ${COLS}`, [existing.id, n.title, n.cardCount, size, n.data])).rows[0]!;
    }
    await c.query("INSERT INTO cloud_project_revisions (project_id, revision, title, card_count, size_bytes, data) VALUES ($1, $2, $3, $4, $5, $6)", [row.id, row.revision, n.title, n.cardCount, size, n.data]);
    await c.query("DELETE FROM cloud_project_revisions WHERE project_id = $1 AND revision <= $2", [row.id, row.revision - keptRevisions()]);
    return summary(row);
  });
}

export async function getCloudProject(db: Queryable, me: Me, id: string, revision?: number): Promise<{ summary: CloudProjectSummary; revision: number; file: string }> {
  assertId(id);
  const row = (await db.query<Row & { data: string }>(`SELECT ${COLS}, data FROM cloud_projects WHERE id = $1 AND owner_id = $2`, [id, me.id])).rows[0];
  if (!row) throw notFound("Projet introuvable.");
  if (revision === undefined || revision === row.revision) return { summary: summary(row), revision: row.revision, file: row.data };
  const rev = (await db.query<{ data: string }>("SELECT data FROM cloud_project_revisions WHERE project_id = $1 AND revision = $2", [id, revision])).rows[0];
  if (!rev) throw notFound("Révision introuvable (seules les dernières sont conservées).");
  return { summary: summary(row), revision, file: rev.data };
}

export async function listCloudRevisions(db: Queryable, me: Me, id: string): Promise<CloudRevision[]> {
  assertId(id);
  const own = await db.query("SELECT 1 FROM cloud_projects WHERE id = $1 AND owner_id = $2", [id, me.id]);
  if (!own.rowCount) throw notFound("Projet introuvable.");
  const { rows } = await db.query<{ revision: number; title: string; card_count: number; size_bytes: number; created_at: Date }>(
    "SELECT revision, title, card_count, size_bytes, created_at FROM cloud_project_revisions WHERE project_id = $1 ORDER BY revision DESC",
    [id],
  );
  return rows.map((r) => ({ revision: r.revision, title: r.title, cardCount: r.card_count, sizeBytes: r.size_bytes, createdAt: r.created_at.toISOString() }));
}

export async function deleteCloudProject(db: Queryable, me: Me, id: string): Promise<void> {
  assertId(id);
  const res = await db.query("DELETE FROM cloud_projects WHERE id = $1 AND owner_id = $2", [id, me.id]);
  if (!res.rowCount) throw notFound("Projet introuvable.");
}
