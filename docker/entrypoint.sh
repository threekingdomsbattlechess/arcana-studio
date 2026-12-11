#!/bin/sh
# Applique les migrations (si une base est configurée) puis démarre le serveur.
set -e
if [ -n "$DATABASE_URL" ] && [ "${MIGRATE_ON_START:-true}" != "false" ]; then
  node db/migrate.mjs
fi
exec node server.js
