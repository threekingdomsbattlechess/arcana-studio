/** Sauvegarde en ligne sur un VRAI PostgreSQL : propriété, conflits, révisions, quotas, validation, routes HTTP. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Me } from "@/lib/community/types";
import { createProject } from "@/lib/document/factory";
import { parseProjectFile, serializeProjectFile } from "@/lib/document/serialize";
import type { Project } from "@/lib/document/types";
import { createTestDatabase, hasPg } from "../../../test/pg";
import { poolFor, type Db } from "../community/db";
import { createSession, register } from "../community/auth";
import { deleteCloudProject, getCloudProject, listCloudProjects, listCloudRevisions, saveCloudProject } from "./projects";
import { GET as listRoute, POST as saveRoute } from "@/app/api/cloud/projects/route";
import { GET as getRoute } from "@/app/api/cloud/projects/[id]/route";

let db: Db;
let drop: () => Promise<void>;
let seq = 0;
const user = (n = `nuage${++seq}`): Promise<Me> => register(db, { email: `${n.toLowerCase()}@exemple.test`, username: n, password: "motdepasse-solide" });
const file = (p: Project, assets: Record<string, string> = {}) => serializeProjectFile(p, assets);

describe.skipIf(!hasPg)("sauvegarde en ligne (PostgreSQL réel)", () => {
  beforeAll(async () => {
    const t = await createTestDatabase();
    drop = t.drop;
    db = poolFor(t.url);
    process.env.DATABASE_URL = t.url;
    process.env.COMMUNITY_RATE_LIMIT_PER_MINUTE = "10000";
  });
  afterAll(async () => {
    await db?.end();
    await drop?.();
  });

  it("enregistre, met à jour avec révisions et rouvre exactement le projet", async () => {
    const me = await user();
    const p = createProject("Royaumes");
    const s1 = await saveCloudProject(db, me, { file: file(p), baseRevision: null, force: false });
    expect(s1).toMatchObject({ title: "Royaumes", revision: 1, cardCount: 1, localId: p.id });
    const p2: Project = { ...p, title: "Royaumes v2", cards: [...p.cards, { ...structuredClone(p.cards[0]!), id: "c_deux", faces: p.cards[0]!.faces.map((f) => ({ ...structuredClone(f), id: `${f.id}_2` })) }] };
    const s2 = await saveCloudProject(db, me, { file: file(p2), baseRevision: 1, force: false });
    expect(s2).toMatchObject({ id: s1.id, revision: 2, cardCount: 2, title: "Royaumes v2" });
    const latest = await getCloudProject(db, me, s1.id);
    expect(parseProjectFile(latest.file).project).toEqual(p2);
    const old = await getCloudProject(db, me, s1.id, 1);
    expect(parseProjectFile(old.file).project.title).toBe("Royaumes");
    expect((await listCloudRevisions(db, me, s1.id)).map((r) => r.revision)).toEqual([2, 1]);
    const list = await listCloudProjects(db, me);
    expect(list.projects).toHaveLength(1);
    expect(list.usage.projects).toBe(1);
    expect(list.usage.bytes).toBe(s2.sizeBytes);
  });

  it("détecte les conflits de révision, et l'écrasement volontaire fonctionne", async () => {
    const me = await user();
    const p = createProject("Conflit");
    await saveCloudProject(db, me, { file: file(p), baseRevision: null, force: false });
    await saveCloudProject(db, me, { file: file({ ...p, title: "Depuis le PC" }), baseRevision: 1, force: false });
    // Un autre navigateur qui se base encore sur la révision 1
    await expect(saveCloudProject(db, me, { file: file({ ...p, title: "Depuis la tablette" }), baseRevision: 1, force: false })).rejects.toMatchObject({ status: 409, code: "revision_conflict", details: { current: { revision: 2, title: "Depuis le PC" } } });
    // Première sauvegarde depuis un navigateur qui ne connaît pas la copie en ligne : conflit aussi
    await expect(saveCloudProject(db, me, { file: file(p), baseRevision: null, force: false })).rejects.toMatchObject({ code: "revision_conflict" });
    const forced = await saveCloudProject(db, me, { file: file({ ...p, title: "Depuis la tablette" }), baseRevision: 1, force: true });
    expect(forced).toMatchObject({ revision: 3, title: "Depuis la tablette" });
  });

  it("enregistrements simultanés : une seule réussit sur la même révision", async () => {
    const me = await user();
    const p = createProject("Course");
    await saveCloudProject(db, me, { file: file(p), baseRevision: null, force: false });
    const results = await Promise.allSettled([1, 2, 3, 4].map((i) => saveCloudProject(db, me, { file: file({ ...p, title: `Course ${i}` }), baseRevision: 1, force: false })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected" && (r.reason as { code?: string }).code === "revision_conflict")).toHaveLength(3);
  });

  it("chaque compte ne voit et ne modifie que ses projets", async () => {
    const a = await user();
    const b = await user();
    const s = await saveCloudProject(db, a, { file: file(createProject("Secret")), baseRevision: null, force: false });
    await expect(getCloudProject(db, b, s.id)).rejects.toMatchObject({ status: 404 });
    await expect(listCloudRevisions(db, b, s.id)).rejects.toMatchObject({ status: 404 });
    await expect(deleteCloudProject(db, b, s.id)).rejects.toMatchObject({ status: 404 });
    expect((await listCloudProjects(db, b)).projects).toHaveLength(0);
    // Le même identifiant local chez un autre compte crée une copie distincte
    const p = parseProjectFile((await getCloudProject(db, a, s.id)).file).project;
    const sb = await saveCloudProject(db, b, { file: file(p), baseRevision: null, force: false });
    expect(sb.id).not.toBe(s.id);
    await deleteCloudProject(db, a, s.id);
    await expect(getCloudProject(db, a, s.id)).rejects.toMatchObject({ status: 404 });
    expect((await db.query("SELECT count(*)::int AS n FROM cloud_project_revisions WHERE project_id = $1", [s.id])).rows[0].n).toBe(0);
  });

  it("valide le fichier côté serveur et applique les quotas", async () => {
    const me = await user();
    await expect(saveCloudProject(db, me, { file: "{pas du json", baseRevision: null, force: false })).rejects.toMatchObject({ status: 400 });
    await expect(saveCloudProject(db, me, { file: JSON.stringify({ kind: "arcana-studio-project", formatVersion: 4, project: { id: "x" } }), baseRevision: null, force: false })).rejects.toMatchObject({ status: 400 });
    // Images : seuls les formats autorisés sont conservés
    const p = createProject("Images");
    const saved = await saveCloudProject(db, me, { file: file(p, {}).replace('"assetData":{}', '"assetData":{"x":"javascript:alert(1)"}'), baseRevision: null, force: false });
    expect((await getCloudProject(db, me, saved.id)).file).not.toContain("javascript:");
    process.env.CLOUD_MAX_PROJECTS = "1";
    try {
      await expect(saveCloudProject(db, me, { file: file(createProject("Deuxième")), baseRevision: null, force: false })).rejects.toMatchObject({ status: 413, code: "quota_exceeded" });
    } finally {
      delete process.env.CLOUD_MAX_PROJECTS;
    }
    process.env.CLOUD_MAX_PROJECT_MB = "0.0001";
    try {
      await expect(saveCloudProject(db, me, { file: file(createProject("Gros")), baseRevision: null, force: false })).rejects.toMatchObject({ status: 413, code: "too_large" });
    } finally {
      delete process.env.CLOUD_MAX_PROJECT_MB;
    }
  });

  it("ne garde que les dernières révisions", async () => {
    process.env.CLOUD_REVISIONS = "3";
    try {
      const me = await user();
      const p = createProject("Révisions");
      let rev: number | null = null;
      let id = "";
      for (let i = 0; i < 6; i++) {
        const s = await saveCloudProject(db, me, { file: file({ ...p, title: `R${i}` }), baseRevision: rev, force: false });
        rev = s.revision;
        id = s.id;
      }
      expect((await listCloudRevisions(db, me, id)).map((r) => r.revision)).toEqual([6, 5, 4]);
      await expect(getCloudProject(db, me, id, 1)).rejects.toMatchObject({ status: 404 });
    } finally {
      delete process.env.CLOUD_REVISIONS;
    }
  });

  it("routes HTTP : connexion requise, anti-CSRF, conflit renvoyé au client", async () => {
    const me = await user();
    const { token } = await createSession(db, me.id);
    const req = (url: string, init: RequestInit = {}) => new Request(`http://localhost${url}`, init);
    const auth = { cookie: `arcana_session=${token}` };
    expect((await listRoute(req("/api/cloud/projects"))).status).toBe(401);
    const body = JSON.stringify({ file: file(createProject("HTTP")), baseRevision: null });
    expect((await saveRoute(req("/api/cloud/projects", { method: "POST", body, headers: auth }))).status).toBe(403);
    const res = await saveRoute(req("/api/cloud/projects", { method: "POST", body, headers: { ...auth, "x-arcana-request": "1", "content-type": "application/json" } }));
    expect(res.status).toBe(200);
    const { project } = (await res.json()) as { project: { id: string } };
    const again = await saveRoute(req("/api/cloud/projects", { method: "POST", body, headers: { ...auth, "x-arcana-request": "1" } }));
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ code: "revision_conflict", current: { id: project.id, revision: 1 } });
    const got = await getRoute(req(`/api/cloud/projects/${project.id}`, { headers: auth }), { params: Promise.resolve({ id: project.id }) });
    expect(got.status).toBe(200);
    expect(((await got.json()) as { revision: number }).revision).toBe(1);
    const bad = await getRoute(req(`/api/cloud/projects/${project.id}?revision=abc`, { headers: auth }), { params: Promise.resolve({ id: project.id }) });
    expect(bad.status).toBe(400);
  });
});
