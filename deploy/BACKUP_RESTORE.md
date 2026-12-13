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

## 4. Reinicio total de cuentas ("todos empezamos igual")
Borra **todas** las cuentas y todo lo que cuelga de ellas: sesiones, amigos, solicitudes, historial, ranking ELO, insignias de temporada, actividad y guardados en la nube. Se conservan los baneos, los reportes, la temporada actual y la telemetría de equilibrio de armas.

Antes de borrar, el servidor crea `POKEWORMS_DATA_DIR/backups/prewipe-<fecha-hora>.sqlite`. Esa copia no entra en la rotación de 7 backups automáticos. Si la copia falla, no se borra nada.

Después, `/api/health` publica `progressEpoch`. Cada dispositivo que abra el juego con progreso anterior lo borra: nivel, desbloqueos, logros, historia, fósiles, misiones, reto diario, partida guardada y sesión. Después muestra el aviso «Nuevo comienzo». Se mantienen los ajustes (gráficos, sonido, idioma, controles), el tutorial completado, los esquemas de reglas y el nombre online. Si hay una partida en curso, el reinicio espera a que el jugador vuelva al menú.

1. Despliega esta versión del servidor y del cliente. Los dispositivos solo se limpian con un cliente que ya incluye la comprobación.
2. Abre un túnel SSH como en la sección 3.
3. Lanza el borrado. Si hay salas o jugadores conectados responde 409; espera, o añade `"force": true`:
   ```bash
   curl -fsS -X POST http://127.0.0.1:2567/api/admin/wipe-accounts \
     -H "X-Admin-Key: $ADMIN_API_KEY" -H 'Content-Type: application/json' \
     -d '{"confirm":"BORRAR TODAS LAS CUENTAS"}'
   ```
   La respuesta indica `backupPath`, `accountsDeleted` y `progressEpoch`.
4. Para deshacerlo, restaura `prewipe-*.sqlite` como en la sección 2. Los dispositivos que ya se limpiaron no recuperan su progreso local; lo recuperan al iniciar sesión, desde la nube restaurada.
