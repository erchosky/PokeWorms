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
