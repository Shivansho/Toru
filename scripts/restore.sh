#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
archive=${1:?Run bash scripts/restore.sh backups/file.dump from the project root}
test -f "$archive"
compose=(docker compose --env-file .env.production -f docker-compose.prod.yml)
"${compose[@]}" exec -T postgres pg_restore --list < "$archive" > /dev/null
echo "This replaces the Toru database in the selected Compose project and clears sessions."
read -r -p "Type RESTORE to continue " confirm
[[ "$confirm" == RESTORE ]] || exit 1
"${compose[@]}" stop gateway api redis
"${compose[@]}" exec -T postgres pg_restore -U toru -d toru --no-owner --clean --if-exists --single-transaction < "$archive"
"${compose[@]}" up -d --wait
