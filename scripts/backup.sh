#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
mkdir -p backups
compose=(docker compose --env-file .env.production -f docker-compose.prod.yml)
target="backups/toru_$(date -u +%Y%m%d_%H%M%S).dump"
temp=$(mktemp backups/.partial.XXXXXX)
trap 'rm -f "$temp"' EXIT
"${compose[@]}" exec -T postgres pg_dump -U toru -d toru --format=custom > "$temp"
"${compose[@]}" exec -T postgres pg_restore --list < "$temp" >/dev/null
mv "$temp" "$target"
echo "Backup saved to $target"
