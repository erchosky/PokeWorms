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
