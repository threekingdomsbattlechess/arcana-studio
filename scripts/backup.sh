#!/bin/sh
# Sauvegarde de la base PostgreSQL (comptes, cadres, projets en ligne) dans ./backups.
# Usage avec docker compose :  sh scripts/backup.sh
# Restauration :               gunzip -c backups/arcana-AAAAMMJJ-HHMMSS.sql.gz | docker compose exec -T postgres psql -U arcana -d arcana
set -e
mkdir -p backups
f="backups/arcana-$(date +%Y%m%d-%H%M%S).sql.gz"
docker compose exec -T postgres pg_dump -U arcana -d arcana --no-owner | gzip > "$f"
echo "Sauvegarde écrite : $f"
