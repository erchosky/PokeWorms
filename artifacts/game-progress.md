# PokéWorms · 12 de diciembre de 2026

Objetivo de esta revisión: analizar la legibilidad en combate y cerrar el reto de tipos iniciado en Práctica. Mantener el estilo ilustrado, los recursos locales y el motor de turnos. Sin generación externa.

El jugador elige ataque, ajusta ángulo y potencia y busca un impacto con ventaja. En la isla de práctica los tres objetivos se curan en cada turno. Fallar cuesta otro intento, sin reloj ni límite de munición. El reto básico admite cualquier daño. El dominio requiere una ventaja por tipo en la misma ronda de práctica.

Verificación prevista en Chrome de escritorio y en vista apaisada táctil. Comprobar disparo, cambio de turno, reinicio y récord. Sin trabajos externos pendientes.

Terminado el reto y la revisión. El reinicio limpia las estrellas del intento y el menú conserva el máximo. Se corrigió el solapamiento táctil y se validaron ambos informes. Ver [resultados y siguientes mediciones](final-evidence.md). Sin procesos de generación pendientes.

## Rendimiento en Alto y Ultra · 12 de diciembre, tarde

Petición: ganar fluidez en Alto y Ultra sin perder calidad. Alcance limitado a la presentación (`src/renderer`, `src/ui/match`) y al codificador RLE compartido, cuya salida no cambia.

Decisiones:

- La luz y la deformación de los personajes se hacen en un solo pase de GPU y se copian GPU a GPU. Se elimina `readPixels`. Se descartó la lectura asíncrona con PBO: en Chrome `getBufferSubData` también esperaba al proceso de GPU y empeoró Ultra a 4K.
- El terreno se dibuja con suavizado `medium`. El bicúbico de `high` costaba unos 20 ms de GPU por fotograma a 4K. La nitidez medida no empeora y en vista alejada la imagen es idéntica.
- Los objetos y armas preparados al vuelo usan un lienzo de CPU (`willReadFrequently`). Se evita una espera de 100 ms por la lectura.
- El escalado adaptativo ignora la carga inicial y los límites de refresco estables (30 Hz por batería). Antes recortaba la resolución al 75 % sin ganar fotogramas.
- La codificación RLE salta cuatro bytes por paso. El autoguardado se mueve a `requestIdleCallback`.

Resultados en [final-evidence.md](final-evidence.md#rendimiento-en-alto-y-ultra).

## Multijugador, reloj y pantalla completa · 13 de diciembre

Petición: partidas online sin tirones, enemigos que a veces no se veían en la sala privada personalizada, reloj inferior izquierdo poco legible y pérdida de calidad al salir de pantalla completa. Alcance: red (`src/net`, `server/rooms/match`, delta de `src/engine/game/networkSnapshot.ts`), HUD (`src/ui/GameHUD.tsx`) y escalado de `src/ui/match/MatchView.tsx`. La simulación determinista no cambia.

Decisiones:

- Los deltas solo llevan lo que cambió desde la emisión anterior. Los que llegaban antes de montar la vista se perdían sin más y nunca se repetían. Ahora el cliente cuenta los fotogramas recibidos desde el último `match_init` y, si la vista se monta con un `match_init` viejo, pide un estado completo.
- Cada segundo el delta del servidor es también un fotograma clave de gusanos (posición, vida, `alive`, orientación, animación) y del turno. Corrige cualquier desincronización en ≤1 s por unos cientos de bytes.
- Búfer de reproducción: suelo de 60 ms (antes 20) y crecimiento 0,25 (antes 0,15) solo mientras se mira. Al controlar el propio gusano sigue sin retardo. Absorbe un pico de 20 → 70 ms sin congelar.
- El ping mostrado es la mediana de los 3 últimos sondeos con reloj monotónico, cada 2 s.
- El reloj de turno muestra segundos hasta 99 sin encogerse. El reloj de ajedrez por equipo pasa de 10 px a 13 px, dorado en el turno propio y rojo bajo 20 s.
- El escalado adaptativo guarda un presupuesto de píxeles en lugar de un DPR. Al salir de pantalla completa la ventana recupera la resolución al momento. Redimensionar ya no cuenta como FPS bajos.

Resultados en [final-evidence.md](final-evidence.md#multijugador-reloj-y-pantalla-completa).

## Servidor: auditoría, mejoras y refactor · 13 de diciembre

Petición: auditar el servidor y aplicar todas las mejoras, refactor incluido. Alcance: `server/`, `src/engine/terrain/detachedChunks.ts` (mismo resultado, más rápido) e interpolación del cliente en `src/engine/game/networkApply.ts`. Otra sesión trabaja a la vez en el modo historia (`src/engine/*`, `src/data/story`). Se evitó tocar sus archivos.

Decisiones:

- Margen de reconexión de 6 s (`afkTracker.ts`). Una desconexión no consentida solo marca los gusanos como desconectados. La CPU entra al acabar el margen. Salir a propósito la activa al instante.
- 30 Hz en `ACTION_ACTIVE`, `SETTLING` y `DAMAGE_RESOLUTION`; 20 Hz en el resto. El fotograma clave sigue cada 60 ticks. El cliente baja el mínimo de su intervalo de interpolación de 45 a 30 ms.
- La primera explosión de cada partida clasificaba el mapa entero sin optimizar (5–10 ms de tick). La clasificación pasa a una función propia con salida temprana. La huella de simulación es idéntica.
- Precalentamiento del motor al arrancar (~90 ms) y un único temporizador de 60 Hz para todas las salas (`tickScheduler.ts`). Si una sala falla, las demás siguen.
- Refactor: `MatchNetSync` (historial de cráteres, cola de eventos, cadencia, payloads) y `AfkTracker` sustituyen 17 campos sueltos de la sala. `finishMatch()` sale del tick y los desempates de torneo pasan a `TournamentManager.resolveDuelWinner`. `onMatchMessage()` unifica las comprobaciones de los manejadores. `refuse()` agrupa los rechazos de `onAuth`. Los límites `allowWindow` y `allowCooldown` se integran en `RoomMessageGuard` como tipos `lenient`, que no suman avisos de spam. Se elimina `initialMatchInitSent`, que nunca se leía.

Resultados en [final-evidence.md](final-evidence.md#servidor-auditoría-mejoras-y-refactor).

## Modo historia · capítulo 1 · 13 de diciembre

Petición: un modo historia que no sea monótono ni una copia del online, con el diseño de los capítulos 1 a 5 y el capítulo 1 construido. Diseño completo en [docs/modo-historia.md](../docs/modo-historia.md). Skills leídas: threejs-game-director y threejs-gameplay-systems (con `genre-design.md`).

Decisiones:

- Regla de oro: el online es justo, la historia es una trampa. Mapas hechos a mano, objetivos variados (jaulas, efigies, jefe por fases), giros de Gloomworm a mitad de partida, mapa con bifurcación, vida persistente, 3 estrellas, apuestas a cambio de fichas y pista / modo relajado tras dos derrotas.
- `StoryRuntime` vive dentro de `GameEngine` solo si `MatchConfig.story` existe. Es determinista y no usa el guardado local. Las rondas siguen al jugador. La huella de simulación de las partidas normales no cambia.
- Ajustes tras simular CPU contra CPU: los enemigos de cada nivel tienen un arsenal temático limitado, hay crestas que frenan empujones en el lado del jugador, el jefe es pesado y Gloomworm lo saca del agua con penalización (salvo que su zona esté inundada), y desde la ronda 14 el agua sube para que ningún nivel se atasque.

Verificación: 24 pruebas nuevas (`tests/storyMode.test.ts`) y la suite completa en verde. Lint, comprobación del servidor y compilación limpios. 1-1 jugado de principio a fin en el navegador a 1280×720 con carga y disparo por teclado. Pendiente: vista horizontal de móvil (740×360) y jugar 1-2 a 1-5 en el navegador.

## Modo historia · auditoría de los capítulos 1 a 20 · 13 de diciembre, tarde

Petición: auditar y depurar los capítulos. Skills leídas: threejs-game-director (develop-web-game no se usó). Nueva prueba `tests/storyAudit.test.ts`: datos y referencias de los 100 niveles, colocación sobre terreno seco y regresiones de cada fallo. Simulación CPU contra CPU de los 100 niveles con tres semillas, con el jugador abriendo la partida.

Fallos corregidos:

- La estrella «recoge todas las cajas» contaba las cajas trampa: era imposible en 6-3B, 8-2 y 19-3B.
- Un enemigo empujado o caminando sobre una caja del objetivo se la quedaba y el nivel se perdía al momento con «la marea se ha llevado las cajas» (8-2 en la ronda 1). Las cajas del objetivo y las armas robadas solo las recogen tus gusanos, y la IA enemiga ya no va a por ellas.
- En los puzles sin reloj, llegar a la bandera a pie no terminaba el nivel: el turno solo se cerraba disparando. Eso hacía imposibles las estrellas de 0 disparos (9-3B, 10-3B, 17-3B) y podía bloquear la partida sin armas que cerraran el turno. Ahora el nivel se resuelve en cuanto se cumplen los objetivos durante el turno.
- Rescate del jefe: la comprobación de terreno seco tenía el signo al revés y lo dejaba en el fondo del mar. En 11-5 un disparo que destruía su plataforma lo «rescataba» cinco veces seguidas hasta matarlo. Ahora vuelve a su casa (respetando `fromY`), a sus saltos o al suelo seco más cercano. Los saltos, reubicaciones y marcas respetan las plataformas flotantes, y los intercambios conservan el piso de cada gusano.
- El HUD mostraba un número congelado en vez de ∞ en los puzles sin reloj.
- El texto de la estrella de 0 o 1 disparos («Usa 0 disparos o menos»).

Sin cambios de diseño: el protegido de 9-3A aparece pegado al resto del equipo (20 px) y una explosión lo alcanza junto a ellos. Queda como decisión de diseño.

No verificado: los 18 puzles 3B no los puede jugar la CPU (no dispara sin enemigos). Están cubiertos por los datos, la munición y las pruebas de bandera de 3-3B y 9-3B, pero no se han resuelto de principio a fin.

## Historia: solapamientos, recompensas, escenas y carga diferida · 13 de diciembre, tarde

Petición: corregir el fallo P0-1 (UI encima de controles en Historia/Arsenal a 1280×720 y 812×375), anunciar los gusanos que desbloquea la XP de historia, hacer que la historia cuente para logros y misiones, darle escenas, finales y un acceso «Continuar», y aligerar el chunk inicial. Skills leídas: threejs-game-director y threejs-game-ui-designer. Hubo dos editores más trabajando a la vez en el repo (la sesión «Auditoría del juego y pendientes» y otro no identificado), coordinado por mensajes.

Decisiones:

- El rastreador de objetivos y la barra del jefe entran en el flujo del HUD (columna derecha y columna central). Ya no son `fixed`, así que no pueden tapar el orden de turnos.
- Con el Arsenal abierto, el HUD se recoloca a la izquierda del cajón en pantallas anchas y oculta lo que queda debajo en horizontal de móvil (`data-arsenal-open`).
- Las recompensas de historia usan el mismo circuito que las partidas: XP → gusanos nuevos, logros de perfil (`story_*`), misiones `story_level`/`story_stars` e hitos de estrellas (15…300 ★) pagados una sola vez.
- Las escenas son solo presentación: el motor queda en pausa mientras la cámara sigue el guion. Una por nivel y sesión: al reintentar no se repite.
- Los 20 capítulos y `StoryRuntime` viajan en el chunk diferido `story-levels`. El motor los obtiene por `engine/game/storyHooks.ts`. Las partidas de historia no se guardan, así que no hay que reanudar ninguna sin cargar ese chunk.
- Los `.jpg` de terreno y los `sky.webp` sin uso salen de `public/` hacia `docs/art-reference/`, porque `FALTANTES.md` los usa como referencia de estilo.

Resultados en [final-evidence.md](final-evidence.md#historia-solapamientos-recompensas-escenas-y-carga-diferida).

## 13 dic · Continuidad visual y control
- Objetivo. Poner al jugador al mando de un equipo ilustrado, reconocer de un vistazo turno y terreno, elegir ángulo y potencia cada 5–30 s y ver el resultado sin perder de vista al rival. Conservar arte, sonido, calidad persistida, simulación y ruta 2D.
- Bucle. Mover, apuntar y soltar para dañar al objetivo antes de ceder turno. El viento, la posición y el agua penalizan el fallo. Leer afinidades y aprovechar el terreno recompensa con daño y estrellas reales en práctica. Reintento desde pausa. En varios turnos cambian las líneas de tiro y los objetivos disponibles.
- Escena. Isla de práctica con varios tipos a distancia normal, después historia y salas locales. Comparar escritorio y móvil horizontal. Mantener el estilo del juego, superficies azul noche, texto marfil y acciones cálidas, cian para foco e información. Sin servicios de pago.
- Alcance inicial. Revisar menús y mandos, legibilidad de personajes y terreno, coste por frame, documentos duplicados, flujos de inicio, fallo y recuperación. Sin cambios en ramas ajenas.
- Primera integración. Se han ordenado documentos y pruebas conservando su contenido. Se han alineado menús, diálogos, partida local y salas. La cámara ya admite gestos entre los controles táctiles. La presentación protege reloj e inputs y la carga alternada usa la misma ruta en táctil, teclado y mando. Se añadieron acciones táctiles mientras todavía esté activo el efecto correspondiente. En Historia los objetivos y el equipo excluyen a los cautivos hasta rescatarlos.
- La prueba de escritorio y móvil con dos clientes locales encontró el chat debajo del narrador. Las zonas están separadas. La repetición, Foto y el podio tienen recorridos propios. La grabación ahora usa su propia animación y libera pistas incluso al salir. En móvil la botonera de resultados queda accesible y la tarjeta del nivel empieza por las estrellas.
- Segunda pasada. Dar personalidad a cada sala de Historia con arte del objetivo real, unificar las vistas del terreno y el reparto de luz en distintos biomas, jerarquizar el combate y mejorar las superficies menos cuidadas. Mantener el tono original y la visibilidad de los controles. El presupuesto se vigila en el medidor de la cuenta.
- Cierre. Cambios integrados en main local. Se resolvieron los fondos de producción, la carga ociosa de menús y la distinción de emotes manuales frente al diálogo automático. Resultados y límites en [final-evidence.md](final-evidence.md).

## Rendimiento y calidad a la vez · 13 de diciembre, noche

Petición: «prueba de fuego», mejorar rendimiento y calidad visual a la vez. Alcance: presentación (`src/renderer`). La simulación, la red y la interfaz no cambian. Skills leídas: threejs-game-director, threejs-debug-profiler y threejs-aaa-graphics-builder (solo sus SKILL.md). develop-web-game no se usó: se midió con un arnés propio de playwright-core sobre Chrome.

Decisiones:

- El cielo cacheado se dibuja con suavizado `medium`. Con `high` (bicúbico) saturaba la GPU en Ultra a 2K (3200 × 1631) y lo dejaba en unos 53 FPS. El panorama original mide 1254 px y la caché ya lo amplía ×2,5, así que el bicúbico no añadía detalle.
- La orilla de Ultra apila sus dos sombras en la textura a ¼ de resolución una vez por cambio de terreno. Antes eran dos mezclas a pantalla completa en cada fotograma. Los desplazamientos pasan a 8,16 y 4,8 px de mundo (antes 7,15 y 3,6) porque Chrome redondea los dibujos fraccionarios sin escala.
- Medio ilumina y deforma los personajes en la GPU, como Alto. Usa solo el búfer WebGL de 512 px y libera el lienzo de relieve del mapa completo (`dropRelief`). Bajo sigue en CPU y sin luz.
- La deformación en CPU usa niveles de 128, 64 y 32 px. Elige el menor que muestree el cuerpo en pantalla al menos 1,8 veces, con histéresis. Con un nivel 1:1 la imagen salía visiblemente más blanda, y se descartó.
- El contorno del terreno recibe antialias en las esquinas de cada escalón. Los bordes rectos y la máscara de colisión no cambian.

Resultados en [final-evidence.md](final-evidence.md#rendimiento-y-calidad-a-la-vez).

## Cambio de calidad y equilibrio por dispositivo · 14 de diciembre

Petición: que cambiar de calidad en plena partida funcione en ambas direcciones sin tirones ni bloqueos, y que cada preset se adapte a su gama de dispositivos: Bajo en un Xiaomi 12, Ultra en un iPhone 15 Pro Max o una tablet potente, y PC. Alcance: `src/renderer` y el bucle de `src/ui/match/MatchView.tsx`. La simulación no cambia.

Decisiones:

- Los repintados completos del relieve (primera vez, entrar o salir de Ultra, cambio de luz) se hornean en un segundo lienzo a unos 4 ms por fotograma, y el lienzo anterior sigue en pantalla mientras tanto. Los cráteres de ese intervalo se aplican a los dos. La invalidación completa del terreno (texturas o vuelta a la pestaña) sigue siendo síncrona para que la forma nunca vaya por detrás de la física.
- Los mapas de normales de los personajes se calculan en un worker (`gl/normalsWorker.ts`). Mientras tanto se mantiene la última pose, o el sprite normal si el HD aún no está listo. Al salir de Ultra solo se liberan los mapas de los sprites HD. Estos comparten sus píxeles con el rig, sin releer el lienzo de la GPU.
- Las hojas de explosión se decodifican con `createImageBitmap` y se precalientan en fotogramas tranquilos. Antes las 8 se decodificaban en el hilo principal durante la primera explosión.
- Escalado adaptativo (`adaptiveResolution.ts`): cada bajada de resolución es una prueba de 3 s y solo se conserva si da al menos un 12 % más de FPS (o llega a 57). El umbral pasa de 40 a 48 FPS. Un tope de 30 Hz o una CPU ocupada recuperan la nitidez, y una GPU lenta a 30 FPS estables ya no queda atascada.
- Bajo dibuja a 1× en pantallas densas (antes 0,8×) y sigue a 0,8× en pantallas 1×.

Resultados en [final-evidence.md](final-evidence.md#cambio-de-calidad-y-equilibrio-por-dispositivo).

## Tirones pendientes y peso de WebGL · 15 de diciembre

Petición: quitar los tirones conocidos (trozos de terreno, primera explosión, tick suelto del servidor, subida de Bajo a Medio), aligerar `terrain-relief` y corregir la calidad por defecto en iOS. Fuera de alcance por decisión del usuario: marca propia y traducción. Skills leídas: threejs-game-director y threejs-debug-profiler (solo SKILL.md).

Decisiones:

- El tirón de los trozos y el de la primera explosión tenían la misma causa: la primera extracción de cada partida clasificaba el mapa entero en frío. La conectividad se calcula ahora al terminar de montar la partida (`primeCoarseConnectivity`), con el mismo resultado que el cálculo perezoso. Todas las escrituras posteriores al terreno ya pasaban por métodos que marcan su zona.
- El resto era código sin compilar para la forma de ese mapa. Un calentamiento sobre un terreno sintético no servía: el bucle caro recorre las islas reales. `warmUpTerrainCode` repite rotura y extracción sobre una copia del mapa de la partida al cargarla (cliente) y al crear la sala (servidor). El servidor lo hace además en las seis topografías al arrancar.
- El tick suelto del servidor queda localizado: primera explosión de cada sala (resuelto) y planificación de la IA, una vez por turno (2–3 ms aislada). Se descartaron el recolector de basura (ninguna pausa coincidía) y los núcleos de eficiencia. La IA no se toca: cualquier atajo cambiaría sus decisiones y la huella determinista.
- Three.js solo dibujaba un cuadrado a pantalla completa en dos pases. `glPass.ts` lo sustituye con WebGL2 directo y replica el prefijo GLSL, los formatos de textura y el estado de Three, sin cambiar los shaders. Desaparecen los bloques `three-core` y `three-webgl`.
- En iOS, Safari no da `deviceMemory` y puede informar de pocos núcleos. La calidad inicial se decide por la versión del sistema: Alto desde iOS 17 (A12 o superior) y Medio antes. Los iPad que se presentan como Mac se reconocen por sus puntos táctiles. Ultra sigue siendo opcional.

Resultados en [final-evidence.md](final-evidence.md#tirones-pendientes-y-peso-de-webgl).

## Auditoría y refactor de todo el proyecto · 15 de diciembre

Petición: auditar, refactorizar y mejorar el código de todo el proyecto. Skills leídas: threejs-game-director (SKILL.md). develop-web-game no se usó. La simulación determinista, el arte y el comportamiento de juego no cambian.

Auditoría con herramientas: lint con tipos (`no-floating-promises`, `no-misused-promises`, `switch-exhaustiveness-check`, aserciones innecesarias), exportaciones y módulos sin uso desde `main.tsx`, `server/index.ts` y `scripts/`, bloques repetidos de 10 líneas o más, fronteras entre capas (`src/engine` no importa presentación ni UI), relojes y azar dentro del motor (solo regulan el HUD remoto) y escuchas o temporizadores sin limpiar (ninguno real).

Decisiones:

- Fallo corregido: en el grupo el ping se enviaba con `performance.now()` y se medía con `Date.now()`. Siempre mostraba 999 ms y ese valor se reenviaba al servidor. La identidad de invitado y el sondeo de latencia se registran ahora en `bindSessionChannels` para grupo y partida: reloj monotónico y mediana de 3.
- Contratos en un solo sitio: `BalanceTelemetryReport`, `AdminAccountRow` y `AdminActivityRow` en `src/net/protocol.ts`, compartidos por cliente, panel de administración y servidor. `RoomJoinAuth`/`MatchJoinAuth` sustituyen seis copias del resultado de `onAuth`. `PlayerReportRow` y `ActiveBanRow` sustituyen las copias de la fachada `AccountStore`.
- Salas: `kickSession`, `rootCauseOf` y `describeRoomError` en `roomShared.ts`. `PartyRoom` registra ya la causa original y la anota en `roomRegistry`, como `PokeMatchRoom`.
- Store online: `signedInState`/`signedOutState` sustituyen seis bloques repetidos de inicio y cierre de sesión.
- Tipos más estrictos: fases del servidor como `TurnPhase` (antes `TurnPhase | string`), `lastBroadcastPhase` nulo al empezar y 18 aserciones innecesarias fuera. `reportClientError` ya no guarda `[object Object]`.
- Limpieza: fuera `LoadingProgressBar.tsx` (sin uso) y las dependencias `three` y `@types/three`. Los diálogos del jefe y de los cautivos pasan de `StoryRuntime` a `src/data/story/storyBossLines.ts`, dentro del chunk `story-levels`.
- `npm run lint` incluye ahora cuatro reglas con tipos sobre `src` y `server` (unos 6 s en total).
- No se parte `StoryRuntime` (2.320 líneas, unos 90 campos privados compartidos): separar objetivos, HUD y acciones exige reorganizar antes ese estado. Queda como trabajo propio.

Resultados en [final-evidence.md](final-evidence.md#auditoría-y-refactor-de-todo-el-proyecto).

## Retención, firma y feedback de combate · 15 de diciembre

Petición: reto diario con mutador, racha y ranking en servidor guardado en la cuenta; misiones variadas que se reclaman en la victoria; progresión no lineal; Equipo Titular y objetos en Partida Rápida; recompensas exclusivas de Ranked; bienvenida sin forzar el tutorial; movimiento firma; hitstop y micro-zoom; desglose de daño; previsión de clima; vista táctica; armas recomendadas; Némesis; pifias de Gloomworm; música adaptativa y háptica. Skills leídas: threejs-game-director y threejs-gameplay-systems. Otra sesión («Auditoría de diseño y retención») trabajaba a la vez: reparto de archivos acordado por mensaje (ella: TurnMachine, engineConstants, settings*, PauseModal, TouchControls, practiceArc, storyActions).

Decisiones:

- Movimiento firma por rol (6 verbos) con nombre propio por especie (42): Baluarte (tanque: sin empuje y -30 % hasta su turno), Golpe y Fuga (ágil: 8 s de retirada con energía llena), Ojo de Halcón (artillero: tiro sin viento y arco completo), Furia (bruto: empuje ×1,8), Pulso Vital (soporte: +25 HP y cura en 220 px), Adaptación (híbrido: usa su tipo o el del arma, el más eficaz). Un uso por gusano y partida. Los instantáneos no gastan turno. Todo vive en el gusano (`signatureUsed/Armed/Guard`), se guarda, se repite y viaja online como 3 bits (`sg`); el servidor valida el mensaje `use_signature`. La CPU lo usa con reglas legibles según nivel.
- Progresión: Tickets de Captura (1 por nivel del 2 al 16, luego 1 cada 3; +1 por semanal, rachas de 3/7/14/21/30 días y el tutorial). El jugador elige el orden; los de logro se pueden adelantar por 2. Las partidas anteriores conservan sus desbloqueos y esos tickets cuentan como gastados (esquema v4).
- Ranked: 4 estelas exclusivas (Aurora, Cometa Dorado, Galaxia, Supernova) por liga alcanzada o temporada pasada; nunca por nivel.
- Reto diario: 10 mutadores construidos con palancas ya probadas (esquemas, variantes de Muerte Súbita, noche, cajas, objetos, monotipo). Racha por días UTC consecutivos jugados. Ranking en SQLite (`daily_scores`), mejor puntuación por cuenta y día, solo hoy/ayer y con límites. La puntuación la calcula el cliente: es un ranking amistoso, no antitrampas.
- Guardado en cuenta: misiones, récords diarios, racha y Némesis entran en la nube (`markLocalSaveDirty`); los equipos guardados también se sincronizan por id.
- Hitstop 88 ms + punch de cámara en KO a un rival, Banda Focus y ring-out; solo presentación (no avanza la simulación) y escala con el ajuste de vibración de pantalla.
- Tutorial: nunca se ofrece con ventanas; solo brillo suave y «🎁» en su botón para quien no ha jugado.

Pendiente: interruptor de vibración y estelas Ranked en PauseModal (pedido a la otra sesión, su archivo). Resultados en [final-evidence.md](final-evidence.md#retención-firma-y-feedback-de-combate).

## 15 dic · Legibilidad y coste en partida
- Punto de partida local 47fd60d en main. Arte local, Canvas 2D y pasos WebGL propios. Sin generación externa, cambios de reglas ni publicación.
- Partida rápida y multijugador. Ubicar al activo y al rival, leer terreno y distancia en el mapa, volver al apuntado, cargar y soltar. Una mala trayectoria pierde el disparo. Acertar permite quitar vida y ganar posición. Reintento en el turno siguiente o reiniciando desde pausa. Comprobar también la visibilidad con controles táctiles.
- Escena representativa en producción a 1280×720 y 740×360 horizontal, cámara habitual y vista completa. Medir el trabajo de dibujo con la misma calidad y distinguirlo de los intervalos entre fotogramas. Revisión paralela de controles y partículas.
- En la cueva, la vista de conjunto repetía el dibujo animado de los seis combatientes bajo los marcadores. Las fichas reutilizan sus retratos mientras no cambien sus datos. El mapa conserva las posiciones reales de cada unidad y devuelve el zoom al salir. En combate se mantiene el dibujo articulado.
- El medidor de carga y la guía de tiro comparten el cálculo del instante de soltar. El cálculo local incluye el último paso fijo. El cliente online muestra la predicción y acepta la corrección del servidor. Se conserva la guía especial del movimiento firma.
- El agua fuera de cámara evita capturas y trabajo de reflejos. El relieve estático de cristales se vuelve a trazar al cambiar el terreno o el agua. Las hojas que responden al viento siguen animadas.
- En la comprobación táctil se solapaban un indicador de distancia y la vida tras un derrumbe. Las flechas y los diálogos automáticos consultan los rectángulos de salud y daño ya calculados. Se conservan los mensajes del jugador.
- En red faltaba la protección y quedaba congelada la pérdida de vida. Se repite el estado del escudo en los fotogramas de recuperación y se transmite el acumulado de daño al cambiar la vida. El cliente interpola la barra entre paquetes. La recuperación de una carga cancelada tiene prioridad sobre un botón mantenido.
- Revisadas las seis huellas de partidas que cambiaron. Solo variaron los campos de red y la copia del cliente. El estado local, los eventos, el HUD, los finales y la restauración coincidieron. Las pruebas nuevas de carga y cámara usan una partida normal con dos equipos.

## Terreno a doble resolución y clima barato · 15 de diciembre, noche

Petición: rendimiento y calidad visual a la vez, sobre el proyecto tal como está tras los últimos cambios. Alcance: presentación (`src/renderer`). La simulación, la red y la interfaz no cambian. Se trabajó encima de la pasada de combate del mismo día, que seguía sin commit.

Decisiones:

- Alto y Ultra hornean el relieve a dos píxeles por píxel de mundo cuando la pantalla amplía el mapa (2K, Retina, móviles). Las texturas originales son de 512 px y el pintor las reduce a 256: el pase WebGL2 recupera ese detalle, suaviza el contorno y hace que la corteza siga la pendiente. La máscara, los cráteres, Medio, Bajo y la ruta sin WebGL siguen a 1×.
- El repintado completo sigue repartido en ~4 ms por fotograma sobre un segundo lienzo.
- El lienzo doble ocupa 42 MB. Se omite con 4 GB de RAM o menos y, si el navegador no puede crearlo, la partida sigue a 1×.
- Niebla, arena y sol se dibujan con suavizado `low`, y las bandas de agua con `medium`. Eran manchas difuminadas ampliadas con bicúbico.
- La sombra de Ultra tras las islas se suaviza al crearla. La franja lisa en lo alto de la corteza se rellena con el propio dibujo.
- Existía un rediseño WebGPU/Three sin integrar en el worktree `gpu_rendering_architecture_upgrade`. Integrado después por calidades (ver «Integración WebGPU por calidades»).

Resultados en [final-evidence.md](final-evidence.md#terreno-a-doble-resolución-y-clima-barato).

## Arquitectura GPU unificada WebGPU / TSL (Los 12 Ejes) · 15 de diciembre

Petición: resolver las 12 limitaciones estructurales de renderizado en `gpu_rendering_architecture_upgrade` sin alterar la simulación determinista (`src/engine`), manteniendo el estilo ilustrado, el selector persistido de calidad y la ruta Canvas 2D intacta en `low` / fallback sin WebGPU/WebGL2. Skills leídas: `threejs-game-director`, `threejs-aaa-graphics-builder` (con `technical-art.md`, `shader-cookbook.md`, `visual-scorecard.md`), `threejs-aaa-vfx-builder` (con `vfx-architecture.md`) y `threejs-qa-release`.

Decisiones:

- **Compositor 2.5D GPU unificado (Ejes 1, 2, 11, 12):** Se incorpora `three@0.187.0` (`three/webgpu` + `three/tsl` + `BloomNode`) en carga diferida (`gpu-renderer` 47,6 kB gzip, `vendor-three` 224,7 kB gzip). `MatchGpuRenderer` levanta `WebGPURenderer` (WebGPU nativo con fallback automático a WebGL2) y `RenderPipeline` HDR lineal (`HalfFloatType`, `AgXToneMapping`) para `medium`/`high`/`ultra`, con `[data-gpu-canvas]` debajo de `[data-game-canvas]` transparente (`CanvasRenderer.renderOverlay` para etiquetas, burbujas, armas, ojos/visores y HUD crisp Retina 1:1). `low` y cualquier fallo de inicialización vuelven sin cortes a `CanvasRenderer` 2D.
- **Iluminación multi-luz, materiales PBR y terreno 2.5D destructible (Ejes 3, 6):** `GpuLightManager` gestiona hasta 8 luces dinámicas simultáneas que iluminan terreno y personajes. `TerrainGpuLayer` muestrea en GPU las texturas nativas `512×512` del bioma (sin downscale CPU a 256 px), sube solo `DirtyRect` de la máscara R8 (`2400×1100`, ~2,6 MB) y una textura de daño/temperatura/grietas (`600×275`) que aporta relieve 2.5D, oclusión de caverna, sombras 2D proyectadas, pared trasera excavada en cráteres, grietas radiales, borde térmico incandescente con enfriamiento, hielo/madera PBR procedimentales, brillo húmedo bajo lluvia y cáusticas submarinas.
- **Personajes, normales por material y firma individual (Ejes 4, 10):** `pokemonProfiles.ts` asigna clase de material (`metal`, `crystal`, `flame`, `fur`, `shell`, `spectral`, `electric`, `organic`), arquetipo motriz (`serpentine`, `heavy_armored`, `floating_spectral`, `winged_electric`, `agile_striker`, `classic_worm`), emisión y firma visual a las 42 especies, además de visores emisivos animados en `characterRig.ts` para las 6 especies con `rx = 0`. `characterNormals.ts` genera normales según material, `WeaponRenderer.ts` añade manos sombreadas e iluminación dinámica al arma, y `ActorGpuLayer.ts` renderiza los cuerpos deformados y multi-iluminados en GPU (`DoubleSide` + espacio lineal calibrado para conservar tintas negras y saturación).
- **Profundidad 2.5D, agua, vegetación, clima, VFX AAA y cámara orgánica (Ejes 5, 7, 8, 9):** `BackgroundGpuLayer` restaura paralaje multi-velocidad incluso con panorama `.webp`, añade estratificación Z en 5 capas (cielo/nubes/aurora GPU de Seafoam, crestas lejana/media, props vivos con viento/onda expansiva/caída y emisión, y marco en primer plano desenfocado `Z = +42`). `WaterGpuLayer` sustituye las ~70 tiras 2D de reflejo por un único pase shader con reflejos, cáusticas, espuma de orilla y lava HDR. `VegetationGpuLayer` (doble capa `Z = -6 / +14`) y `WeatherGpuLayer` usan `InstancedMesh`. `GpuVfxSystem` escala hasta 4.000 partículas GPU sin asignaciones, ribbons continuos con flowmap/erosión, rayos fractales/Hyper Beam, ondas refractivas e impact-frame. `Camera.ts` y `storyCinematic.ts` incorporan trauma orgánico con `shakeRoll`, punch de zoom, micro-cámara lenta visual y encuadre cinematográfico (letterbox, DoF, foco) sin alterar `engineFingerprint.test.ts`.
- **Correcciones tras primera captura en navegador:** Se resolvieron 6 defectos visuales detectados en las primeras pruebas vivas: (1) briznas estiradas hacia `X=0` por modificar `positionLocal` tras `instancedMesh` (tapering horneado en geometría), (2) opacidad y `renderOrder` explícitos en materiales TSL + UV de corteza superior, (3) oscurecimiento nocturno lineal y relación de aspecto real `uAspect` para sol/luna circulares, (4) espuma de orilla filtrada a transiciones aire-sólido y umbral de bloom a `1.15`, (5) `postScale` ajustado a `0.5` (Ultra) / `0.38` (Alto/Medio) subiendo Ultra de 24 a 93 FPS, y (6) calibración lineal + `DoubleSide` en `ActorGpuLayer` para siluetas y colores nítidos mirando a izquierda y derecha.

Resultados y rúbrica visual de 10 categorías en [final-evidence.md](final-evidence.md#arquitectura-gpu-unificada-webgpu--tsl-los-12-ejes).

## Integración WebGPU por calidades · 15 de diciembre, noche

Petición: juntar el motor WebGPU de `gpu_rendering_architecture_upgrade` con el trabajo de main, repartido en Bajo, Medio, Alto y Ultra. Skill leída: threejs-game-director.

Decisiones:

- Reparto: Bajo = Canvas 2D sin WebGL. Medio = Canvas 2D + pase WebGL2 de personajes. Alto = Canvas 2D + relieve WebGL2 con terreno 2x. Ultra = compositor Three.js WebGPU (bloom, rayos, luces, partículas GPU).
- Ultra solo usa el compositor con WebGPU real: sin `navigator.gpu` ni siquiera descarga Three.js, y si Three cae a su WebGL2 interno se descarta. En esos casos, o si el compositor falla, Ultra sigue en la ruta 2D + WebGL2. Medio y Alto conservan sus valores del compositor en `graphicsQuality.ts` por si se promocionan.
- Trabajo guardado: main en e206c29 (combate y terreno juntos: estaban mezclados en los mismos archivos) y la rama WebGPU en 333047d. Integración con merge.
- `renderOverlay` (capa 2D sobre el compositor) copiaba el 2D antiguo: se le añadieron vista táctica, medidor de carga, bordes de vista para rótulos y diálogos que ceden ante vida y daño.
- `vite.config.ts`: el bloque `gpu-renderer` iba antes que `game-renderer`, se quedaba con módulos compartidos y el menú precargaba Three.js (225 kB gzip) para todos. Ahora va el último y no se precarga.
- Arreglos visuales del compositor: estrellas nocturnas como puntos (eran celdas cuadradas grises) y lava con superficie incandescente y corteza oscura (AgX la convertía en arena).
- La cámara con trauma y giro de la rama WebGPU es común a todas las calidades (respeta el ajuste de vibración).

Resultados en [final-evidence.md](final-evidence.md#integración-webgpu-por-calidades).


## Rendimiento y fallos del compositor Ultra · 16 de diciembre

Petición: refactorizar, depurar y mejorar rendimiento sin perder calidad. Skills leídas: threejs-game-director y threejs-debug-profiler (con debug-playbook). Otra sesión («Arbustos mal integrados en mapas») trabajaba a la vez en vegetación y props: sus archivos quedan fuera de este commit.

Decisiones:

- Medir antes de tocar. En el M5 todas las calidades van a 120 FPS, así que se buscó desperdicio de GPU y fallos, no cuellos de botella visibles. Las marcas de tiempo de GPU de Chrome en Metal salen cuantizadas (todas las pasadas ≈16); se mide con lotes de 40 fotogramas y `onSubmittedWorkDone`.
- Los rayos de luz de Ultra se llevaban un tercio del fotograma: pasan a un mapa de oclusión de 300×138 (cobertura por bloque de 8×8, filtrado lineal) en vez de la máscara de 2400×1100.
- El postprocesado ramifica por uniformes: aberración, desenfoque, rayos, filtro de foto y bandas solo trabajan cuando están activos.
- Partículas, estelas y rayos GPU suben solo la parte usada de sus búferes y se ocultan vacíos (fuera el aviso «Draw with a vertex count of 0»).
- Los cráteres de Ultra reutilizan una textura de paso que crece por potencias de dos, en vez de crear y destruir una por cráter.
- Fallo online: una resincronización completa del terreno no llegaba al compositor Ultra, que seguía pintando el mapa viejo.
- Rótulos de daño apilados cerca del borde superior salían cortados; ahora se quedan en pantalla y se apilan hacia abajo.
- `?gputime` (solo desarrollo) activa las marcas de tiempo de GPU del compositor.

Resultados en [final-evidence.md](final-evidence.md#rendimiento-y-fallos-del-compositor-ultra).

## Servidor: tráfico de red y medición · 16 de diciembre

Petición: mejorar rendimiento y calidad del servidor. Skill leída: threejs-debug-profiler (debug-playbook). Alcance: deltas de estado (`src/engine/game/network*`), avance del cliente online y herramientas de medida. La simulación local no cambia.

Decisiones:

- Medir primero. Con 200 jugadores en 40 partidas el servidor ya iba holgado (CPU ~10 % de un núcleo, tick p99 0,27 ms, 0 tirones, ~3,2 MB por sala). El coste dominante no era la CPU sino el tráfico.
- Los bocadillos eran la mitad de los bytes: su vida bajaba cada tick, así que la lista entera con sus textos se reenviaba en cada paquete. Ahora solo viajan cuando aparece o se va uno; el cliente cuenta su vida y los mantiene sobre su gusano.
- Los proyectiles repetían en cada paquete los datos fijos de lanzamiento (arma, dueño, daño, radio…). Ahora van una vez por proyectil y en los fotogramas clave; el cliente los copia por id. Fuera también los campos que solo usa la simulación (prevX/prevY, age, trailTimer).
- La instantánea completa no cambia: también es el formato de las partidas guardadas.
- Herramientas: `npm run bench:server` (banco sin red, determinista) y `npm run loadtest -- --profile` (perfil de CPU del proceso servidor real).
- Revisado y descartado: optimizar el cálculo de deltas (30 % de una simulación que ya cuesta ~3,5 % de un núcleo) y el planificador de ticks (ya es uno compartido).

Resultados en [final-evidence.md](final-evidence.md#servidor-tráfico-de-red-y-medición).

## Sesión nocturna de QA · 16 de diciembre, 4:22–9:20

Petición: dejar el juego listo para enseñarlo pasado mañana: sin incoherencias, gameplay sin fallos, buena calidad visual y online estable. Trabajo autónomo con commits pequeños en main. Skills leídas: threejs-game-director y threejs-qa-release.

Punto de partida: repositorio limpio en 4ffd408 (el trabajo de red de la otra sesión ya estaba commiteado), ninguna sesión activa y todos los worktrees fusionados. Tests, lint, tipos del servidor y compilaciones en verde.

Decisiones:

- Medir con volumen en vez de jugar a ciegas: `tests/fuzz/matchFuzz.fuzz.ts` simula miles de partidas CPU contra CPU con configuración aleatoria (biomas, relieves, esquemas, equipos, objetos, clima, reloj) y busca excepciones, fases atascadas, valores no finitos y partidas sin final. `tests/fuzz/onlineFuzz.fuzz.ts` pasa cada partida por la cadencia real del servidor (`MatchNetSync`) y la entrega del cliente (`deliverStateSync`) a dos espejos, uno que entra y reconecta a mitad de partida, y compara gusanos, turno, cajas y bytes de terreno.
- Gameplay: 3600 partidas sin cuelgues ni excepciones. Los gusanos «vivos con 0 PS» resultaron ser la cuenta atrás de KO intencionada o un KO que se resuelve al caer.
- Online: cinco fallos de sincronización de terreno corregidos (ver commit 7981c1d). La simulación local no cambia: la huella del motor sigue idéntica.
- Tras recargar la página a mitad de partida online, el menú principal ofrece volver. Antes solo se avisaba dentro de Multijugador → Online y la CPU seguía jugando por ti.
- Sala de combate: el retrato «Tu Poké-Worm» se salía de su tarjeta en pantallas con DPR 2.
- Sin cambiar (anotado): los logros se calculan en el cliente y también cuentan los turnos que jugó la CPU por inactividad. El ELO ya lo descarta en el servidor.

Segunda parte de la noche:

- Ultra se veía más lavado que Alta: AgX desaturaba el arte ilustrado y el sol naranja del volcán convertía el basalto en marrón plano. Se cambió a Khronos PBR Neutral tras compararlo en vivo en cuatro biomas, y se suavizó el sol del volcán.
- Emparejamiento: tras no aceptar a tiempo hay 30 s de penalización y el chat anunciaba «Buscando partida…» sin estar en cola. Ahora explica la espera.
- Códigos de sala sin B/8, S/5 ni Z/2: en la fuente del juego «M22B29» se leía «M22829».
- Al volver a una partida online ya no suena la fanfarria ni Gloomworm dice «Bienvenidos» o «Rival encontrado».
- Historia: fuzz de los 100 niveles con jugador simulado (`tests/fuzz/storyFuzz.fuzz.ts`). En los puzles sin reloj, gastar mal las herramientas dejaba el turno sin final posible. Ahora aparece «Reiniciar nivel». No hay derrota forzada porque hay estrellas de 0 disparos.
- Tutorial con reloj ∞ en vez de 16:39. Vibración sin errores de consola antes del primer toque. La contraseña se borra del formulario al iniciar sesión.
- Anotado sin cambiar: en móvil, FUEGO y Saltar pueden tapar un objetivo en la esquina inferior derecha (se puede desplazar la cámara).

## Mejoras tras la noche · 16 de diciembre, mediodía

- Online: Gloomworm elige la misma frase para todos los jugadores (semilla de la partida + turno del motor + pista), también en los comentarios de pifias.
- Logros: el servidor lista a quién cubrió la CPU por inactividad; esos jugadores conservan la XP pero no ganan hazañas («Torreta Humana», «Intocables»...).
- `npm run chaostest`: jugadores caóticos contra el servidor real (datos basura, chat masivo, tipos inventados, rendiciones, caídas y vuelta). Servidor estable, 0 errores de sala, reconexiones correctas.
- Pausa: «¿Volver al menú? Podrás reanudar la partida» en partidas que se guardan.
- Ultra libera ~20 MB de búfer al bajar de calidad.
- Revisión de código del rango de la noche: arreglados la semilla del narrador, «CUSTOM» → «Personalizada», la versión de las operaciones de terreno en cola y el orden del chat de la cola. Pendientes menores: el aviso de reconexión puede ofrecer una partida ya terminada (da un aviso de error), doble chamuscado al cortar una excavación, y el sesgo de cámara táctil solo se recalcula al redimensionar.
