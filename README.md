# PokéWorms

Juego de artillería táctica 2D por turnos con terreno destructible píxel a píxel, 42 Poké-Worms, tabla de tipos elemental, clima dinámico, objetos equipables, evolución en combate, modo Foto, repeticiones deterministas y multijugador online autoritativo (Colyseus).

## Cómo se ve jugando

![Impacto de un ataque en una partida contra la CPU en Cueva Celeste](artifacts/combate-15/desktop-impact.jpg)

| Pantalla | Captura |
| --- | --- |
| Menú principal | [Ver captura](artifacts/polish-dec13-c/menu.webp) |
| Mapa del modo Historia | [Ver captura](artifacts/polish-dec13-c/historia.webp) |
| Los seis biomas | [Ver capturas](artifacts/polish-dec13-c/biomas.webp) |
| Terreno en calidad Ultra | [Ver captura en 2K](artifacts/terreno-2x-dic15/escritorio-2k-ultra.jpg) |
| Partida en horizontal con controles táctiles emulados | [Ver captura](artifacts/terreno-2x-dic15/movil-alto.jpg) |

## Requisitos
- Node.js `>= 22.13.0`

## Desarrollo local
```bash
npm ci
npm run dev          # Cliente Vite (http://localhost:5173)
npm run server       # Servidor Colyseus + API (http://localhost:2567)
npm run dev:online   # Cliente + Servidor a la vez
```

## Guía del proyecto

- [Historia y reglas de los capítulos](docs/modo-historia.md) y [salas online](docs/ONLINE.md).
- [Decisiones de desarrollo](artifacts/game-progress.md) y [últimas verificaciones](artifacts/final-evidence.md).
- Las auditorías, listas de recursos y planes de trabajo anteriores se conservan en [el archivo histórico](docs/historico/). Describen versiones pasadas. Para comprobar qué funciona hoy, consulta los scripts de `package.json` y las pruebas de cada área.

## Calidad y pruebas
```bash
npm test                  # Todas las pruebas de Vitest
npm test -- tests/story   # Solo campaña. También puedes elegir engine, game, online, renderer, server, ui o integration
npm run lint              # ESLint sobre src, tests y server
npx tsc -b                # Typecheck completo (app + tests)
npm run typecheck:server  # Typecheck del servidor
npm run build             # Build SPA producción -> dist/
npm run build:server      # Bundle servidor -> dist-server/index.mjs
```

## Online
Estructura del multijugador, modos de sala (incluida la Personalizada) y capacidad medida: ver [`docs/ONLINE.md`](docs/ONLINE.md).

## Despliegue en producción
- **Docker**: `docker compose up -d --build` (el servidor sirve automáticamente `dist/` + API + WebSockets en `127.0.0.1:2567` detrás de reverse proxy TLS).
- **systemd / PM2**: plantillas en `deploy/pokeworms.service` y `ecosystem.config.cjs`.
- **Variables recomendadas**: `TRUST_PROXY=true`, `ALLOWED_ORIGINS=https://tu-dominio`, `GUEST_TOKEN_SECRET`, `ADMIN_API_KEY`.
- **Backups y restauración**: ver `deploy/BACKUP_RESTORE.md` y `deploy/restore-db.sh`.
- **Privacidad y borrado de cuenta**: los jugadores registrados pueden eliminar su cuenta y todos sus datos vía `DELETE /api/auth/account` (verificado con contraseña).

## Licencia
MIT — ver `LICENSE`.
