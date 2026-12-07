#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "Uso: $0 <archivo_backup.sqlite> <ruta_destino_pokeworms.sqlite>" >&2
  exit 1
fi

BACKUP_SRC="$1"
TARGET_DB="$2"

if [ ! -f "$BACKUP_SRC" ]; then
  echo "Error: no existe el archivo de backup: $BACKUP_SRC" >&2
  exit 1
fi

# Verify no running process currently holds the SQLite database open (works with lsof, fuser, or pgrep on Alpine!)
if [ -f "$TARGET_DB" ]; then
  if command -v lsof >/dev/null 2>&1; then
    if lsof "$TARGET_DB" >/dev/null 2>&1; then
      echo "Error: el archivo $TARGET_DB está abierto por un proceso activo. Detén el servidor PokéWorms antes de restaurar." >&2
      exit 1
    fi
  elif command -v fuser >/dev/null 2>&1; then
    if fuser "$TARGET_DB" >/dev/null 2>&1; then
      echo "Error: el archivo $TARGET_DB está abierto por un proceso activo. Detén el servidor PokéWorms antes de restaurar." >&2
      exit 1
    fi
  elif command -v pgrep >/dev/null 2>&1; then
    if pgrep -f "dist-server/index.mjs|server/index.ts" >/dev/null 2>&1; then
      echo "Error: parece que el servidor PokéWorms sigue ejecutándose. Detenlo antes de restaurar $TARGET_DB." >&2
      exit 1
    fi
  fi
fi

TARGET_DIR="$(dirname "$TARGET_DB")"
mkdir -p "$TARGET_DIR"

if [ -f "$TARGET_DB" ]; then
  STAMP="$(date +%Y%m%d-%H%M%S)"
  cp "$TARGET_DB" "${TARGET_DB}.pre-restore-${STAMP}"
  echo "Copia de seguridad previa guardada en ${TARGET_DB}.pre-restore-${STAMP}"
fi

rm -f "${TARGET_DB}-wal" "${TARGET_DB}-shm"
cp "$BACKUP_SRC" "$TARGET_DB"
chmod 600 "$TARGET_DB"

# Preserve directory owner/group when executed as root so service user (e.g. pokeworms) can open the DB!
if [ "$(id -u)" -eq 0 ]; then
  OWNER_GROUP="$(stat -c '%u:%g' "$TARGET_DIR" 2>/dev/null || stat -f '%u:%g' "$TARGET_DIR" 2>/dev/null || true)"
  if [ -n "$OWNER_GROUP" ]; then
    chown "$OWNER_GROUP" "$TARGET_DB"
  fi
fi

echo "Base de datos restaurada correctamente desde $BACKUP_SRC -> $TARGET_DB"
