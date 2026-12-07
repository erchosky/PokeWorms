# Auditoría de escenarios y destrucción de terreno — PokeWorms

Fecha: 2026-12-07 · Alcance: generación de mapas, máscara de terreno, cráteres, derrumbes, render del terreno, sincronización online del terreno, IA y eventos de bioma.

Archivos revisados: `src/engine/TerrainMask.ts`, `src/engine/TerrainGenerator.ts`, `src/renderer/TerrainVisuals.ts`, `src/renderer/CanvasRenderer.ts`, `src/engine/GameEngine.ts`, `src/engine/Physics.ts`, `src/engine/WeaponExecutor.ts`, `src/engine/AIController.ts`, `src/engine/SurfaceZoneManager.ts`, `src/App.tsx`, `src/net/protocol.ts`, `server/rooms/PokeMatchRoom.ts`.

**Criterio de gravedad**
- **Grave**: rompe la partida, desincroniza el terreno online, deja gusanos atascados, crea colisiones invisibles o anula la mecánica de derrumbe.
- **Medio**: comportamiento incorrecto o injusto que se nota jugando, pero no rompe la partida.
- **Leve**: pulido, rendimiento menor, coherencia visual o deuda técnica.

**Mediciones** (script sobre 25 semillas por combinación, 2400×1100; los tests actuales `terrainMask` y `physics` pasan, 12/12):

| Topografía | % piedra dura (HARD) | % hielo | % terreno suelto al generarse | Desajuste miniatura |
|---|---|---|---|---|
| Islas | 21–39 % | 0–1,5 % | 2,6–3,7 % | 1,5 % |
| Caverna | 19–35 % | 0–1,3 % | 5,0 % | 1,6 % |
| Flotantes | 12–31 % | 0–6 % | 42–55 % | 1,3 % |

---

## 30 errores GRAVES

**G1 — El cráter visual ignora el material.** `TerrainVisuals.ts:447-477` dibuja `radius × lut`, pero `TerrainMask.ts:180` multiplica además por `getMaterialBlastScale` (blando ×1,26, hielo ×1,15, duro ×0,68). En nieve, ceniza o hielo quedan agujeros invisibles: el suelo se ve, pero los gusanos lo atraviesan. En piedra dura pasa lo contrario: se ve hueco, pero hay una pared invisible. El comentario "vertex-for-vertex" de la línea 41 es falso. → Pasar a `carveCrater` la lista de píxeles borrados, o recorrer la máscara en la caja del cráter y borrar alfa donde ahora hay aire.

**G2 — El rayo y Excavar visuales ignoran el material.** `TerrainVisuals.ts:499-525` dibuja una cápsula uniforme, pero `TerrainMask.ts:259-264` usa ×0,78 en duro y ×1,12 en blando. Mismo efecto que G1 en todos los túneles. → Igual que G1.

**G3 — El fuego sobre madera no viaja por la red.** `TerrainCarveOp` (`protocol.ts:166-168`) no lleva `isFire`. El servidor talla la madera ×1,4 (`GameEngine.ts:1852-1853`), pero los clientes llaman a `carveCircle` sin ese flag (`GameEngine.ts:4617`, `App.tsx:360`) y la tallan ×1,08. Cada ataque de fuego sobre un puente desincroniza la máscara para siempre. → Añadir `fire: 1` a la operación y pasarlo en todos los caminos.

**G4 — Excavar: el servidor talla círculos y los clientes reciben rayos.** `WeaponExecutor.ts:569` talla cada fotograma un círculo dentado escalado por material. Pero lo que se emite es `onTerrainBeamCarved(..., blastRadius + 1)` (`WeaponExecutor.ts:555, 581`), y los clientes aplican `carveBeam`, que tiene otra forma y otras escalas. Cada túnel queda distinto en servidor y cliente. → Emitir la misma primitiva que se talla, o tallar en el servidor con `carveBeam`.

**G5 — El servidor redondea coordenadas y radio, pero talla con decimales.** En `PokeMatchRoom.ts:1626-1631` se redondean `cx`, `cy` y `radius` antes de enviarlos, mientras el motor del servidor ya talló con los valores sin redondear (por ejemplo, radio 52,9 con Presión). El borde de cada cráter difiere en decenas o cientos de píxeles. → Redondear antes de tallar en el servidor y tallar con el mismo valor que se envía.

**G6 — Los bloques que caen se simulan con el `dt` de cada cliente.** En `GameEngine.ts:771-772` el cliente avanza los bloques con su `clampedRealDt` propio, no con el paso fijo del servidor. Cada cliente los re-suelda (`stampChunkPixels`) en una posición distinta. → Que el servidor envíe la posición final de cada re-soldado como operación de terreno, o simular con paso fijo.

**G7 — El aplastamiento solo ocurre en el servidor.** En `GameEngine.ts:4563-4587`, si el bloque golpea a un gusano en el servidor, el bloque desaparece sin re-soldarse. En el cliente (`remoteControlled`) no hay chequeo de aplastamiento, así que sigue cayendo y se re-suelda. El cliente acaba con terreno que el servidor no tiene. → Mismo arreglo que G6: el servidor decide y lo comunica.

**G8 — El re-soldado no cambia `terrainVersion` ni se envía.** `GameEngine.ts:4600-4611` modifica la máscara sin incrementar la versión ni generar una operación. La detección de resincronización nunca ve estas divergencias. → Nueva operación `{kind:'stamp', ...}` versionada.

**G9 — Al reconectar o entrar tarde, los bloques nunca se re-sueldan.** `App.tsx:338-339` reproduce el historial con `applyRemoteCircleCarve(..., false)`, que extrae los bloques (`GameEngine.ts:4622-4623`) y los descarta. En el servidor, los de ≥220 px se re-soldaron. Quien reconecta tiene agujeros donde los demás tienen suelo. → Mismo arreglo que G8.

**G10 — La resincronización incremental no detecta bloques sueltos.** `App.tsx:358-361` usa `engine.terrain.carveCircle` a pelo, sin `extractDetachedChunks`. Los voladizos que cayeron en el servidor siguen flotando en ese cliente. → Usar el mismo camino que la recepción en vivo.

**G11 — Con la pestaña oculta, la máscara diverge.** En `App.tsx:407-408`, con `document.hidden` se aplica `applyRemoteCircleCarve(..., false)`: bloques extraídos y nunca re-soldados, igual que G9. → Mismo arreglo que G8.

**G12 — Con la pestaña oculta aparecen bloques fantasma.** Al volver, `App.tsx:519-530` solo reproduce los cráteres visuales. Los bloques que se extrajeron de la máscara mientras tanto siguen dibujados, pero ya no son sólidos. → Al volver, `syncTerrain` siempre que hubo extracciones.

**G13 — El historial de cortes tiene un límite de 2000.** `PokeMatchRoom.ts:98, 1583-1590`. Excavar genera una operación cada 0,14 s y cada explosión otra, así que en partidas largas se supera. Un cliente que reconecta genera el mapa desde la semilla y solo recibe las últimas 2000 (`App.tsx:336-343`). Los cráteres antiguos no existen para él, y como `terrainVersion` se iguala a la del servidor, nunca se detecta. → Enviar una instantánea comprimida de la máscara (RLE) cuando falte historial.

**G14 — La resincronización completa no puede reparar.** `App.tsx:351-372` aplica los cortes encima de la máscara actual en lugar de regenerarla desde la semilla. El terreno sobrante (re-soldados divergentes) nunca se elimina. → Regenerar desde la semilla y reaplicar, o usar la instantánea de G13.

**G15 — Un bloque re-soldado puede enterrar gusanos.** `stampChunkPixels` (`TerrainMask.ts:529-557`) rellena cualquier aire, también el que ocupa un gusano. No existe ninguna lógica de desatasco en el motor (no hay `unstuck`/`pushOut`). El gusano queda dentro del terreno y no puede moverse ni saltar. → No soldar sobre las cajas de los gusanos, o empujarlos hacia arriba después.

**G16 — El turno no espera a los bloques que caen.** `areAllWormsSettled` (`GameEngine.ts:2743-2750`) solo mira gusanos. El turno pasa mientras los bloques siguen cayendo y aplastan o entierran gusanos durante el turno del siguiente jugador. → Sumar `fallingChunks.length === 0` a la condición.

**G17 — Los gusanos atraviesan el bloque que se desprende bajo ellos.** Mientras cae, el bloque ya no está en la máscara, así que el gusano que estaba encima cae a través de su sprite y después el bloque aterriza sobre él (y se combina con G15). → Tratar los bloques en caída como plataformas temporales, o dar al gusano la velocidad del bloque.

**G18 — En piedra dura, los túneles son más estrechos que el gusano.** Excavar: 22 × 0,68 × 0,84 ≈ radio 12,6, o sea unos 25 px. Hiperrayo: 17 × 0,78 ≈ 26,5 px. El gusano mide 32 px de alto (`types.ts:14`). Al terminar de excavar en piedra dura, el gusano queda incrustado. → Radio mínimo igual a `WORM_HALF_H + 2` para herramientas de movimiento.

**G19 — Excavar nunca provoca derrumbes, y el Hiperrayo solo en el extremo.** `spawnDetachedChunksFromBlast` solo se llama desde `triggerExplosion` (`GameEngine.ts:1857`). Los cortes de `WeaponExecutor.ts:569` y `:681` (todo el tramo del rayo) no comprueban derrumbes. Un rayo puede cortar la base de un voladizo y dejarlo colgando. → Llamar a la detección a lo largo del segmento.

**G20 — Píxeles borrados sin avisar al render.** `TerrainMask.ts:445-463` (componentes de menos de 3 celdas) y `:501` (`pixelCount < 24`, `continue` cuando los píxeles ya se borraron) quitan terreno de la máscara sin emitir ningún bloque. En pantalla queda terreno fantasma, visible pero no sólido. → Devolver también estas zonas para borrarlas en el render.

**G21 — `syncTerrain` pierde los sprites de los bloques en vuelo.** `CanvasRenderer.ts:126` (`syncTerrain`) hace `chunkSprites.clear()`, pero `engine.fallingChunks` sigue vivo. Esos bloques no se dibujan, y al re-soldarse en la máscara no aparece nada: terreno invisible. → Regenerar sprites o re-soldarlos visualmente desde `pixels`.

**G22 — Los bloques en caída no tienen sub-pasos ni colisión lateral.** `GameEngine.ts:4588-4598` solo muestrea 3 puntos bajo el centro. Con `vx` de hasta 75 px/s atraviesan paredes de lado, pueden atravesar puentes de 12 px y se re-sueldan incrustados en otro terreno. → Barrido por sub-pasos con la máscara del bloque.

**G23 — La granada adhesiva pegada al terreno queda flotando.** `Physics.ts:89-110`: si `stuck` sin `stuckWormId`, nunca comprueba que siga habiendo suelo. Si destruyes la pared, se queda en el aire. (La Super Pokéball sí lo comprueba en la línea 116.) → Misma comprobación de soporte.

**G24 — Las zonas de superficie flotan y siguen dando efecto.** Arbusto, hielo, barro, maldición y demás (`SurfaceZoneManager.ts:42`) no se eliminan cuando se destruye el suelo. `hasBushCover` (`:471`) sigue reduciendo el daño a un gusano que está en el aire. → Al tallar, invalidar las zonas cuya base ya no es sólida.

**G25 — Los voladizos grandes nunca caen.** Hay un límite de 240 celdas (140 en flotantes; `TerrainMask.ts:444`, `GameEngine.ts:4496`). Cualquier fragmento suelto de más de unos 3800 px se queda colgando para siempre. → Permitir bloques grandes con sprite por tiles, o partirlos.

**G26 — El borde de la zona analizada cuenta como anclaje.** En `TerrainMask.ts:316, 339-343`, todo sólido que toque el perímetro de la ROI (112–200 px alrededor de la explosión) se considera apoyado. Un fragmento suelto que sobresalga de la ROI no cae. → Ampliar la ROI hasta encontrar anclaje real, o hacer el flood fill sobre una rejilla gruesa global.

**G27 — Cualquier roca ancla el fragmento entero.** `TerrainMask.ts:340` trata cualquier celda con roca como anclaje, aunque esa roca esté flotando. `addRockCores` pone roca a solo 8 px bajo la superficie en islas flotantes (`TerrainGenerator.ts:489`). Los pedazos con un núcleo de roca cuelgan en el aire indefinidamente. → La roca solo debería anclar si a su vez está anclada.

**G28 — Máximo 3 bloques por explosión, sin volver a comprobar.** `TerrainMask.ts:389` corta en 3 bloques. El resto de los fragmentos sueltos se quedan flotando hasta que otra explosión pase cerca. → Cola de fragmentos pendientes procesada en los fotogramas siguientes.

**G29 — Con racimos, un bloque se re-suelda dentro de un cráter recién hecho.** Si varias explosiones ocurren casi a la vez, un bloque extraído por la primera cae sobre la zona que tallaron las siguientes y se re-suelda allí (`stampChunkPixels` rellena aire). Visualmente reaparece terreno en un cráter recién abierto. → No re-soldar en zonas talladas después de la extracción; romper el bloque en escombros.

**G30 — Las islas flotantes nunca se derrumban de verdad.** Medido: entre el 42 % y el 55 % del terreno flotante está suelto (sin conexión con el fondo ni los bordes) desde la generación. Combinado con G25–G27, solo caen esquirlas y ninguna isla cae jamás. La topología pensada para derrumbes es la que menos se derrumba. → Regla propia para flotantes: una isla cae cuando queda partida en trozos de menos de N px, sin depender de la ROI.

---

## 30 errores MEDIOS

**M1 — Manchas negras en los bloques que caen.** `TerrainVisuals.ts:572` copia `srcData[pIdx+3] || 255`. Donde el canvas ya estaba borrado (por G1 o M2), copia negro opaco.

**M2 — Las "esquirlas" del borde borran terreno sólido.** `TerrainVisuals.ts:479-490` pinta con `destination-out` círculos de 2–5 px fuera del cráter de la máscara. Son pequeñas paredes invisibles.

**M3 — El aplastamiento se salta el sistema de golpes.** `GameEngine.ts:4570-4576` resta HP directamente: sin `applyHitToWorm`, sin estadísticas, sin crédito al atacante y sin modificadores de objeto o habilidad.

**M4 — La erupción del volcán en Caverna nace dentro del techo.** Las rocas salen en `y: 28` (`GameEngine.ts:3064`), dentro del techo de la caverna. Explotan al instante, sin efecto, y perforan el techo.

**M5 — El techo de la caverna se abre al cielo.** Solo hay 22 px de roca madre (`TerrainGenerator.ts:288`). Después de varias explosiones, `findOpenDropY` hace caer estalactitas desde el cielo abierto.

**M6 — Demasiada piedra dura.** Pradera Kanto debía tener "occasional boulders", pero tiene un 12–21 % de HARD; el volcán, un 31–39 % (medido). En un tercio del mapa los cráteres son un 32 % más pequeños: la destrucción se siente débil (`TerrainGenerator.ts:458-474`).

**M7 — Los puentes de madera no se anclan a la superficie.** La altura es aleatoria o fija (`TerrainGenerator.ts:211-216, 318-324, 393-404`) y no se adapta al terreno real. Hay extremos enterrados en acantilados o flotando en el aire.

**M8 — Arcos, pilares y plataformas nacen flotando.** Es el 3,7 % del terreno en islas y el 5 % en caverna (medido). Caen de forma imprevisible al primer impacto cercano, o nunca si son grandes (G25).

**M9 — Se puede aparecer sobre puentes, hielo o salientes finos.** `findSpawnPoints` (`TerrainGenerator.ts:652-669`) acepta cualquier sólido, incluidos puentes de 12 px que se queman con un disparo.

**M10 — Se puede aparecer a 32 px del líquido.** `TerrainGenerator.ts:654`. La primera subida de la muerte súbita (−36 px, `GameEngine.ts:1303`) ahoga a ese gusano.

**M11 — La IA atraviesa puentes y paredes finas.** Simula con paso de 1/20 s y muestreo cada unos 21 px (`AIController.ts:656, 719-722`). El comentario de la línea 610 dice 1/60.

**M12 — La IA usa un nivel de agua fijo.** `AIController.ts:691` usa `ny > 1050`, no el nivel actual del líquido (que sube).

**M13 — La IA cree que la Bola Sombra atraviesa la roca.** La simulación descuenta penetración sin mirar ROCK (`AIController.ts:724-729`), pero la física real explota contra la roca (`Physics.ts:254`).

**M14 — La IA ignora el amplificador de viento del clima.** `Physics.ts:158` aplica `windAmplifier`; `AIController.ts:634` no.

**M15 — Salto de rotación al re-soldar.** El bloque gira hasta 1,4 rad/s mientras cae (`GameEngine.ts:4519`), pero se suelda sin rotar (`:4603`): se ve un salto brusco.

**M16 — Los bloques desaparecen a los 4,5 s.** Si un bloque queda apoyado en un borde que no está bajo su centro (`GameEngine.ts:4590-4598`), se esfuma sin re-soldarse.

**M17 — Los bloques no chocan entre sí.** Se atraviesan y se sueldan superpuestos.

**M18 — Tras re-soldar no se vuelve a comprobar el soporte.** Un bloque soldado sobre un voladizo frágil crea nuevo terreno sin apoyo que nunca cae.

**M19 — Conectividad gruesa de 4 px.** Huecos de menos de 4 px cuentan como unión, y el contacto solo en diagonal cuenta como separación (`TerrainMask.ts:286, 355-382`). Hay piezas que cuelgan de "nada" y piezas apoyadas que caen.

**M20 — No hay tests de lo que más falla.** No hay pruebas de determinismo online del terreno, de paridad entre máscara y render, de sincronización de re-soldados ni de validez de spawns (`tests/terrainMask.test.ts` cubre 6 casos locales).

**M21 — La marea de Islas Espuma es acumulativa.** Sube el líquido 14 px de forma permanente en cada evento (`GameEngine.ts:3088`), sumado a la muerte súbita.

**M22 — Las rocas pueden tapar cuevas y túneles.** `addRockCores` se ejecuta después de las cuevas (`TerrainGenerator.ts:133`) y puede sellar la única entrada.

**M23 — Picos de memoria al reconstruir.** `rebuildFromMask` crea un `ImageData` nuevo de unos 10,5 MB, más otro igual si hay roca, en cada reconstrucción (`TerrainVisuals.ts:88, 105`). Provoca tirones de GC al volver a la pestaña o al resincronizar.

**M24 — El minimapa se reescala entero a cada cambio.** Cada vez que sube `visualVersion` se reescala el lienzo completo de 2400×1100 (`CanvasRenderer.ts:1170-1186`); excavando, eso son unas 7 veces por segundo.

**M25 — `carveBeam` ignora hielo y madera.** No aplica ×1,15 al hielo ni el bonus de fuego a la madera (`TerrainMask.ts:259-264`): un mismo material se rompe distinto según el arma.

**M26 — Los biomas solo cambian materiales.** La geometría es la misma para los 4 biomas. El comentario promete "landmarks" (`TerrainGenerator.ts:407-414`) que no existen.

**M27 — Los bloques no interactúan con nada más.** Cajas, minas, proyectiles y lápidas los atraviesan sin reacción.

**M28 — Colisión del gusano muestreada de forma escasa.** Cada 4 px y en 3 columnas (`TerrainMask.ts:586`, `Physics.ts:626-630`): los gusanos atraviesan los picos finos de los bordes dentados.

**M29 — La resincronización no detecta un corte perdido.** `App.tsx:405-406` hace `terrainVersion = max(version)`: si se pierde un mensaje, el siguiente "salta" la versión y el hueco nunca se pide de nuevo (y la condición `> tv + 1` en `:387` lo agrava).

**M30 — El sprite re-soldado tapa la roca.** `stampChunkSprite` (`TerrainVisuals.ts:588-593`) dibuja encima sin `restampRockRegion`, así que roca indestructible se ve como tierra.

---

## 30 errores LEVES

**L1 — Comentarios obsoletos o falsos.** Biomas que no existen ("Mt. Silver Snow", "Cerulean Cave", `TerrainGenerator.ts:411-413`), "vertex-for-vertex" (`TerrainVisuals.ts:41`), "seed-accurate" (`:597`) y "1/60" (`AIController.ts:610`).

**L2 — La miniatura no coincide del todo.** Difiere un 1,3–1,6 % del mapa real (medido): `fillNoisyEllipse` muestrea el ruido en píxeles (`TerrainGenerator.ts:602`) y las rocas consumen el RNG de forma distinta.

**L3 — La miniatura no muestra la piedra dura.** Se pinta como tierra (`TerrainVisuals.ts:661-665`).

**L4 — Hay hierba en el suelo de las cuevas.** El contador de profundidad se reinicia en cualquier aire (`TerrainVisuals.ts:156-162`).

**L5 — No hay contorno entre materiales distintos.** Solo hay borde contra el aire.

**L6 — El chamuscado es igual en todos los materiales.** El mismo `scorchColor` sobre nieve, hielo y madera.

**L7 — Los restos de tierra al aterrizar un bloque siempre son marrones.** `#92400E` aunque el suelo sea morado (Lavanda) o gris (volcán) (`CanvasRenderer.handleTerrainChunkLanded`).

**L8 — Casi no hay hielo.** Solo un 1,3–1,5 % en islas y caverna de Espuma (medido): el rasgo del bioma casi no aparece.

**L9 — Pradera Kanto no tiene materiales blandos ni hielo.** La destrucción es uniforme y poco variada.

**L10 — La isla santuario puede fusionarse con islas cercanas.** En flotantes, con las islas de carril 3 y 4.

**L11 — Los puentes flotantes atraviesan la isla de en medio.** Unen las islas i e i+2 (`TerrainGenerator.ts:393-404`).

**L12 — Islas: poca variedad.** Solo 1–2 canales y un único puente, en el primero.

**L13 — Las paredes laterales de la caverna se pueden destruir hasta el borde del mundo.**

**L14 — La estalactita aparece de la nada.** No se arranca ningún trozo del techo.

**L15 — Se puede teletransportar a bolsas de aire selladas.** Sin salida si no quedan herramientas de excavar.

**L16 — El spawn de emergencia es destructivo.** Sobrescribe roca y madera y crea un saliente suelto (`TerrainGenerator.ts:713-714`). Es raro: 0 de 25 mapas con 8 gusanos.

**L17 — Los bloques que caen al líquido se quedan medio sumergidos.** El umbral se mide desde su centro.

**L18 — Umbrales de ahogo inconsistentes.** +4 en proyectiles y bloques, +8 en gusanos.

**L19 — En material blando, el agujero es mucho mayor que el radio de daño.** Hasta ×1,46.

**L20 — Escalones en los cráteres.** Aparecen al cruzar el límite entre dos materiales.

**L21 — `atan2` por cada píxel.** `carveCircle` lo llama hasta unas 95 000 veces por explosión grande.

**L22 — Cuatro arrays nuevos por explosión.** `extractDetachedChunks` los reserva en cada llamada.

**L23 — Número mágico en los fósiles.** `mask.get(...) !== 1` (`TerrainVisuals.ts:336`); además los fósiles solo salen en tierra.

**L24 — El daño por aplastamiento no depende de la masa.** Va de 6 a 22 con una fórmula fija.

**L25 — No quedan escombros.** Los bloques de menos de 220 px desaparecen al aterrizar.

**L26 — Los cráteres no reciben capa nueva.** No se regenera hierba, nieve o ceniza en la superficie expuesta.

**L27 — Cuevas predecibles.** En Islas siempre están en y 640–800 y siempre hay 2–3.

**L28 — El fondo no depende de la topografía.** Las colinas y el cielo son iguales en Caverna.

**L29 — El minimapa no muestra los bloques que caen.**

**L30 — Tamaño de mapa único.** 2400×1100 tanto para 1v1 como para 4v4.

---

## Orden de arreglo recomendado

1. **Paridad entre máscara y render** (G1, G2, G20, M1, M2): es lo que el jugador nota antes, por las colisiones invisibles.
2. **Determinismo online** (G3–G14, M29): una única fuente de verdad. El servidor envía todas las mutaciones (cráteres con material y fuego, re-soldados) y, si falta historial, una instantánea comprimida.
3. **Seguridad de los gusanos** (G15–G18, G23, G24).
4. **Derrumbe real** (G19, G25–G30): flood fill global sobre rejilla gruesa y bloques grandes por tiles.
5. Equilibrio de materiales y generación (M6–M10, M22, M26) y el resto.
