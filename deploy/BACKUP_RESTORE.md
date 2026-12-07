# PokéWorms — Copias de seguridad, restauración y administración

## 1. Base de datos SQLite y backups automáticos
El servidor guarda las cuentas, sesiones, amigos, ranking ELO e historial en `POKEWORMS_DATA_DIR/pokeworms.sqlite` (por defecto `./server/data/pokeworms.sqlite`).
`AccountStore` crea backups rotativos automáticos cada **6 a 24 horas** (cuando no hay salas activas, o al menos cada 24 h) en `POKEWORMS_DATA_DIR/backups/` con nombre `pokeworms-<fecha-hora>.sqlite`, conservando los **7 archivos más recientes**.

## 2. Restaurar desde un backup
1. **Detén el servidor primero** (`systemctl stop pokeworms`, `pm2 stop pokeworms-server` o `docker compose stop`).
2. Ejecuta el script de restauración (preserva permisos y propietario del directorio si se ejecuta como `root`):
   ```bash
   ./deploy/restore-db.sh /var/lib/pokeworms/backups/pokeworms-2026-12-07T12-00-00Z.sqlite /var/lib/pokeworms/pokeworms.sqlite
   ```
3. Arranca el servidor y verifica salud:
   ```bash
   curl -fsS http://127.0.0.1:2567/api/health
   ```

## 3. Administración segura detrás de Caddy
Caddy bloquea `/api/admin/*` hacia Internet por seguridad. Para consultar telemetría, logs o gestionar baneos:
1. Conéctate por SSH al servidor (o abre un túnel local: `ssh -L 2567:127.0.0.1:2567 usuario@tu-servidor`).
2. Consulta directamente contra loopback `127.0.0.1:2567` pasando `X-Admin-Key`:
   ```bash
   curl -fsS -H "X-Admin-Key: $ADMIN_API_KEY" http://127.0.0.1:2567/api/admin/telemetry
   curl -fsS -H "X-Admin-Key: $ADMIN_API_KEY" http://127.0.0.1:2567/api/health
   ```
