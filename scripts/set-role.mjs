#!/usr/bin/env node
/**
 * Donne un rôle à un compte (modérateur, administrateur ou utilisateur).
 * Usage : DATABASE_URL=postgres://… node scripts/set-role.mjs <pseudonyme> <moderator|admin|user>
 */
import pg from "pg";

const [username, role] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url || !username || !["moderator", "admin", "user"].includes(role ?? "")) {
  console.error("Usage : DATABASE_URL=postgres://… node scripts/set-role.mjs <pseudonyme> <moderator|admin|user>");
  process.exit(1);
}
const c = new pg.Client({ connectionString: url });
await c.connect();
try {
  const r = await c.query("UPDATE users SET role = $2, updated_at = now() WHERE lower(username) = lower($1) RETURNING id, username, role", [username, role]);
  if (!r.rowCount) {
    console.error(`Aucun compte avec le pseudonyme « ${username} ».`);
    process.exitCode = 1;
  } else {
    await c.query("INSERT INTO audit_log (action, details) VALUES ('set_role', $1)", [{ username: r.rows[0].username, role }]);
    console.log(`${r.rows[0].username} a maintenant le rôle « ${role} ».`);
  }
} finally {
  await c.end();
}
