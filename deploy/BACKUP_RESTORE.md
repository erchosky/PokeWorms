# PokéWorms — Copias de seguridad, restauración y monitorización

## 1. Base de datos SQLite y backups automáticos
El servidor guarda las cuentas, sesiones, amigos, ranking ELO e historial en `POKEWORMS_DATA_DIR/pokeworms.db` (por defecto `./server/data/pokeworms.db`).
`AccountStore` crea backups rotativos diarios en `POKEWORMS_DATA_DIR/backups/` (conserva los últimos 7 días).

## 2. Restaurar desde un backup
1. Detén el proceso del servidor (`systemctl stop pokeworms`, `pm2 stop pokeworms-server` o `docker compose stop`).
2. Ejecuta el script de restauración:
   ```bash
   ./deploy/restore-db.sh /var/lib/pokeworms/backups/pokeworms-YYYY-MM-DD.db /var/lib/pokeworms/pokeworms.db
   ```
3. Arranca el servidor y verifica salud:
   ```bash
   curl -fsS http://127.0.0.1:2567/api/health
   ```

## 3. Monitorización y alertas recomendadas
- **Endpoint de salud**: `GET /api/health` devuelve `{ ok, protocolVersion, seasonId, activeRooms, onlinePlayers, queue1v1, queue4v4 }` (y con `X-Admin-Key`: `uptimeSeconds`, `memoryMb`, `avgTickMs`, `p95TickMs`, `p99TickMs`, `maxTickMs`).
- **Telemetría de balance y errores de cliente**: `GET /api/admin/telemetry` (requiere `X-Admin-Key`).
- Configura un monitor externo (Uptime Kuma, Healthchecks.io o Prometheus Blackbox) cada 30 s contra `/api/health` con alerta si falla 2 veces seguidas o si `p95TickMs > 12`.
