#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
BACKUP_DIR="$ROOT_DIR/memory_backups"
mkdir -p "$BACKUP_DIR"

TIMESTAMP="$(date +%Y-%m-%d_%H-%M)"
DEST="$BACKUP_DIR/MEMORY_${TIMESTAMP}.md"
cp "$ROOT_DIR/MEMORY.md" "$DEST"
echo "✅ Backup de memoria creado: $DEST"
