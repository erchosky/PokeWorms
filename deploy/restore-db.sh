#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "Uso: $0 <archivo_backup.db> <ruta_destino_pokeworms.db>" >&2
  exit 1
fi

BACKUP_SRC="$1"
TARGET_DB="$2"

if [ ! -f "$BACKUP_SRC" ]; then
  echo "Error: no existe el archivo de backup: $BACKUP_SRC" >&2
  exit 1
fi

if [ -f "$TARGET_DB" ]; then
  STAMP="$(date +%Y%m%d-%H%M%S)"
  cp "$TARGET_DB" "${TARGET_DB}.pre-restore-${STAMP}"
  echo "Copia de seguridad previa guardada en ${TARGET_DB}.pre-restore-${STAMP}"
fi

rm -f "${TARGET_DB}-wal" "${TARGET_DB}-shm"
cp "$BACKUP_SRC" "$TARGET_DB"
chmod 600 "$TARGET_DB"
echo "Base de datos restaurada correctamente desde $BACKUP_SRC -> $TARGET_DB"
