#!/usr/bin/env node
/**
 * PostgreSQL TEMPORAIRE pour les tests (jamais pour la production).
 * Crée un cluster jetable dans un dossier temporaire avec les binaires PostgreSQL installés
 * (initdb, pg_ctl), applique les migrations, puis le supprime à l'arrêt.
 *
 * Binaires : variable PG_BIN, sinon `pg_config --bindir`, sinon /usr/lib/postgresql/<version>/bin.
 * Exécuté en root (conteneurs), PostgreSQL refuse de démarrer : définir PG_RUN_AS=<utilisateur>.
 *
 * Usage en ligne de commande : PG_TEMP_PORT=55432 node scripts/pg-temp.mjs
 * (affiche l'URL et reste actif jusqu'à Ctrl+C).
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import pg from "pg";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "../db/migrate.mjs";

export function findPgBin() {
  const candidates = [];
  if (process.env.PG_BIN) candidates.push(process.env.PG_BIN);
  try {
    candidates.push(execFileSync("pg_config", ["--bindir"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim());
  } catch {
    /* pg_config absent */
  }
  const base = "/usr/lib/postgresql";
  if (fs.existsSync(base)) {
    for (const v of fs.readdirSync(base).sort((a, b) => Number(b) - Number(a))) candidates.push(path.join(base, v, "bin"));
  }
  for (const c of ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"]) candidates.push(c);
  return candidates.find((d) => d && fs.existsSync(path.join(d, "initdb")) && fs.existsSync(path.join(d, "pg_ctl"))) ?? null;
}

function run(bin, args, runAs) {
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  const [cmd, argv] = isRoot ? ["runuser", ["-u", runAs, "--", bin, ...args]] : [bin, args];
  const r = spawnSync(cmd, argv, { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${path.basename(bin)} a échoué : ${(r.stderr || r.stdout || "").trim()}`);
  return r.stdout;
}

/** Supprime les clusters temporaires abandonnés (processus tué brutalement) dont le serveur ne tourne plus. */
function removeStaleClusters() {
  for (const name of fs.readdirSync(os.tmpdir())) {
    if (!name.startsWith("arcana-pg-")) continue;
    const dir = path.join(os.tmpdir(), name);
    let alive = false;
    try {
      const pid = Number(fs.readFileSync(path.join(dir, "data", "postmaster.pid"), "utf8").split("\n")[0]);
      process.kill(pid, 0);
      alive = true;
    } catch {
      /* pas de serveur actif */
    }
    if (!alive) {
      try {
        if (Date.now() - fs.statSync(dir).mtimeMs > 60_000) fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* ignoré */
      }
    }
  }
}

/** @param {{ port?: number }} [opts] */
export async function startTempPostgres(opts = {}) {
  const bin = findPgBin();
  if (!bin) throw new Error("Binaires PostgreSQL introuvables (initdb, pg_ctl). Installez PostgreSQL ou définissez PG_BIN.");
  const port = opts.port ?? Number(process.env.PG_TEMP_PORT ?? 55432);
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  const runAs = process.env.PG_RUN_AS ?? "";
  if (isRoot && !runAs) throw new Error("PostgreSQL ne démarre pas en root : définissez PG_RUN_AS=<utilisateur non root>.");
  removeStaleClusters();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arcana-pg-"));
  if (isRoot) execFileSync("chown", ["-R", runAs, dir]);
  const data = path.join(dir, "data");
  run(path.join(bin, "initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-locale"], runAs);
  // PostgreSQL est lancé au premier plan (processus enfant) : s'il est tué avec son parent,
  // aucun serveur orphelin ne reste en arrière-plan.
  const args = ["-D", data, "-p", String(port), "-k", dir, "-c", "listen_addresses=127.0.0.1", "-c", "max_connections=100", "-c", "fsync=off"];
  const pgBin = path.join(bin, "postgres");
  // En root : lancé directement sous l'identité PG_RUN_AS (pas d'intermédiaire qui laisserait PostgreSQL orphelin).
  const ids = isRoot
    ? { uid: Number(execFileSync("id", ["-u", runAs], { encoding: "utf8" }).trim()), gid: Number(execFileSync("id", ["-g", runAs], { encoding: "utf8" }).trim()) }
    : {};
  const child = spawn(pgBin, args, { stdio: "ignore", cwd: dir, ...ids });
  const url = `postgres://postgres@127.0.0.1:${port}/postgres`;
  let exited = false;
  child.on("exit", () => (exited = true));
  for (let i = 0; ; i++) {
    if (exited) throw new Error(`PostgreSQL s'est arrêté au démarrage (port ${port} déjà utilisé ?).`);
    const c = new pg.Client({ connectionString: url });
    try {
      await c.connect();
      await c.end();
      break;
    } catch {
      await c.end().catch(() => undefined);
      if (i > 150) throw new Error("PostgreSQL ne répond pas.");
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  await migrate(url);
  let stopped = false;
  /** Arrêt rapide (SIGINT), attente de la fin du serveur, puis suppression du dossier temporaire. */
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    if (!exited) {
      const done = new Promise((r) => child.once("exit", r));
      child.kill("SIGINT");
      await Promise.race([done, new Promise((r) => setTimeout(r, 5000))]);
      if (!exited) child.kill("SIGKILL");
    }
    fs.rmSync(dir, { recursive: true, force: true });
  };
  /** Arrêt synchrone (sortie du processus) : signal seulement. */
  const kill = () => {
    if (!exited) child.kill("SIGINT");
  };
  return { url, stop, kill };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  startTempPostgres()
    .then(({ url, stop, kill }) => {
      console.log(`PostgreSQL temporaire prêt : ${url}`);
      const end = () => void stop().finally(() => process.exit(0));
      process.on("SIGINT", end);
      process.on("SIGTERM", end);
      process.on("exit", kill);
      setInterval(() => undefined, 1 << 30);
    })
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
