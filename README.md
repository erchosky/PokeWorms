# PokéWorms

Juego de artillería táctica 2D por turnos con terreno destructible píxel a píxel, 40 Poké-Worms, tabla de tipos elemental, clima dinámico, objetos equipables, evolución en combate, modo Foto, repeticiones deterministas y multijugador online autoritativo (Colyseus).

## Requisitos
- Node.js `>= 22.13.0`

## Desarrollo local
```bash
npm ci
npm run dev          # Cliente Vite (http://localhost:5173)
npm run server       # Servidor Colyseus + API (http://localhost:2567)
npm run dev:online   # Cliente + Servidor a la vez
```

## Calidad y pruebas
```bash
npm test                  # 13 suites Vitest (física, determinismo, seguridad, online, UI jsdom)
npm run lint              # ESLint sobre src, tests y server
npx tsc -b                # Typecheck completo (app + tests)
npm run typecheck:server  # Typecheck del servidor
npm run build             # Build SPA producción -> dist/
npm run build:server      # Bundle servidor -> dist-server/index.mjs
```

## Despliegue en producción
- **Docker**: `docker compose up -d --build` (el servidor sirve automáticamente `dist/` + API + WebSockets en `127.0.0.1:2567` detrás de reverse proxy TLS).
- **systemd / PM2**: plantillas en `deploy/pokeworms.service` y `ecosystem.config.cjs`.
- **Variables recomendadas**: `TRUST_PROXY=true`, `ALLOWED_ORIGINS=https://tu-dominio`, `GUEST_TOKEN_SECRET`, `ADMIN_API_KEY`.
- **Backups y restauración**: ver `deploy/BACKUP_RESTORE.md` y `deploy/restore-db.sh`.
- **Privacidad y borrado de cuenta**: los jugadores registrados pueden eliminar su cuenta y todos sus datos vía `DELETE /api/auth/account` (verificado con contraseña).

## Licencia
MIT — ver `LICENSE`.
