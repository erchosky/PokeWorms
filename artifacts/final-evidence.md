# PokéWorms · revisión del 13 de diciembre de 2026

[Menú](polish-dec13-c/menu.webp) · [Historia](polish-dec13-c/historia.webp) · [Relieves](polish-dec13-c/mapas.webp) · [Seis biomas](polish-dec13-c/biomas.webp) · [Sala](polish-dec13-c/sala.webp) · [Combate](polish-dec13-c/combate.webp)

## Qué ha cambiado

Los encuentros usan los personajes, jaulas y recompensas del nivel. Las seis miniaturas del selector se calculan con su semilla por turnos. El podio, los diálogos y las salas comparten el tratamiento de los botones y las escenas. En batalla hay más contraste de figura y suelo, contornos con luz, indicadores separados y corrección de la doble sombra nocturna. Se conserva la calidad guardada y la alternativa 2D. La distribución relativa ahora resuelve los fondos desde la página y evita las peticiones fallidas a assets/art.

## Resultados y límites

- Chrome 158, ANGLE Metal en Apple M5. En Práctica Ultra con cámara fija y semilla 424242, la primera pasada redujo la mediana de 20 repintados completos de 8 a 5,7 ms en escritorio y de 8 a 6,1 en móvil emulado. Parciales de 0,4 ms en ambas versiones. Sin WebGL pasó de 7,7 a 5,9 y de 7,4 a 5,8 ms.
- Segunda pasada con 48 llamadas a render por vista, semilla 321. Alto de escritorio siguió en 0,2 ms. Ultra en Islas Espuma pasó de 0,5 a 0,6 ms. Son tiempos de JavaScript. No equivalen a FPS ni miden la espera de la GPU. El menú dejó de programar 90 cuadros de retratos cada 1,5 s con Ajustes abierto o movimiento reducido. Al volver recuperó los 90.
- El inspector adaptado a Chrome entra en Práctica y cambia de tipo en móvil. Estado libre sin gancho de escenario. El lienzo visible es 2D y renderBudget es nulo. Los contadores WebGL del informe son acumulados. La medición directa de los pasos internos registró 2 geometrías, 10–14 texturas y hasta 6 llamadas por cuadro estable.
- En local se comprobó salto de introducción sin disparar, carga y segundo toque, cambio de favorito, excavación, repetición, foto, reinicio y revancha. El podio produjo WebM con 72 cuadros y PNG alternativo. Para forzar derrota, victoria y recompensas de 1-1 se manipularon posiciones y estados en desarrollo. Tras recargar persistieron tres estrellas, dos rescatados y acceso a 1-2.
- Dos clientes locales llegaron a combate. En otra prueba con 16 jugadores y cuatro salas durante 40 s, el p99 del tick fue 0,72 ms y hubo cero intervalos superiores a 100 ms entre 5568 paquetes. Pendientes Internet real, Safari, móvil y mando físicos y una campaña completa.

## Valoración visual

Comparación interna con la isla anterior y las tres referencias de la rúbrica. La secuencia incluye carga, vuelo, daño, estrella y vuelta al turno.

| Categoría | Antes | Ahora | Evidencia |
|---|---:|---:|---|
| Dirección | 2 | 3 | El mismo lenguaje de carteles y medallas desde el mapa hasta el resultado |
| Protagonista | 2 | 3 | Postura, luz lateral, sombra y retrato activo |
| Rivales | 2 | 2 | Tipo y vida legibles, las etiquetas aún compiten en grupos |
| Interacción | 2 | 3 | Ventaja, daño y estrella real al acertar |
| Mundo | 2 | 3 | Seis paisajes con vegetación y profundidad propias |
| Materiales | 2 | 2 | Suelo estratificado y biseles, aún se repiten motivos |
| Luz | 2 | 2 | Mejor separación nocturna, iluminación ilustrada |
| Movimiento | 2 | 2 | Anticipación, vuelo e impacto sincronizados |
| Interfaz | 1 | 2 | Controles accesibles, queda poco margen en pantallas bajas |
| Rendimiento | 2 | 3 | Comparativas por escena y ruta 2D |

Media de 1,9 a 2,5. Es una valoración de las vistas revisadas. No acredita todas las combinaciones de tamaño, escala y multijugador.

Recursos leídos en la revisión y las tareas gráficas asociadas. threejs-game-director y evidence-manifest, threejs-gameplay-systems, threejs-game-ui-designer y ui-patterns, threejs-aaa-graphics-builder y visual-scorecard, threejs-aaa-vfx-builder y vfx-architecture, threejs-debug-profiler y debug-playbook, threejs-qa-release y release-checks, visual-test-harness y playtest-bot.

---

Integración final con 660 pruebas de 57 archivos, lint, build, typecheck:server y build:server superados. Entropía, densidad de bordes y contraste de 6,50 / 0,440 / 96,4 en escritorio y 6,74 / 0,456 / 131,1 en horizontal táctil.
# PokéWorms · revisión del 12 de diciembre de 2026

## Decisiones de dirección

Conservar la vista lateral 2.5D. El jugador debe poder identificar al combatiente activo, la ventaja de tipo y el punto de caída a escala de partida. En la isla de práctica el detalle que más ayuda a decidir es el multiplicador junto al blanco. Las expresiones faciales ganan valor en primeros planos. La prueba cubre esta isla, sin extrapolar sus resultados a todos los mapas.

| Prioridad | Hallazgo | Siguiente comprobación |
| --- | --- | --- |
| 1. Rendimiento y nitidez | El shader conserva la última luz por sprite. Al cambiar, characterShader.ts llama a readPixels antes de que characterRig.ts deforme los píxeles. Es un punto de sincronización potencial. MatchView.tsx reduce la resolución tras cuatro muestras bajo 40 FPS. | Comparar en GPU física la misma ráfaga con cuatro personajes, registrando p95 del tiempo de fotograma, lecturas y cambios de resolución. Incluir dos instancias del mismo sprite con luz diferente para detectar invalidaciones alternas. |
| 2. Personajes y animación | La cola tiene desfase propio, la cabeza sigue la pose y los ojos cambian con el estado. En vista amplia el gesto se pierde antes que la silueta. | Revisar en vídeo carga, retroceso y aterrizaje a escala real antes de añadir más detalle facial. Comprobar inmovilidad del punto de apoyo al cambiar de pose. |
| 3. Efectos y lectura | En el carril de práctica coinciden números de daño, estado, nombre y mira sobre tres blancos cercanos. El rayo y la trayectoria de proyectil tienen formas distintas. | Revisar separación de rótulos al encadenar efectos y priorizar el blanco activo. Comparar el fotograma de contacto y la recuperación con movimiento reducido. |
| 4. Jugabilidad y HUD | El reto original admitía tres impactos con una única arma. Ahora conserva ese objetivo y distingue el dominio de las ventajas. | El marcador sirve de acceso directo. Cada estrella requiere daño positivo clasificado como súper eficaz por el motor. Repetir un tipo no suma estrellas. |

## Ruta jugada

En Chrome, con simulación manual de desarrollo, se pulsaron los tres iconos por orden. Se mantuvo Espacio durante 28 pasos de simulación para Lanzallamas y 21 para Hidrobomba. Un clic sobre el tercer blanco dirigió Trueno. El marcador avanzó de una a tres estrellas y mostró «Maestro de tipos». El reinicio dejó el intento a cero. Volver al menú y recargar mantuvo el mejor resultado de 3/3 en el perfil local de prueba. Se conservan la física y la munición de práctica.

[Primer disparo](practice-dec12-b/aim.png) · [Objetivo completo](practice-dec12-b/mastery.png)

## Verificación

Pasaron npm test (312 pruebas, 46 archivos), npm run lint y npm run build. Vite avisó del módulo terrain-relief de 526,43 kB minificado, 132,62 kB con gzip. jsdom limita las pruebas de audio y canvas. La comprobación visual se hizo en Chrome.

Se usó el inspector de threejs-qa-release en una copia temporal adaptada a Chrome, SwiftShader, selección de Práctica, calidad ULTRA y orientación horizontal. En la vista táctil se tocó Fuego para equipar Hidrobomba. El manifiesto declara vistas actuales sin forzar un estado del motor. El inspector mide la imagen compuesta con HUD. El canvas visible es 2D y los pases WebGL usan otro contexto. Los contadores adicionales suman llamadas WebGL2 desde la apertura de la página hasta la captura, incluido el menú. No representan un fotograma ni permiten comparar FPS entre dispositivos.

| Vista de producción | Búfer | Entropía | Densidad de bordes | Dibujos WebGL2 | Lecturas | Errores de consola y página |
| --- | --- | --- | --- | --- | --- | --- |
| [Escritorio 1280 × 720](practice-dec12-b/desktop.png) | 1088 × 612 | 6,37 bits | 0,432 | 21 | 6 | 0 |
| [Táctil 812 × 375](practice-dec12-b/mobile.png) | 918 × 424 | 6,76 bits | 0,455 | 19 | 4 | 0 |

El primer pase mostraba el marcador sobre el borde inferior del botón de pantalla completa. El segundo separa ambos y aumenta el área táctil de los tipos. El verificador check_evidence.py validó los dos informes del [manifiesto](evidence.json). Las dos capturas de la ruta manual son adicionales. Quedan fuera de esta prueba un móvil físico, Safari, partidas en red y una medición de animación en vídeo.

## Valoración visual de Práctica

Evaluación provisional de las vistas finales según visual-scorecard.md y sus tres imágenes de referencia. Sin puntuación anterior comparable. El promedio de 1,9 sobre 3 está por debajo del umbral de 2,3 con mínimo de 2 por categoría.

| Categoría aplicada | Puntos | Evidencia |
| --- | --- | --- |
| Dirección artística | 2 | Contornos de cómic, terreno ilustrado y códigos elementales coherentes. |
| Personaje activo | 2 | Silueta, arma y flecha legibles. Las caras pierden detalle con la cámara abierta. |
| Rivales y obstáculos | 2 | Tres formas reconocibles con nombre de tipo y multiplicadores. |
| Interacciones y premios | 2 | El icono equipa, el aro señala ventaja y las estrellas sobreviven como récord local. |
| Entorno | 2 | Montaña, nubes y perfil destructible diferenciados. Se repiten los estratos inferiores. |
| Materiales | 2 | Roca, tierra y césped tienen bordes y texturas propios. |
| Iluminación | 2 | Luz de cielo, borde y suelo sobre las ilustraciones. El fondo nocturno conserva contraste. |
| Efectos y movimiento | 2 | Durante la prueba se distinguieron la carga, el vuelo, el impacto y la recuperación. Falta medir la sincronía fina. |
| Interfaz | 2 | Controles apartados del tiro en las vistas revisadas. Los rótulos se concentran al apuntar a Agua. |
| Evidencia de rendimiento | 1 | Contadores acumulados y resolución disponibles. Falta el coste por fotograma en hardware real. |

## Recursos utilizados

Dirección con threejs-game-director y evidence-manifest.md. Bucle con threejs-gameplay-systems. Evaluación de arte con threejs-aaa-graphics-builder, visual-scorecard.md y scene-1 a scene-3. Lectura de impactos con threejs-aaa-vfx-builder. Interfaz con threejs-game-ui-designer y ui-patterns.md. Diagnóstico con threejs-debug-profiler y debug-playbook.md. Pruebas con threejs-qa-release, release-checks.md e inspect-threejs-canvas.mjs. Se conservó la arquitectura existente y se usó Playwright para la secuencia de entradas. No se generaron recursos externos.

## Rendimiento en Alto y Ultra

Petición del 12 de diciembre por la tarde: el juego daba sensación de lag en Alto y Ultra. Hay que ganar rendimiento sin perder calidad. Skills leídas: threejs-game-director y threejs-debug-profiler con debug-playbook.md.

**Método.** Chrome 158 sin interfaz sobre un Apple M5 con Metal, sin renderizado por software. La ventana mide 2560 × 1305, como el monitor 2K de pruebas. Se probó con DPR 1 y 2. Se compararon dos builds de producción, la de HEAD y la modificada. Ambas usan la misma semilla, así que el mapa, la cámara y la escena coinciden. En cada escenario se tomaron 4 s en reposo y 14 s con un disparo, una explosión y el turno de la CPU. Las trazas de Chrome dan el tiempo ocupado por fotograma en el hilo principal y en el proceso de GPU. El tiempo de JavaScript se midió dentro del bucle del juego. Las causas se localizaron con el perfilador de CPU y con pruebas A/B que desactivaban capas en un build de desarrollo.

**Causas encontradas.**

1. La luz de los personajes usaba `readPixels` síncrono, con esperas de 10 a 25 ms. La luz depende del giro del cuerpo, así que la espera se repetía en cada fotograma mientras un personaje volaba. Además, cada sprite HD se deformaba en CPU, unos 44 ms en Ultra.
2. El terreno se ampliaba con `imageSmoothingQuality = 'high'`, un filtro bicúbico que costaba unos 21 ms de GPU por fotograma a 4K.
3. La primera vez que aparecía un arma, objeto o proyectil, `getImageData` leía un lienzo de GPU y esperaba unos 100 ms.
4. Al disparar se codificaba el terreno completo de forma síncrona: 3 ms en caliente y 11 ms en frío.
5. El escalado adaptativo bajaba la resolución al 75 % sin necesidad. Ocurría con el límite de 30 Hz de Chrome en batería y con los fotogramas irregulares de la carga inicial.
6. El programa del shader de personajes se enlazaba al primer uso, con una pausa de unos 100 ms.

**Cambios** (`src/renderer`, `src/ui/match` y el codificador RLE compartido):

- `gl/characterShader.ts`: la deformación y la luz se hacen en un solo pase de GPU. El pase reproduce la misma red de deformación y la misma interpolación bilineal, e ilumina los cuatro texeles antes de mezclarlos. El resultado se copia de GPU a GPU. La CPU queda como respaldo sin WebGL. El programa se compila de forma asíncrona junto al del terreno.
- `CanvasRenderer.ts`: el terreno se dibuja con suavizado `medium` y el resto mantiene `high`.
- `spriteFinish.ts`: los objetos que se preparan durante la partida usan `willReadFrequently`.
- `terrainMaskShared.ts`: el RLE compara cuatro bytes por paso y produce la misma salida. Lo cubre una prueba nueva. `MatchView.tsx` lleva el autoguardado a `requestIdleCallback`.
- `MatchView.tsx`: no se adapta la resolución durante la intro, en los 2,5 s iniciales ni con un ritmo estable de 30 Hz o más. Se recupera cuando el ritmo vuelve a ser estable. En desarrollo se expone `window.__POKEWORMS_DEBUG__` para diagnóstico.

**Paridad visual.** Se compararon la cadena original y la nueva en la misma página, con 4 personajes, con y sin destello y en tamaños de 128 y 384 px. La diferencia media fue de 0 en las 14 comparaciones. Como mucho 5 de unos 120 000 canales superaron 4/255, todos en bordes antialias. En el terreno ampliado a 4K, `medium` frente a `high` da una diferencia media de 0,77/255. La energía de gradiente sube de 985 a 1001, así que la imagen no es más blanda. En vista alejada ambas imágenes son idénticas.

| Escenario (producción, misma semilla) | Resolución antes → ahora | FPS en acción | Fotogramas JS > 16 ms | p99 JS | GPU por fotograma en acción |
| --- | --- | --- | --- | --- | --- |
| Alto, DPR 1 | 1920 × 979 (75 %) → **2560 × 1305** | 87,8 → 87,9 | 0 → 2 | 6,9 → 2,8 ms | 0,9 → 1,6 ms* |
| Ultra, DPR 1 | 2176 × 1109 → 2893 × 1475 | 80,0 → 86,0 | 1 → 1 | 10,1 → 1,6 ms | 1,5 → 6,5 ms* |
| Alto, DPR 2 | 3840 × 1958 → **4034 × 2056** | 76,6 → **88,0** | **28 → 0** | 46,5 → **2,8 ms** | 8,4 → **1,9 ms** |
| Ultra, DPR 2 | 2176 × 1109 (cae desde 4K) → **4034 × 2056** | 60,4 → **89,1** | **31 → 0** | 60,6 → **2,6 ms** | 14,8 → **2,0 ms** |

\* Con DPR 1, la versión nueva dibuja con más resolución que la base, que ya había recortado la imagen. Por eso su coste de GPU no se puede comparar directamente.

**Verificación.** Pasaron `npm test` (313 pruebas en 46 archivos), `npm run lint`, `npm run build`, `npm run typecheck:server` y `npm run build:server`. En la partida Ultra a 4K de la build de producción se recorrieron apuntar, cargar, volar, impactar y retroceder. No hubo errores de consola. Se revisaron capturas ampliadas de la luz de carga y del impacto.

**Límites y pendientes.**

- Las medidas se tomaron en un M5. En una GPU modesta las proporciones deberían mantenerse, pero no se ha comprobado.
- Falta Safari, un móvil físico y el modo en línea.
- Con DPR 1, Ultra supersamplea a 1,5×. Durante unos 3 s al inicio la GPU no llega a 60 FPS y la resolución baja a 2893 px, todavía por encima de la nativa. No se investigó más.
- Queda un tirón de unos 10 ms al desprenderse trozos de terreno (`extractDetachedChunks`). Está en la simulación determinista compartida con el servidor y no se modificó.
- Con Ahorro de energía y batería baja, Chrome limita la página a 30 Hz. El juego no puede evitarlo; ahora al menos conserva la resolución.

## Multijugador, reloj y pantalla completa

**Verificación.** Pasaron `npm test` (316 pruebas en 47 archivos, 3 nuevas en `tests/onlineSyncHealing.test.ts`), `npm run lint`, `npm run build`, `npm run typecheck:server` y `npm run build:server`.

- Fotograma clave: un cliente con un enemigo desplazado 400 px y marcado como muerto sigue mal con un delta normal y queda idéntico al servidor tras el fotograma clave. Ocupa menos de 1,5 KB con 4 gusanos.
- Búfer: con el ajuste anterior, un paquete con 50 ms de retraso abría un hueco de 80 ms (congelación). Con el nuevo todos los intervalos quedan entre 30 y 70 ms.
- Navegador (vite dev, panel integrado): reloj de turno a 60 s, que muestra "60" a 30 px (antes "1:00" a unos 17 px). Reloj de ajedrez a 12–13 px y legible. Con el escalado ya en su mínimo (0,75 por eje), al pasar de 1024 × 768 a 800 × 450 la resolución sube a 0,935 por eje. Antes se quedaba en 0,75. Sin errores de consola.

**Límites y pendientes.**

- No se reprodujo en directo el caso de los enemigos invisibles. Se corrigieron los dos huecos de sincronización encontrados, pero falta una partida privada real con 3 o más clientes para confirmarlo.
- No se midieron picos de ping reales en el servidor desplegado. Si el ping sube a la vez que caen los FPS, el retraso puede venir del propio fotograma del cliente y no de la red.
- No se probó pantalla completa real a 2K ni en móvil.

## Servidor: auditoría, mejoras y refactor

**Verificación.** Pasaron `npm test` (351 pruebas en 50 archivos; 10 nuevas en `tests/serverMatchModules.test.ts` y la de desconexión ampliada), `npm run lint`, `npm run typecheck:server`, `npm run build` y `npm run build:server`.

- Margen de reconexión, con servidor y sockets reales: tras cortar la conexión, los gusanos aparecen desconectados y sin bot. La CPU entra tras ≥ 5,75 s y el jugador recupera el control al volver.
- Terreno: primera explosión de partida de 7,7–10,1 ms a < 2 ms. Con precalentamiento, el peor tick de tres partidas de IA es de 2,7 ms. La huella del motor es idéntica en simulación, red y guardado. Solo cambia `mirror`, por el ajuste de interpolación del cliente (6 instantáneas actualizadas).
- Test de carga (24 jugadores, 6 partidas, Node local con tsx). CPU 5,3 % (antes 6,6 %). Tick p99 0,60–1,41 ms en tres ejecuciones (antes 0,75). +7 % de paquetes por los 30 Hz. 0 huecos de más de 100 ms.
- Código: 359 líneas añadidas y 590 eliminadas en `server/`, además de 5 módulos nuevos. `simulation.ts` pasa de 246 a 110 líneas.

**Límites y pendientes.**

- Sigue habiendo un tick aislado de 10–14 ms por ejecución del test de carga. No es la primera explosión ni el recolector (pausas ≤ 5 ms). Está sin localizar.
- El test de carga corre en el mismo Mac que el servidor. No se midió en el servidor desplegado.
- La huella del motor depende de las ediciones del modo historia en curso. Hoy coincide, pero habrá que revisarla cuando esa sesión cierre sus cambios.

## Historia: solapamientos, recompensas, escenas y carga diferida

**Verificación.** Pasaron `npm test` (55 archivos y 620 pruebas, 7 nuevas en `tests/storyRewards.test.ts`), `npm run lint`, `npm run build`, `npm run typecheck:server` y `npm run build:server`. Navegador: Chrome del panel integrado con `vite dev`.

- Solapamientos. Se midieron las intersecciones de todos los paneles del HUD con un script en la página. A 1280×720, en 1-1, el objetivo de historia pisaba el orden de turnos en una zona de 123×38 px. Ahora no hay cruces en 1-1 ni con el Arsenal abierto. En 812×375 táctil tampoco quedan cruces, también con el Arsenal (antes el cajón tapaba Fuego, Saltar, el arma y el viento). En 1-5 la barra del jefe queda bajo el orden de turnos.
- Escenas. En 1-1 se ve el plano general con «Capítulo 1 · Despertar», un barrido hasta los rivales con la línea de Gloomworm y la vuelta a Charizorm. El turno arranca después con el HUD. En 1-5 la cámara se acerca a Torterworm, con su nombre en grande y la pista de la coraza.
- Recompensas (1-5 simulado desde la consola). El panel muestra +180 XP, nivel 2 de Entrenador, Arcaworm y Ludicoworm desbloqueados, el logro «Resaca Superada» y la misión «Capítulo a Capítulo». Al continuar, Torterworm entra con su animación y aparece el avance «Próximamente… Capítulo 2 · La marea».
- Menú: «Continuar: 1-5 · El Guardián de la Pradera» con el porcentaje y las estrellas. Abre directamente la tarjeta del nivel.
- Chunk inicial: `game-engine` pasa de 721,03 kB (235,25 gzip) a 454,74 kB (156,32 gzip). `story-levels` (291,69 kB) solo se descarga al abrir la historia o en reposo desde el menú si ya la empezaste. No aparece en los `modulepreload` de `index.html`.

**Límites y pendientes.**

- No se vio en el navegador el final de temporada (capítulo 20): el HMR dejó dos instancias del store y el script no llegó a la interfaz. La lógica (`chapterFinished` y el reclutamiento) se comprobó y la vista comparte código con el final de capítulo, que sí se vio.
- `terrain-relief` (Three.js para Alto/Ultra, ya diferido) sigue en 527 kB y mantiene el aviso de Vite.
- Sin tocar: recompensas de temporada online, esperas en 4v4, el tick aislado de 10–14 ms del servidor y la división de los ficheros grandes.
- Sin Safari ni móvil físico.

## Rendimiento y calidad a la vez

Petición del 13 de diciembre por la noche: mejorar a la vez el rendimiento y la calidad visual. Skills leídas: threejs-game-director, threejs-debug-profiler y threejs-aaa-graphics-builder (solo los SKILL.md, sin sus referencias).

**Método.** Chrome sin interfaz sobre un Apple M5 con Metal (ANGLE), sin renderizado por software y con vsync a 60 Hz. Se compararon dos builds de producción sin minificar, la de HEAD y la modificada. Ambas usan `Math.random` sembrado, así que la partida rápida, la cámara y la escena coinciden. Se probó a 2560 × 1305 con DPR 1 y 2, y en móvil horizontal a 740 × 360 con DPR 3, táctil y CPU ×4. Por escenario se midieron 6 s de rAF, el perfil de CPU del hilo principal y una traza de Chrome para el tiempo ocupado de `CrGpuMain`. Las causas se aislaron quitando capas una a una en el build de desarrollo. El perfilador ralentiza lo suficiente para activar el escalado adaptativo, así que los FPS de Ultra se midieron sin él.

**Causas encontradas.**

1. Ultra a 2K: el cielo cacheado (3200 × 1680) se ampliaba un 4–15 % con suavizado `high` en cada fotograma. Quitar solo ese dibujo devolvía los 60 FPS. La orilla de Ultra añadía dos mezclas más a pantalla completa (10,9 Mpx por fotograma).
2. Medio y Bajo en móvil: la deformación de personajes en CPU (`sample`) ocupaba el 60 % del tiempo de JS del fotograma. Deformaba 144 × 144 px para un cuerpo que se ve a unos 58 px (Medio) o 31 px (Bajo).
3. Calidad: el contorno de un píxel del terreno, ampliado ×1,4 (2K) o ×2,8 (Retina), mostraba escalones en las pendientes. Medio dibujaba los personajes sin la luz del bioma ni la hora del día.

**Cambios** (`src/renderer`):

- `CanvasRenderer.ts`: el cielo se dibuja con `medium`. Medio pide la pasada de personajes (`usesCharacterLight`).
- `canvas/ultraScene.ts`: las dos sombras de la orilla se precomponen en la textura a ¼ de resolución.
- `terrainFinish.ts` y `gl/terrainRelief.ts`: el lienzo del relieve se crea en el primer horneado y Medio lo libera (`dropRelief`). Bajo libera el contexto como antes.
- `characterRig.ts`: niveles de 128, 64 y 32 px (`halveSprite`, filtro 2 × 2 premultiplicado) para la ruta en CPU. Se elige el menor que muestrea el cuerpo al menos 1,8 veces, con histéresis del 6 %.
- `TerrainVisuals.ts`: `antialiasSilhouette` en reconstrucciones completas y en cada cráter.

| Escenario (producción, misma semilla) | Antes | Ahora |
| --- | --- | --- |
| Ultra 2K, DPR 1 (3200 × 1631) | 53,3–54,2 FPS · p95 33,3 ms · GPU 997 ms/s (saturada) | **60,2 FPS · p95 16,7 ms · GPU 193–204 ms/s** |
| Ultra y Alto, DPR 2 (4034 × 2056) | 60 FPS | 60 FPS (GPU dentro del ruido: 150–260 ms/s en ambos) |
| Medio, móvil 1110 × 540, CPU ×4 | `paintCharacter` 41–47 ms/s · hilo principal 135–161 ms/s | **16–20 ms/s · 133–145 ms/s**, ahora con luz |
| Bajo, móvil 592 × 288, CPU ×4 | `paintCharacter` 16–18,5 ms/s · hilo principal 101–116 ms/s | **4,7–6,6 ms/s · 88–92 ms/s** |

**Paridad visual.**

- Cielo: en un fotograma congelado la diferencia media entre `high` y `medium` es de 0,5/255 (máximo 29). La energía de gradiente sube de 830 k a 851 k, así que la imagen no se ablanda.
- Orilla: frente a las dos mezclas originales, diferencia media de 1,7/255 por el desplazamiento de 1 px.
- Niveles del rig: a 30–33 px, diferencia media ≤ 1,25/255 con la ruta original (deformar a 128 y reducir). A 35 px o más el resultado es idéntico byte a byte. Ver [lod-33px-original-arriba.png](perf-quality-dec13/lod-33px-original-arriba.png).
- Contorno: [antes](perf-quality-dec13/borde-antes.png) y [después](perf-quality-dec13/borde-despues.png) a DPR 2, ampliados. El borde exterior pierde los escalones. Coste: unos 6 ms por mapa completo (40 ms la primera vez, bajo la intro) y menos de 1 ms por cráter.
- Luz en Medio: [antes](perf-quality-dec13/medio-luz-antes.png) y [después](perf-quality-dec13/medio-luz-despues.png). Captura completa en [movil-medio.png](perf-quality-dec13/movil-medio.png).

**Verificación.** Pasaron `npm test` (672 pruebas en 61 archivos; nuevas: `terrainSilhouette.test.ts`, niveles del rig, Medio en `terrainFinish` y `usesCharacterLight`), `npm run lint`, `npm run build` y `npm run typecheck:server`. Se cambió de calidad en plena partida (Alto → Medio → Bajo → Alto → Medio → Ultra → Medio): Medio conserva la pasada de personajes sin lienzo de relieve, Bajo libera el contexto y Alto y Ultra lo recrean. No hubo errores de consola.

**Límites y pendientes.**

- Todo se midió en un M5. La GPU de un móvil real, Safari y un dispositivo físico están sin probar. En Medio el coste de deformar sale de la CPU, pero aparece una copia de GL a 2D por cada pose (unos 8 ms/s con CPU ×4).
- El escalón interior entre el contorno oscuro y la nieve o la hierba sigue visible. El antialias solo suaviza el borde exterior.
- A 60 Hz con vsync no se ve el margen sobrante de Alto. Su coste de GPU no cambió de forma medible.

## Cambio de calidad y equilibrio por dispositivo

Skills: threejs-game-director y threejs-debug-profiler (ya leídas en la pasada anterior).

**Método.** Builds de producción de HEAD (base) y de la versión modificada, con la misma semilla, en Chrome sin interfaz sobre un M5. Un script recorre la interfaz real: Pausa → Vídeo → preset → Reanudar, en el orden Bajo → Medio → Alto → Ultra → Bajo → Ultra → Alto → Medio → Bajo. En cada paso se registran las pausas de rAF, las tareas largas, la resolución del lienzo, la memoria JS y los contextos WebGL creados y liberados. Escenarios: 2560 × 1305 y móvil horizontal 740 × 360 con DPR 3, táctil y CPU ×4. Las causas se aislaron con trazas de Chrome y perfiles de CPU del paso afectado.

**Causas encontradas.**

1. Entrar o salir de Ultra (o activar el relieve) horneaba los 15 mosaicos del mapa en un solo fotograma: 52 ms en escritorio y 84 ms en móvil.
2. Al salir de Ultra se tiraban todos los mapas de normales y se recalculaban a la vez. Un sprite HD de 384 px cuesta 28 ms con CPU ×4, uno de 128 px 2 ms. El sprite HD también se releía desde la GPU.
3. La primera explosión de la partida costaba 88–97 ms en móvil. 22 ms de ese tiempo eran la decodificación síncrona de las 8 hojas de explosión: el precalentamiento solo corría mientras había partículas, así que coincidía con el primer disparo. Esto no lo causaba el cambio de calidad: se reproduce igual sin cambiar de preset.
4. Escalado adaptativo: unos 30 FPS estables se tomaban por tope de batería y nunca se bajaba la resolución. Por debajo de 40 FPS se bajaba aunque no se ganara nada (CPU ocupada) y la imagen quedaba borrosa. Los 40–48 FPS se ignoraban.
5. Bajo dibujaba a 0,8× también en móviles de alta densidad: en un Xiaomi 12 cada píxel del juego se ampliaba ×3,4.

**Transiciones, pausa máxima tras reanudar (móvil con CPU ×4).**

| Transición | Antes | Ahora |
| --- | --- | --- |
| Alto → Ultra | 33–51 ms | 17 ms |
| Ultra → Alto | 80–90 ms | 17 ms* |
| Bajo → Ultra | 33 ms | 17 ms |
| Resto | 17 ms | 17 ms |
| Primera explosión de la partida | 88–97 ms | 57 ms |

\* En la secuencia larga, el paso Ultra → Alto coincide con la primera explosión de la partida (62 ms). En una partida de control sin cambios de calidad ese mismo momento da 57 ms. Lo que queda es la simulación (`triggerExplosion`, `extractDetachedChunks`), que comparte el servidor y no se tocó.

En escritorio 2K, las ocho transiciones quedan entre 17 y 33 ms (antes, Bajo → Ultra llegaba a 52 ms). En todos los casos se recuperan 60 FPS estables. Al bajar a Bajo el contexto WebGL se libera, la memoria JS vuelve a 50–58 MB y no hay errores de consola. La primera vez que se pasa de Bajo a Medio hay una pausa de 50 ms con el menú abierto: es la creación del contexto WebGL.

**Escalado adaptativo.**

- CPU ×25 en Ultra móvil: la versión base nunca bajaba. La nueva prueba 1665 px durante 3 s, no gana nada y vuelve a 2220 px. No reintenta en 90 s.
- GPU saturada con carga sintética en Alto 2K: las dos versiones bajan a 1920 px y se quedan a 61 FPS. La nueva lo hace tras comprobar la mejora.
- Pruebas nuevas (`adaptiveResolution.test.ts`): GPU lenta a 30 FPS estables, tope de 30 Hz o CPU ocupada, tartamudeo de 45 FPS, suelo, asentamiento, recuperación y cambio de tamaño durante una prueba.

**Bajo en móvil.** Pasa de 592 × 288 a 740 × 360 ([antes](perf-quality-dec13/bajo-movil-antes.png) y [después](perf-quality-dec13/bajo-movil-despues.png)): ojos, contornos y arma más nítidos. Con CPU ×4 el hilo principal queda en 94–96 ms/s (base: 114–150) a 60 FPS.

**Verificación.** Pasaron `npm test` (679 pruebas en 62 archivos), `npm run lint`, `npm run build` y `npm run typecheck:server`. El worker sale como `normalsWorker-*.js`, de mismo origen, permitido por `worker-src 'self'`.

**Límites y pendientes.**

- Sin iPhone, Xiaomi ni tablet reales: la CPU ×4 aproxima un móvil, pero no su GPU. Safari (módulos en workers y `createImageBitmap` desde la versión 15) está sin probar.
- La primera explosión mantiene unos 36 ms de simulación con CPU ×4 (unos 10 ms en un móvil rápido).
- La primera subida de Bajo a Medio hace una pausa de 50 ms con el menú abierto.
- `detectDefaultQuality` no se cambió. En iOS, `hardwareConcurrency` puede proponer un preset más bajo del que aguanta el dispositivo. El jugador puede cambiarlo.

## Tirones pendientes y peso de WebGL

**Entorno.** Apple M5. Simulación medida con `tsx` en Node. Navegador: Chrome con ANGLE Metal en el servidor de desarrollo, con el panel visible. Prueba de carga: `npm run loadtest -- --players 16 --per-room 4 --seconds 60`, cliente y servidor en el mismo Mac.

| Medida | Antes | Ahora |
| --- | --- | --- |
| Primera explosión de la partida, simulación (islas / cueva) | 6,7 / 8,0 ms | 0,2 + 0,3 ms (cráter + extracción) con el calentamiento |
| Extracción de trozos en régimen normal | p50 0,2 ms | sin cambio |
| Tick máximo del servidor, dos ejecuciones | 12,7 / 12,7 ms | 4,8 / 6,4 ms |
| Bloque WebGL descargado en Medio, Alto y Ultra | 541 kB (`terrain-relief` 15 + `three-core` 174 + `three-webgl` 352) | 17,7 kB, sin aviso de Vite |
| Preparación de los shaders | 15,7 ms | 2,4 ms |
| Primera subida de Bajo a Medio en partida | pausa de 50 ms (informe anterior) | peor fotograma 24,9 ms, sin tareas largas |

- Cargar Three en desarrollo costaba 75 ms y construir su `WebGLRenderer` 3,9 ms. El pase nuevo se construye en 0,7 ms. Crear el contexto WebGL2 cuesta 4,4 ms en los dos casos.
- Paridad comprobada en Chrome sobre el M5, comparando la versión con Three y la nueva en la misma página. Terreno: 4 combinaciones de luz, bioma y Alto/Ultra, más el repintado de un cráter, con 0 píxeles distintos (1,08 M opacos en cada una). Personajes: 32 dibujos de 4 sprites reales a 128 y 384 px, con deformaciones, luces y destello, con 0 píxeles distintos (1,2 M opacos).
- El precálculo y el calentamiento no cambian la simulación. La huella del motor (`engineFingerprint`) sigue idéntica. Pruebas nuevas: igualdad de trozos, migas y máscara frente al cálculo perezoso en 160 explosiones por topografía, y el calentamiento no toca la partida (`terrainMask.test.ts`). Calidad por defecto en iOS, iPadOS, Mac y Android (`defaultQuality.test.ts`).
- En el servidor, la extracción ya no supera 1,3 ms dentro de un tick. Los picos restantes de 4–6 ms son la planificación de la IA al empezar su turno. En la prueba de carga no coincidieron con ninguna pausa del recolector de más de 0,8 ms.
- Recorrido en el navegador: Bajo → Medio → Bajo → Medio → Alto → Ultra → Bajo → Ultra → Medio, sin tareas largas ni errores. En horizontal táctil 740 × 360, en Alto, el relieve y los personajes se ven iluminados y una explosión no hizo perder fotogramas (peor 9,2 ms a unos 108 Hz).

**Verificación.** Pasaron `npm test` (689 pruebas en 63 archivos), `npm run lint`, `npx tsc -b`, `npm run build`, `npm run typecheck:server` y `npm run build:server`.

**Límites y pendientes.**

- Sin Safari, iPhone ni Android reales: la detección de iOS se probó con cadenas de agente de usuario. La paridad de píxeles se comprobó solo en ANGLE Metal.
- La planificación de la IA sigue en un solo tick (2–3 ms aislada en el M5). Repartirla en varios ticks cambiaría la partida.
- La prueba de carga corre en el mismo Mac que el servidor. Allí, las mismas operaciones tardan 2–3 veces más que aisladas, y la causa no se ha aislado.
- `three` y `@types/three` siguen en `package.json` aunque ya no se importan.

## Auditoría y refactor de todo el proyecto

**Entorno.** Apple M5, Node 22, Chrome del panel de Claude a 800 × 600. Servidor de QA con base SQLite temporal.

| Hallazgo de la auditoría | Cantidad | Resultado |
| --- | --- | --- |
| Promesas sin esperar o mal pasadas (lint con tipos) | 9 | 2 marcadas con `void`, 1 reescrita; 6 manejadores de Colyseus cubiertos por `onUncaughtException` |
| Aserciones de tipo innecesarias | 25 | 18 quitadas; las otras 7 eran falsos positivos del análisis sin `strict` y se revirtieron |
| `switch` sin todos los casos | 1 | caso `null` explícito en la pausa |
| Módulos sin uso | 1 | eliminado (`LoadingProgressBar.tsx`) |
| Dependencias sin uso | 2 | `three`, `@types/three` |
| Tipos copiados entre fachada y módulo o entre cliente y servidor | 11 bloques | 7 tipos con nombre |
| Bloques repetidos de ≥10 líneas revisados | 18 | 5 unificados; los del motor y el terreno se dejan (bucles ajustados a rendimiento) |

- Ping del grupo, comprobado en el navegador: el grupo recién creado muestra «Ping: 11 ms» con barras verdes. Prueba nueva `tests/online/sessionChannels.test.ts`: con el código anterior da 999 ms y falla; con el nuevo pasa.
- Recorrido: menú → Reto diario → disparo cargado («¡Disparo perfecto!») → pausa → menú → Multijugador → Online → crear grupo → volver. Sin errores en la consola ni en el servidor.
- Tamaños de compilación: `story-levels` sigue en 292,50 kB (los diálogos movidos siguen en carga diferida), `game-engine` en 464,37 kB e `index` sube de 159,68 a 159,90 kB por `describeError`.

**Verificación.** Pasaron `npm test` (691 pruebas en 64 archivos), `npm run lint` con las reglas nuevas (comprobadas con un archivo trampa), `npx tsc -b`, `npm run typecheck:server`, `npm run build` y `npm run build:server`.

**Límites y pendientes.**

- Sin capturas en horizontal táctil (740 × 360) ni a 2K: ningún cambio afecta a la maquetación.
- No se probó una partida online completa con dos clientes. Los cambios de red (ping y sala) los cubren la prueba nueva y la suite online existente.
- `StoryRuntime` sigue siendo un único archivo de 2.320 líneas.

## Retención, firma y feedback de combate

Ejecutado el 15 de diciembre en Chrome del panel (escritorio 1600×900 y horizontal táctil 740×360), sin servidor online (las llamadas al ranking fallan en silencio).

- `npx vitest run`: 67 archivos, 722 pruebas en verde. Nuevas: `tests/engine/signatureMoves.test.ts` (11) y `tests/game/dailyRetention.test.ts` (10). Actualizadas: progresión (tickets), historia (subir de nivel da ticket), huella del motor (6 instantáneas regeneradas: la CPU usa su firma y se quitó `wormsEvolved`).
- `npm run lint`, `npm run build`, `npm run typecheck:server`, `npm run build:server`: sin errores.
- Navegador: menú con mutador «Blitz», racha y pase abierto; Partida Rápida con Banda Focus/Globo/Botas en ambos equipos; consejo de turno 1 y 2 (ventaja Hidrobomba ×1,75 contra Onixworm); F activa «Evolución Instantánea» (Adaptación); M muestra el mapa completo con discos de equipo y HP; en 740×360 la barra de equipo cabe tras compactar el botón de firma; Reto Diario «Blitz» (18 s, MS R6) hasta la victoria: puntuación, racha 1, misión «Campeón del Día» reclamada en la pantalla, +4 tickets y «A punto de caer».

Sin verificar: vibración real en Android y en mando (solo API y guardas), ranking diario contra el servidor real en el navegador (sí probado en `AccountStore`), música de tensión a oído, desglose de daño y punch en un disparo real (cubiertos por pruebas, no capturados).

## 15 dic · Combate 3 contra 3 y multijugador

Trabajo local sobre 47fd60d en main. Skills consultadas para esta intervención, con threejs-game-director como guía principal, fueron threejs-gameplay-systems, threejs-debug-profiler, threejs-aaa-graphics-builder, threejs-aaa-vfx-builder, threejs-game-ui-designer y threejs-qa-release. El juego usa Canvas 2D y efectos WebGL propios.

### Partida rápida en producción

Se declararon las vistas en [el manifiesto](evidence.json) antes de capturarlas. Las vistas corresponden a partidas activas. Se arrancó el juego por su menú con la calidad ULTRA guardada, con la misma secuencia seudoaleatoria de partida rápida en ambas versiones. Se comprobó el resultado en juego, con el mismo escenario de cueva y los mismos seis personajes. El inspector no seleccionó un estado interno. Sus informes de [escritorio](combate-15/desktop.json) y [móvil](combate-15/mobile.json) no registraron errores de página ni consola.

| Acción | Escritorio 1280 × 720 | Táctil emulado 740 × 360 |
| --- | --- | --- |
| Mapa anterior | [Antes](combate-15-base/desktop-mapa.jpg) | [Antes](combate-15-base/mobile-mapa.jpg) |
| Volver a situar los seis personajes | [Mapa](combate-15/desktop-mapa.jpg) | [Mapa](combate-15/mobile-mapa.jpg) |
| Medir potencia y ángulo | [Carga](combate-15/desktop-quickcharge.jpg) | [Carga](combate-15/mobile-quickcharge.jpg) |
| Seguir el ataque | [Vuelo](combate-15/desktop-flight.jpg) | [Vuelo](combate-15/mobile-flight.jpg) |
| Romper el soporte | [Contacto](combate-15/desktop-impact.jpg) | [Contacto](combate-15/mobile-impact.jpg) |
| Comprobar la caída y la retirada | [Resultado](combate-15/desktop-quickshot.jpg) | [Resultado](combate-15/mobile-quickshot.jpg) |

Se probaron M y el botón de mapa, regreso al combate, movimiento firma y carga con F y Espacio o con toques mantenidos. La plataforma caída hizo 24 de daño a Dragoworm. El equipo rival pasó de 334 a 310. Durante la retirada se comprobó el [reinicio desde pausa, desplazamiento y salto](combate-15/desktop-retry.jpg). También se comprobó la [ruta sin WebGL](combate-15/desktop-fallback.jpg) con el navegador iniciado con WebGL desactivado.

En otra partida se dejó jugar a la CPU. Tras Blastworm, Onixworm tomó el turno 2 y Jigglyworm el 3. Se abrió y cerró de nuevo el mapa, se volvió a cargar y disparar, y la partida llegó a la segunda ronda con Dragoworm controlado por la CPU y niebla densa en el turno 4.

### Rendimiento de la escena

Chrome 158.0.8127.109, ANGLE Metal sobre Apple M5, ULTRA, ventana 1280 × 720, búfer 1600 × 900. Se alternaron la compilación inicial (puerto 5187) y la revisada (5188), en orden inicial, revisada, revisada, inicial. Cada pasada midió 150 intervalos de animación por vista tras estabilizar la cámara y contó llamadas de dibujo durante otros 30 ciclos. Cámara centrada en (704, 587), zoom aproximado 1,264, y en (1200, 550), zoom 0,517 en el mapa. Los informes del inspector no miden el coste de los pasos WebGL fuera de pantalla. Se instrumentó por separado la llamada a CanvasRenderer.render y se consultó el adaptador WebGL2.

| Media del tiempo de JavaScript por llamada | Combate | Mapa |
| --- | --- | --- |
| [Primera serie](combate-15/rendimiento.json) | 0,98 → 0,79 ms | 1,24 → 0,80 ms |
| [Repetición tras ajustar las flechas](combate-15/rendimiento-final.json) | 0,98 → 0,79 ms | 1,07 → 0,75 ms |

En las dos series juntas, la reducción media fue de aproximadamente el 20 % en combate y el 33 % en el mapa. En la vista completa las llamadas WebGL drawArrays pasaron de 3,5 a 0 por ciclo y en combate se mantuvieron en 2,5. El intervalo p95 de requestAnimationFrame fue de 16,7 a 16,8 ms en ambas compilaciones. Son mediciones locales del trabajo de JavaScript, con variación entre pasadas. No se midió el tiempo de GPU ni una ganancia de FPS. El ajuste posterior de diálogos al mostrar daño se comprobó visualmente por separado.

### Red y regresiones

La segunda [prueba de carga local](combate-15/carga-local.txt) ejecutó `npm run loadtest -- --players 48 --per-room 4 --worms 3 --seconds 60 --port 2817` con datos temporales. En 12 salas, el percentil 99 del tiempo de actualización de sala fue 0,43 ms. El retraso cliente-servidor p99 fue 17,0 ms y se recibieron 28 572 paquetes sin intervalos consecutivos mayores de 100 ms. La primera ejecución también terminó sin esos cortes. La carga de las salas y los ataques varían entre ejecuciones.

- Pasaron 754 pruebas en 70 archivos con `npm test`. También pasaron `npm run lint`, `npx tsc -p tsconfig.test.json`, `npm run build`, `npm run typecheck:server`, `npm run build:server`, `git diff --check` y la comprobación de las 18 evidencias declaradas. El entorno de pruebas avisó de limitaciones de localStorage y reproducción de audio bajo Node.
- Se probaron un cambio de escudo perdido y su recuperación, daño acumulado, curación, sincronización completa, cancelación de carga con botón pulsado, desconexión del mando simulado, pérdida de foco, toques y cambio de cámara. Las seis huellas actualizadas solo difieren en los datos de red y en el cliente que los aplica.
- Límites de la comprobación. Falta validar en un teléfono físico, en Safari, con mando físico y con clientes en redes distintas. Los resultados locales no determinan la capacidad del servidor público.

### Revisión visual a distancia de juego

Valoración propia de 0 a 3 basada en la secuencia de cueva y la referencia anterior. La puntuación se limita a estas vistas.

| Categoría | Antes | Después | Observación |
| --- | --- | --- | --- |
| Dirección de arte | 2 | 2 | Se mantiene la paleta ilustrada y los retratos locales. |
| Personaje activo | 2 | 3 | El marco dorado y el anclaje identifican al activo también en el mapa. |
| Rivales | 1 | 2 | Retrato, tipo y vida separados. Los nombres largos aún se acortan. |
| Interacción y respuesta | 2 | 3 | Ángulo, carga, contacto y daño por caída se distinguen en secuencia. |
| Entorno | 2 | 2 | La estructura rompible y la línea del agua siguen visibles. |
| Materiales | 2 | 2 | Los cristales conservan el facetado tras reutilizar sus trazados. |
| Luz | 2 | 2 | El destello se distingue sobre la cueva. Sin cambio global de luz. |
| Movimiento | 2 | 2 | Se sigue el vuelo, la rotura y el regreso al personaje. |
| Interfaz | 1 | 2 | Los indicadores dejan libre el daño. Sigue habiendo poco margen en horizontal. |
| Rendimiento | 2 | 3 | Menos tiempo de dibujo en ambas vistas con la misma calidad. |

## Terreno a doble resolución y clima barato

Skills leídas: threejs-game-director, threejs-debug-profiler (con `debug-playbook.md`) y threejs-aaa-graphics-builder (con `visual-scorecard.md`). No se usó develop-web-game.

**Método.** Chrome sin interfaz sobre un Apple M5 con Metal. Se compararon una copia congelada del árbol de trabajo antes de empezar (47fd60d más la pasada de combate sin commit) y la versión modificada, con el mismo mapa, semilla, equipos y cámara. La partida se pausa, se dibujan 40 fotogramas seguidos y se fuerza a la GPU a terminar: la cifra es el coste completo por fotograma (CPU y GPU), sin el tope de 60 Hz. Mediana de 7 series en el servidor de desarrollo. Las transiciones se midieron en builds de producción con la interfaz real. Las pasadas anteriores medían el tiempo del proceso de GPU, que no mostraba el problema del clima.

| Escena (ms por fotograma) | Antes | Ahora |
| --- | --- | --- |
| Ultra 2K, despejado | 2,6–2,7 | 2,8 |
| Ultra 2K, niebla / arena / sol | 8,9 / 9,2 / 5,4 | **2,8 / 2,9 / 2,75** |
| Alto 2K, despejado / niebla / sol | 1,6 / 5,2 / 3,2 | 1,9 / **1,9 / 1,9** |
| Ultra DPR 2 (4034 × 2056), despejado / niebla / arena | 6,2 / 14,6 / 14,8 | **3,9 / 3,9 / 3,9** |
| Alto móvil (2220 × 1080), despejado / niebla | 1,0 / 3,2 | 1,1 / **0,8** |
| Medio móvil (1110 × 540), despejado / niebla | 0,7 / 1,3 | 0,6 / 0,8 |
| Fotograma con cráter de 180 px, Ultra 2K | 4,2 | 6,3 |
| Fotograma con cráter de 180 px, Alto móvil, CPU ×4 | 5,7 | 7,9 |

**Transiciones.** En producción, Alto → Ultra → Medio → Alto → Bajo → Ultra → Alto en 2K y en móvil con CPU ×4: 17 ms de pausa máxima al reanudar en las 12, 60 FPS, sin errores de consola y con el contexto WebGL liberado en Bajo. Con el menú abierto hubo alguna pausa de 50 ms (antes, hasta 150).

**Calidad, antes a la izquierda y ahora a la derecha.** [Pradera](terreno-2x-dic15/kanto-antes-despues.jpg), [volcán y torre](terreno-2x-dic15/volcan-lavanda-antes-despues.jpg), [ruinas y cuevas](terreno-2x-dic15/ruinas-cuevas-antes-despues.jpg), [musgo en móvil](terreno-2x-dic15/musgo-movil-y-lavanda-antes-despues.jpg) y [cráteres idénticos](terreno-2x-dic15/crateres-antes-despues.jpg). Vistas completas: [2K en Ultra](terreno-2x-dic15/escritorio-2k-ultra.jpg) y [móvil en Alto](terreno-2x-dic15/movil-alto.jpg).

**Planes B.** Sin memoria para el lienzo de 4800 × 2200 el relieve queda a 2400 × 1100. Sin WebGL se dibuja la pintura a 1×. Ambos comprobados en el navegador, sin errores.

**Verificación.** `npm test` (758 pruebas en 70 archivos, 4 nuevas), `npm run lint`, `npx tsc -p tsconfig.test.json`, `npm run typecheck:server` y `npm run build`. El bloque diferido `terrain-relief` pasa de 17,7 a 26,6 kB (10 kB con gzip).

**Límites y pendientes.**

- Sin móvil, tablet ni Safari reales. La CPU ×4 imita un móvil, pero su GPU no.
- Con cielo despejado y a 2K el fotograma cuesta entre 0,1 y 0,3 ms más que antes.
- El contorno dibujado puede separarse hasta medio píxel de mundo de la colisión. Los cortes rectos entre materiales vienen del mapa y siguen igual.
- Los trozos de terreno que caen se dibujan a 1× hasta que aterrizan.

## Arquitectura GPU unificada WebGPU / TSL (Los 12 Ejes)

Ejecutado el 15 de diciembre en la rama `gpu_rendering_architecture_upgrade` sobre macOS (navegador Chromium integrado con aceleración GPU, vistas `1280×800` escritorio y `844×390` móvil horizontal, servidor Vite local `http://127.0.0.1:5188/`). Sin generación externa ni servicios de pago.

### Verificación automática (tras la última edición)

- `npm run lint`: 0 errores, 0 avisos (`eslint src tests server scripts`).
- `npm run build` (`tsc -b && vite build`): compilación limpia. Chunks diferidos GPU: `gpu-renderer` 147,12 kB (47,58 kB gzip), `vendor-three` 832,77 kB (224,65 kB gzip).
- `npm run typecheck:server` (`tsc -p tsconfig.server.json`): sin errores.
- `npm test` (`vitest run`): **68 archivos, 729 pruebas en verde** (7 pruebas nuevas en `tests/renderer/gpuArchitecture.test.ts` + 7/7 huellas deterministas intactas en `tests/engine/engineFingerprint.test.ts`).

### Verificación en navegador en vivo

Recorrido real con teclado y UI sobre `http://127.0.0.1:5188/`: inicio de partida rápida (Torre Lavanda), disparo cargado con Lanzallamas e impacto/cráter con `+15% ¡DISPARO PERFECTO!`, cambio de calidad en caliente **Alta → ULTRA → Baja (Canvas 2D) → Alta**, selección de biomas **Islas Espuma** y **Volcán Canela**, y cambio de resolución a móvil horizontal `844×390`.

| Escenario capturado | Resolución | Calidad / Ruta | FPS observados | Errores consola/página | Observación visual verificada |
| --- | --- | --- | ---: | ---: | --- |
| Torre Lavanda (reposo) | 1280×800 | Alta (GPU) | 104 FPS | 0 | Terreno 512×512 opaco, luna circular, farol emisivo iluminando suelo, hierba vertical sin artefactos |
| Torre Lavanda (impacto Lanzallamas) | 1280×800 | Alta (GPU) | 92 FPS | 0 | Cráter excavado, llamas y rescoldos HDR, rótulos 1:1 nítidos sobre capa 2D transparente |
| Torre Lavanda (ULTRA) | 1280×800 | ULTRA (GPU) | 93 FPS | 0 | Relieve 2.5D profundo, iluminación multi-luz local y bloom selectivo sin quemar cielo |
| Torre Lavanda (Baja fallback) | 1280×800 | Baja (Canvas 2D) | 120 FPS | 0 | `[data-gpu-canvas]` oculto, fallback 2D intacto y transición en caliente limpia |
| Islas Espuma (vista alta y orilla) | 1280×800 | Alta (GPU) | 104–120 FPS | 0 | Aurora GPU verde-cian, hielo/nieve 2.5D, granizo instanciado, agua azul profunda con espuma fina en orilla |
| Volcán Canela (final tras ajuste `ActorGpuLayer`) | 1280×800 | Alta (GPU) | 89 FPS | 0 | Charizorm (izq.) y Onixworm (der.) con tintas y color calibrados (`DoubleSide`), basalto con vetas de magma y lava |
| Islas Espuma (móvil horizontal) | 844×390 | Alta (GPU) | 120 FPS | 0 | D-pad, Saltar, FUEGO, viento y barra de arma accesibles sin recortes inferiores |

### Valoración visual (rúbrica de 10 categorías · `visual-scorecard.md`)

Evaluación sobre las capturas de Torre Lavanda, Islas Espuma y Volcán Canela frente a la línea base anterior (media 2,5/3):

| Categoría | Antes | Ahora | Evidencia en capturas |
| --- | ---: | ---: | --- |
| Dirección artística | 3 | 3 | Estilo ilustrado preservado y reforzado con atmósfera propia por bioma (aurora, lava, niebla/faroles) |
| Protagonista | 3 | 3 | Deformación por arquetipo, normales por material, sombreado lineal calibrado (`DoubleSide`) y armas/manos iluminadas |
| Rivales y obstáculos | 2 | 3 | Siluetas, visores emisivos, barras de vida y props vivos con luz propia bien separados del terreno |
| Interacciones y premios | 3 | 3 | Disparo cargado, cráter, fuego y `+15% ¡DISPARO PERFECTO!` legibles en tiempo real |
| Entorno y profundidad 2.5D | 3 | 3 | Estratificación Z (cielo/aurora, paralaje far/mid, props, terreno 2.5D, agua, primer plano) |
| Materiales | 2 | 3 | Texturas nativas 512×512 en GPU, hielo/madera PBR, grietas, corteza superior y respaldo excavado |
| Iluminación y post | 2 | 3 | Hasta 8 luces dinámicas, oclusión 2D, bloom selectivo HDR (`> 1.15`), AgX y rayos ocluidos |
| Efectos y movimiento | 2 | 3 | Partículas GPU instanciadas, ribbons con erosión, coreografía de impacto y cámara con trauma/roll |
| Interfaz | 2 | 2 | HUD Retina 1:1 limpio sobre la escena; en móvil `844×390` la píldora superior derecha roza el contador FPS |
| Rendimiento | 3 | 3 | 89–120 FPS en escritorio Alta/ULTRA/Baja y 120 FPS en `844×390`; 0 copias WebGL2→2D en modo GPU |

Media visual verificada: **2,9 / 3,0** (mínimo 2 en todas las categorías).

### Skills y referencias leídas

`threejs-game-director/SKILL.md`, `threejs-aaa-graphics-builder/SKILL.md` (+ `technical-art.md`, `shader-cookbook.md`, `visual-scorecard.md`), `threejs-aaa-vfx-builder/SKILL.md` (+ `vfx-architecture.md`) y `threejs-qa-release/SKILL.md`.

### Límites y elementos sin verificar

- **Backend exacto (`webgpu` vs `webgl2`) en el navegador de QA:** El sandbox del subagente de navegador bloquea `page.evaluate`, por lo que no se pudo leer por JS `window.__POKEWORMS_DEBUG__.getGpuDiagnostics()` para certificar en texto si esa instancia de Chromium eligió WebGPU o el fallback automático WebGL2 de `WebGPURenderer` (ambas rutas compilan del mismo grafo TSL y el lienzo GPU `[data-gpu-canvas]` estuvo activo y verificado visualmente).
- **Otros 3 biomas y cinemáticas en vivo:** Se verificaron visualmente 3 biomas (Torre Lavanda, Islas Espuma, Volcán Canela); Kanto, Viridian, Cerulean y una cinemática de Historia completa con DoF/letterbox quedan cubiertos por pruebas unitarias (`gpuArchitecture.test.ts`), no capturados en vídeo.
- **Hardware físico móvil / Safari:** No probado en iPhone/Android físicos ni en Safari/WebKit real; queda pendiente en dispositivo.
- **Detalle menor de HUD en `844×390`:** La píldora superior de energía del gusano activo sigue rozando ligeramente el badge de FPS en pantallas muy bajas (`844×390`).

## Integración WebGPU por calidades

Skill leída: threejs-game-director. Navegador integrado (Chromium 156, macOS) con adaptador WebGPU disponible, servidor Vite de desarrollo.

**Verificación automática.** `npm test` (765 pruebas en 71 archivos), `npm run lint`, `npm run typecheck:server`, `npm run build` y `npm run build:server` sin errores. `dist/index.html` ya no precarga `vendor-three` ni `gpu-renderer`. Tamaños: `game-renderer` 71,6 kB gzip, `terrain-relief` 12,5 kB, `gpu-renderer` 28 kB y `vendor-three` 224,7 kB (estos dos solo en Ultra con WebGPU).

**Navegador.**

| Escena | Vista | Calidad | Ruta comprobada |
| --- | --- | --- | --- |
| Volcán Canela, noche | 1280×720 | Ultra | `backend: webgpu`, lienzo GPU visible |
| Torre Lavanda, noche y niebla | 1280×720 | Ultra | Disparo cargado de Lanzallamas, impacto, caída y retirada |
| Torre Lavanda | 1280×720 | Ultra → Alto → Medio → Bajo → Ultra en caliente desde pausa | Alto, Medio y Bajo en `canvas2d` con lienzo GPU oculto; al volver a Ultra, `webgpu` otra vez |
| Volcán Canela, día, vista completa | 1280×720 | Ultra frente a Alto | Lava GPU con superficie naranja y corteza oscura, como la 2D |
| Islas Espuma | 740×360 táctil | Ultra | `webgpu`, controles táctiles visibles |

Consola: sin errores del juego. Hubo errores de conexión porque el servidor online no estaba arrancado, y un aviso CSP aislado de un worker `blob:` en la primera carga que no se repitió.

**Límites y sin verificar.**

- Sin Safari ni iPhone o Android reales. En Safari sin WebGPU, Ultra debe quedarse en la ruta 2D: comprobado solo por código.
- Sin medición de rendimiento comparada entre Ultra WebGPU y Ultra 2D en la misma escena.
- Sin build de producción probado en el navegador (solo el servidor de desarrollo).
- No se revisaron uno a uno los cambios de la rama WebGPU en dibujo 2D compartido (elementos de bioma, esqueleto de personajes, manos sombreadas del arma): pasan las pruebas y se vieron bien en Alto, Medio y Bajo.


## Rendimiento y fallos del compositor Ultra

Chrome 156 (panel integrado), WebGPU sobre Metal en Apple M5, 1280×720 a DPR 2 (lienzo 2560×1440). Servidor de desarrollo. Misma partida guardada en modo `?step`, cámara fija.

| Medida (GPU, lote de 40 fotogramas) | Antes | Después |
|---|---:|---:|
| Fotograma Ultra completo | 0,80 ms | 0,70 ms |
| Coste de los rayos de luz | 0,27 ms | 0,18 ms |
| Desenfoque activo (diferencia) | +0,07 ms | igual, y 0 cuando está apagado |

- Partida de 20 s CPU contra CPU en Ultra: hasta 675 partículas, estelas y rayos dibujados, 14 cráteres. Sin errores de consola salvo las peticiones al servidor online apagado. Desaparece el aviso de dibujo con 0 vértices.
- Cráteres con la textura reutilizada: dos huecos rectangulares de 91×71 y 38×24 abiertos a mano aparecen con su forma exacta en Ultra.
- Filtros de foto (noir, retro), viñeta y bandas de cine comprobados en Ultra tras ramificar el shader.
- Frecuencia en escritorio: mediana 8,3 ms (120 Hz) en Ultra, Alto, Medio y Bajo. En la emulación móvil 740×360 el panel limitaba a 33 ms incluso con el render anulado: esas cifras no se atribuyen al juego.
- Pruebas: 776 en 72 archivos (3 nuevas de resincronización online, 1 de rótulos en el borde), lint, build, typecheck:server y build:server superados.

Sin verificar: GPU distinta del M5, móvil físico, build de producción en el navegador y una resincronización online real con servidor (cubierta por prueba unitaria).

## Servidor: tráfico de red y medición

Apple M5, Node 22, proceso servidor real (`npm run loadtest`) y banco sin red (`npm run bench:server`, 40 salas de CPU, 5 equipos × 5 gusanos, codificación msgpack igual que Colyseus).

| Medida | Antes | Después |
|---|---:|---:|
| Bytes por paquete (banco, 60 s) | 753 | 276 |
| Tráfico total de 40 salas (banco) | 2.863 KiB/s | 717 KiB/s |
| Paquetes enviados (banco, 60 s) | 46.706 | 31.987 |
| Paquetes recibidos por los clientes (carga real, 200 jugadores, 60 s) | 125.835 | 70.915 |
| Bocadillos por paquete (partida de 4 equipos) | 297 B | 10 B |

- Carga real, 200 jugadores en 40 partidas: 0 tirones antes y después, tick p99 0,27–0,52 ms, RAM ~320 MB. La CPU varió entre 10 y 17 % de un núcleo de una ejecución a otra con el mismo código (había otra sesión usando la máquina), así que no se atribuye cambio de CPU.
- Perfil del servidor real: la simulación es ~54 % del tiempo ocupado; red (Colyseus, ws, msgpack, writev) ~8 %. Memoria: ~3,2 MB por sala, estable durante la partida (2,6 MB del mapa).
- Huella determinista: en los 6 escenarios solo cambian `net` (formato de red) y `mirror` (copia del cliente); estado, HUD, eventos, cráteres, guardado y final idénticos. Nueva prueba que compara la copia del cliente con el servidor en cada paquete durante 90 s (proyectiles con sus datos de lanzamiento, bocadillos con su texto, vida ±0,15 s y posición sobre su gusano).
- Navegador: partida online real contra bots con el servidor local. El emote llega, su vida baja en el cliente entre paquetes y sigue al gusano; los proyectiles llegan completos en todos los paquetes (0 sin datos); 3 turnos sin errores de consola ni del servidor.
- 781 pruebas, lint, build, typecheck:server y build:server superados.

Sin verificar: Internet real, dos humanos a la vez y clientes de una versión anterior conectados a este servidor (el servidor drena partidas antes de reiniciar y el cliente se recarga).

## Sesión nocturna de QA · 16 de diciembre

Entorno: MacBook (Apple M5, Chrome del panel del navegador de Claude, WebGPU disponible). Servidor de QA en :2567 con base SQLite temporal y dos clientes Vite (:5199 y :5198, orígenes distintos = jugadores distintos). Producción probada con `npm run build && npm run build:server` y `node dist-server/index.mjs` en :2580 (el servidor sirve el SPA).

### Pruebas automáticas

| Comprobación | Resultado |
| --- | --- |
| `npm test` | 75 archivos, 786 pruebas en verde (5 nuevas de sincronización online) |
| `npm run lint`, `npm run typecheck:server`, `npm run build`, `npm run build:server` | limpios |
| Fuzz local CPU contra CPU (`tests/fuzz/matchFuzz.fuzz.ts`) | 3600 partidas: 0 excepciones, 0 fases atascadas, 0 partidas sin final |
| Fuzz local con jugador simulado (`FUZZ_HUMAN=1`) | 1000 partidas limpias (todas las armas, cancelaciones durante la acción) |
| Fuzz de salas grandes (`FUZZ_BIG=1`, hasta 10 equipos y 30 gusanos) | 400 partidas limpias |
| Fuzz online (`onlineFuzz.fuzz.ts`, servidor real → dos espejos, uno entra y reconecta) | antes del arreglo 2/6; después 2000/2000, 500/500 con jugador simulado y 300/300 en salas grandes |
| Carga (`npm run loadtest -- --players 100 --per-room 2 --worms 3 --seconds 60`) | CPU 13,5 % de un núcleo (pico 18,9 %), RAM 346 MB, tick p99 0,21 ms, retraso p99 18,2 ms, 0 tirones |

Los avisos «vivo con 0 PS» del fuzz se revisaron uno a uno: son la cuenta atrás de KO intencionada o un KO que se resuelve en 1–2 s al caer el gusano.

### Pruebas en el navegador

- Escritorio 1600×815 y 2560×1305: menú → partida rápida → pausa → calidades Ultra (compositor WebGPU), Alta, Media y Baja (sin WebGL) → menú. Sin errores de consola. FPS en el panel: Ultra 62–95, Media 71, Baja 120.
- Personalizada 2 contra 2 en «1 HP Caos» → derrota → «Otra igual» → nueva partida sin errores.
- Online (dev y producción): crear sala privada, entrar por enlace `?sala=`, chat, listos, partida sincronizada, recarga de un jugador a mitad de partida → aviso «Partida online en curso» → vuelve a su asiento, rendición, pantalla de fin en ambos, revancha votada por los dos.
- Móvil horizontal 740×360 (emulación táctil): aviso de volver, HUD, cruceta, Saltar y FUEGO; disparo táctil correcto.

### Arreglos (commits)

- 7981c1d · Online: terreno idéntico al servidor (versiones por operación, segmentos exactos de la excavación, último tramo al cortarla, zona de desprendimientos del servidor, sin operaciones duplicadas al entrar a mitad de partida).
- c268b13 · Volver a la partida online tras recargar. Retrato de «Tu Poké-Worm» dentro de su tarjeta con DPR 2.
- 11fb009 · Código de sala siempre como PKW·XXXXXX.
- 882f4d1 · Ultra: mapeo tonal Khronos PBR Neutral y sol del volcán menos naranja (antes Ultra se veía más lavado que Alta).

- 215a349 · La cola no anuncia «Buscando partida» si el servidor la rechaza.
- 9251d19 · Códigos de sala sin caracteres confundibles.
- d22c632, a7199a4 · Volver a una partida online sin fanfarria ni frases de inicio.
- b89d73f · Historia: «Reiniciar nivel» al quedarse sin herramientas en un puzle sin reloj.
- 74edbc5 · Tutorial con reloj ∞. def2ac7 · vibración tras el primer toque. 79780f7 · contraseña borrada tras iniciar sesión.

Pruebas añadidas en producción local: emparejamiento rápido 1 contra 1 (confirmación, caducidad y penalización), sala personalizada de tres bandos (dos humanos y CPU), crear cuenta, cerrar sesión e iniciar sesión. Fuzz de historia: 960 partidas sin excepciones; las únicas sin final son los puzles «3B» descritos arriba.

### Sin verificar o anotado

- Recargas en caliente de Vite a mitad de partida online congelan la vista; solo ocurre en desarrollo.
- Gloomworm elige su frase en cada cliente: dos jugadores pueden leer frases distintas para el mismo fallo.
- Los logros del cliente cuentan también los turnos que jugó la CPU por inactividad (el ELO ya los excluye).
- No se probó en un iPhone ni en un Android físicos, ni en Safari o Firefox.
- En móvil, FUEGO y Saltar pueden tapar un objetivo situado en la esquina inferior derecha.
- Hay que desplegar juntos el cliente y el servidor: los arreglos de red cambian los dos lados (los campos nuevos son opcionales, así que una mezcla no rompe, pero no corrige).

### Cierre y auditoría final de main · 9:20

La sesión se cortó por el límite de uso antes de la fase final programada para las 8:12. Se hizo al retomarla.

- Ramas y worktrees: los cinco worktrees (`game_retention_improvements`, `gpu_rendering_architecture_upgrade`, `merge_branches_into_main`, `optimize_menu_latency_server`, `pokeworms_massive_graphics_overhaul`) ya estaban contenidos en main y sin cambios sin commit. No hubo nada que fusionar. El trabajo de red del otro chat ya estaba commiteado en 4ffd408.
- Auditoría: `npm test` 787/787, lint, `typecheck:server`, `build` y `build:server` limpios. Fuzz: 200/200 partidas online sincronizadas, 300/300 locales limpias y 500/500 con reanudación (`FUZZ_RESUME=1`, commit e6af909).
- Navegador (build de producción en :2580): sala privada creada en escritorio (1600×815), entrada por enlace desde móvil horizontal (740×360), los dos listos, disparo sincronizado en ambos y consola sin errores.
- Sin push al remoto.

### Mejoras tras la noche · mediodía

Commits 44077bf a 2d1c0b8. `npm test` 791/791, lint, tipos y build limpios. Fuzz online 150/150. `npm run chaostest` (10–12 salas, 30–36 jugadores caóticos): servidor vivo, 0 errores de sala y 0 excepciones; 27–35 reconexiones correctas; las rechazadas eran caídas en el lobby tras una revancha o salas cerradas. En el navegador: Ultra → Alta → Ultra con el búfer liberado y restaurado, y el nuevo texto de la pausa.
