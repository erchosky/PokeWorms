# Online: estructura

Servidor autoritativo (Colyseus): el servidor simula la partida a 60 Hz y manda deltas a 20 Hz;
los clientes solo dibujan lo que reciben (con predicción local de tu propio gusano).

## Modos de sala

| Modo | Jugadores | Equipos | Uso |
| --- | --- | --- | --- |
| `1v1` | 2 | Rojo / Azul | Cola, ranked, salas, torneos |
| `4v4` | 8 | Rojo / Azul | Cola, ranked, grupos, salas |
| `custom` (Personalizada) | hasta 10 | hasta 10 colores, máx. 5 por equipo | Solo salas privadas con amigos, nunca ranked |

En la personalizada cada jugador entra en su propio equipo (todos contra todos) y puede unirse al
de otro. El anfitrión decide los gusanos por jugador (1-5), si se igualan los equipos y dónde van
los bots (por equipo, equipos CPU, «Rellenar con bots» o «Sin bots»). Tope: 30 gusanos en el mapa.

## Dónde está cada cosa

```
src/net/teams/                 Reglas compartidas (servidor y cliente)
  roomModes.ts                 1v1 / 4v4 / custom, capacidades, etiquetas
  teamStyles.ts                color, nombre e id de motor de cada equipo (team_<índice + 1>)
  customRules.ts               límites de la personalizada y gusanos por equipo
  customBots.ts                bots colocados por el anfitrión
  customPlan.ts                planCustomTeams: los equipos resultantes (lo usan servidor Y sala)

server/rooms/match/
  customRoom.ts                reglas de sala de la personalizada: plazas, ir solo, bots, ajustes
  lobbyState.ts / lobbyHandlers.ts   lobby genérico (delegan en customRoom para la personalizada)
  teams/                       constructores de equipos para el motor (funciones puras)
    index.ts                   buildMatchTeams: punto de entrada al lanzar una partida
    twoSidedTeams.ts           1v1 / 4v4 / duelos de torneo
    customTeams.ts             personalizada, a partir de planCustomTeams
    members.ts                 gusanos de un equipo (humanos + bots intercalados)
    skinPicker.ts              especies sin repetir en la partida

src/ui/online/hub/teams/       Equipos en la sala
  LobbyTeamsBoard.tsx          elige el tablero según el modo
  TwoSidedTeamsBoard.tsx       Rojo contra Azul
  CustomTeamsBoard.tsx         personalizada: equipos, ir solo, controles de bots
  CustomTeamCard.tsx           un equipo de la personalizada
  CustomRulesFields.tsx        gusanos por jugador e igualar equipos
  LobbyPlayerRow.tsx           fila de un entrenador

src/net/client/snapshotPlayout.ts   búfer anti-jitter del cliente (paquetes a ritmo constante)
server/serverMetrics.ts             retraso del bucle de eventos y CPU (/api/health)
scripts/loadTest.ts                 prueba de carga: npm run loadtest
```

## Tests

- `tests/online/onlineTeams.test.ts`: reglas compartidas (modos, gusanos, bots, plan).
- `tests/online/teamBuilders.test.ts`: constructores de equipos del servidor.
- `tests/online/customRoom.test.ts`: personalizada de punta a punta por WebSocket.
- `tests/ui/customLobbyUi.test.tsx`: tablero de la sala renderizado.
- `tests/online/snapshotPlayout.test.ts`: búfer anti-jitter.

## Capacidad medida

`npm run loadtest -- --players 100 --per-room 5 --worms 5`: 100 jugadores en 20 partidas con 30
gusanos cada una usan ~13 % de un núcleo, sin tirones. Si el proceso se satura, deja de abrir
salas nuevas en vez de ralentizar las que están en marcha.
