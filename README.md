# PokéWorms

**Artillería por turnos donde el terreno se rompe y los gusanos son Pokémon.**

![Menú principal de PokéWorms con sus modos de juego](docs/capturas/menu.webp)

| Estado | Dónde funciona | Hecho con |
| --- | --- | --- |
| 👌🏼 Hecho y funcionando | Navegador, escritorio y móvil en horizontal | TypeScript, React, Three.js y Colyseus |

¿Qué pasa si mezclas Worms y Pokémon? Empecé por esa idea y acabó siendo un juego de artillería táctica 2D por turnos con terreno destructible píxel a píxel, 42 Poké-Worms, tipos elementales, clima dinámico, objetos equipables y evolución en combate.

Puedes jugar contra la máquina, seguir el modo historia o montar una partida online.

> Proyecto de fans, sin afiliación con Nintendo, The Pokémon Company ni Team17.

[Así se ve](#así-se-ve) · [Qué puedes hacer](#qué-puedes-hacer) · [Requisitos](#requisitos) · [Cómo arrancarlo](#cómo-arrancarlo) · [Online](#online) · [Despliegue en producción](#despliegue-en-producción) · [Guía del proyecto](#guía-del-proyecto) · [Pruebas](#pruebas)

## Así se ve

**En plena partida**

![Un disparo explota sobre una isla de Cueva Celeste](docs/capturas/partida.webp)

**Modo Historia**

![Mapa del primer capítulo](docs/capturas/historia.webp)

**Partida personalizada**

![Selector de equipos, bioma y relieve](docs/capturas/personalizada.webp)

**Pokédex**

![Fichas de los 42 Poké-Worms](docs/capturas/pokedex.webp)

**Con controles táctiles**

![Partida en un móvil en horizontal](docs/capturas/movil-partida.webp)

**Un turno en movimiento**

![Animación de un turno completo](docs/capturas/turno.gif)

*Capturas de la compilación local. El móvil está emulado en Chrome y la animación es de una versión anterior.*

## Qué puedes hacer

- **Partida rápida:** 3 contra 3 frente a la CPU, sin preparar nada.
- **Historia:** el juego de Gloomworm, por actos y capítulos con mapa de salas.
- **Multijugador:** en el mismo equipo o en salas online con servidor autoritativo.
- **Reto diario:** una regla especial cada día.
- **Personalizada:** eliges equipos, bioma, relieve y reglas.
- **Pokédex:** los 42 personajes, sus habilidades y la tabla de tipos.
- **Modo Foto y repeticiones** para revivir la jugada.

## Requisitos

- Node.js `>= 22.13.0`

## Cómo arrancarlo

```bash
npm ci
npm run dev          # Cliente Vite (http://localhost:5173)
npm run server       # Servidor Colyseus + API (http://localhost:2567)
npm run dev:online   # Cliente + Servidor a la vez
```

## Online

Estructura del multijugador, modos de sala (incluida la Personalizada) y capacidad medida: ver [`docs/ONLINE.md`](docs/ONLINE.md).

## Despliegue en producción

- **Docker**: `docker compose up -d --build` (el servidor sirve automáticamente `dist/` + API + WebSockets en `127.0.0.1:2567` detrás de reverse proxy TLS).
- **systemd / PM2**: plantillas en `deploy/pokeworms.service` y `ecosystem.config.cjs`.
- **Variables recomendadas**: `TRUST_PROXY=true`, `ALLOWED_ORIGINS=https://tu-dominio`, `GUEST_TOKEN_SECRET`, `ADMIN_API_KEY`.
- **Backups y restauración**: ver `deploy/BACKUP_RESTORE.md` y `deploy/restore-db.sh`.
- **Privacidad y borrado de cuenta**: los jugadores registrados pueden eliminar su cuenta y todos sus datos vía `DELETE /api/auth/account` (verificado con contraseña).

## Guía del proyecto

- [Historia y reglas de los capítulos](docs/modo-historia.md) y [salas online](docs/ONLINE.md).
- Las auditorías, listas de recursos y planes de trabajo anteriores se conservan en [el archivo histórico](docs/historico/). Describen versiones pasadas. Para comprobar qué funciona hoy, consulta los scripts de `package.json` y las pruebas de cada área.

## Pruebas

```bash
npm test                  # Todas las pruebas de Vitest
npm test -- tests/story   # Solo campaña. También puedes elegir engine, game, online, renderer, server, ui o integration
npm run lint              # ESLint sobre src, tests y server
npx tsc -b                # Typecheck completo (app + tests)
npm run typecheck:server  # Typecheck del servidor
npm run build             # Build SPA producción -> dist/
npm run build:server      # Bundle servidor -> dist-server/index.mjs
```

## Licencia

MIT — ver `LICENSE`.
