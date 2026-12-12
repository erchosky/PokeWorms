# PokéWorms · Auditoría gráfica del 12 de diciembre de 2026

## Diagnóstico y decisión

La copia local inicial usaba Canvas 2D. No había dependencia de Three.js, escena WebGL, modelos 3D ni materiales PBR. El escenario combinaba panoramas, píxeles calculados a partir de TerrainMask, dibujos vectoriales y sprites deformados mediante una malla 2D. La cámara ya contaba con zoom automático, control manual, interpolación y sacudidas. Las partículas ya tenían un límite por calidad y reutilizaban objetos.

Se mantiene un único lienzo visible. Three.js 0.187 añade una etapa opcional de iluminación del terreno en calidad alta. El mundo, la interfaz, las repeticiones y las fotos siguen usando las coordenadas del juego. La simulación y las colisiones quedan fuera de la etapa gráfica. Sustituir los personajes por mallas tridimensionales requeriría arte nuevo y volver a ajustar sus siluetas y movimientos.

## Revisión por sistema

| Sistema | Hallazgo y cambio aplicado |
| --- | --- |
| Composición | CanvasRenderer elige el terreno iluminado o el original. TerrainFinish controla importación, preparación, cancelación, fallos y liberación. TerrainRelief contiene la escena ortográfica, el plano, la textura y el shader. |
| Material y luz | El sombreado vertical previo no distinguía bien los voladizos. El shader aproxima el relieve a partir de la luminancia del dibujo y estima la exposición hacia arriba y abajo con muestras del alfa hasta 30 píxeles. La luz principal sigue la hora y el rebote toma el color del entorno. La capa profunda pierde contraste. Es una aproximación artística que también puede realzar el trazo de la textura. |
| Destrucción | El acabado trabaja en regiones de hasta 512 × 512 con un margen de 32 píxeles. Una edición invalida los bloques que pueden recibir su luz. Se agrupan las invalidaciones antes de pintar. El alfa procede del original. El minimapa sigue leyendo la capa base y los bloques en caída mantienen su dibujo previo. |
| Escenarios y cámara | Los panoramas acompañan parcialmente el zoom, sin cambiar el encuadre jugable ni la puntería. Los haces solares se integran al preparar el cielo. Las bandas provisionales se liberan al llegar el panorama. |
| Agua y lava | El agua y el pantano en alta reflejan una franja de paisaje anterior a los personajes y etiquetas. La franja de 768 × 80 se comprime y distorsiona en bandas. No es un reflejo de toda la escena. La lava proyecta luz cálida y omite la precarga del agua. La niebla de Lavanda conserva sus texturas. |
| Personajes | La cabeza y la cola se asientan con un desfase según la fuerza de aterrizaje. La sombra aérea busca suelo en un rango de 144 píxeles y se recorta cerca de bordes. Se omiten muestras transparentes de la malla. El destello de daño reutiliza la pose ya calculada y una máscara compartida. |
| Impactos | Los escombros cuadrados pasan a fragmentos facetados con 16 orientaciones en media y alta. La caché se limita a 32 colores. La exclusión fuera de cámara considera la expansión de los anillos. Se conserva el límite de 300, 210 y 110 partículas según la calidad. |
| Postprocesado | El filtro fotográfico se aplica una vez sobre la composición completa. No se aplica durante la partida normal. El soporte de filtros depende de Canvas 2D en el navegador. |
| Recursos | Se retiraron argumentos inactivos de PNG y JPG. Se conservan los reintentos WebP, las texturas compartidas por bioma, el escalado adaptativo de resolución y los límites de calidad. |

## Coste y degradación

- El módulo diferido de Three.js y el shader ocupan 520,12 kB minificados y 130,02 kB gzip en la compilación medida. Vite avisa al superar 500 kB. El menú y las calidades media y baja no lo necesitan. En alta se comprueba la creación del contexto antes de importar el módulo.
- El acabado adicional de 2400 × 1100 equivale a unos 10,1 MiB RGBA. La franja de reflexión añade unos 240 KiB. Son estimaciones de las superficies, sin contar copias del navegador, textura de trabajo, contexto ni memoria del controlador.
- Al iniciar, mientras compila, si falla la importación o al perder el contexto se usa el terreno normal. Tras un fallo se evitan reintentos en bucle durante esa instancia. Bajar calidad libera el contexto. Al volver a alta sin fallo se puede crear uno nuevo.
- Se midieron 15 dibujos de Three.js para reconstruir el mundo completo, 1 por cráter en la prueba sobre límites de bloque y 0 en el siguiente fotograma estable. Canvas 2D sigue pintando la partida. Un cambio global de luz, de bioma o de texturas requiere reconstruir los 15 bloques.
- En la primera versión, en Chrome sin interfaz, con recursos recién decodificados, una actualización inicial tardó entre 74 y 100 ms en varias ejecuciones. En ejecuciones instrumentadas el repintado de las texturas ocupó 22–34 ms y el primer acabado 9–13 ms. Son tiempos de envío y trabajo en el hilo principal. No miden el tiempo completo de GPU ni demuestran una ganancia de FPS. Conviene medir la carga inicial y el coste de copiar el agua en móviles físicos antes de ampliar estos efectos a calidad media.

## Validación

1. Chrome con Playwright, 1366 × 768, Paso del Eclipse, semilla 321, cámara en (1200, 580), zoom 0,65. Comparación de los seis panoramas, más impactos en Ruinas Viridian. Las partículas varían aleatoriamente.
2. En cada bioma se excavaron cuatro cráteres de radio 52 alrededor de (511, 510), (1024, 419), (1520, 451) y (2048, 500). Se comparó el RGBA del acabado incremental y el de invalidar todos los bloques sobre el mismo lienzo base. Cinco biomas coincidieron. En Pradera Kanto variaron 41 componentes de color en una unidad de 255. Ninguna diferencia de alfa frente al terreno base en los seis biomas.
3. Cambio de calidad media, baja y alta, pérdida forzada de contexto, filtro noir con canales RGB iguales, daño, movimiento, disparo, retirada, arsenal y pausa. Prueba de producción en Chrome a 1366 × 768 y con WebGL desactivado a 812 × 375. En este último caso el módulo de relieve no se descargó. En la vista estrecha algunos diálogos pueden coincidir con la interfaz durante la entrada.
4. Pasan npm test (293 pruebas en 43 archivos), npm run lint, npm run build y npm run typecheck:server. La suite jsdom avisa de que no implementa getContext. Las comprobaciones visuales y de WebGL se realizaron en Chrome por separado. Las cinco pruebas nuevas de terrainFinish.test.ts simulan la etapa gráfica para comprobar su ciclo de vida.

Quedan sin medir el rendimiento sostenido en GPU físicas, la memoria real de vídeo y el comportamiento en Safari móvil y en una partida de red entre dos equipos.

## Segunda pasada de rendimiento

Comparación en Chrome sin interfaz a 1366 × 768, calidad alta, Paso del Eclipse, semilla 321. Se midieron 80 fotogramas por escena, con cámara a zoom 0,84 y altura 630 para el agua. La prueba de excavación abrió un círculo de radio 18 cada tres fotogramas a la altura 512.

| Trabajo observado | Antes | Después |
| --- | ---: | ---: |
| Dibujos de relieve para 27 excavaciones | 74 | 27 |
| Copias para el reflejo con cámara quieta | 80 | 12 |
| Copias para el reflejo al desplazar la cámara | 80 | 63 |
| Copias para el reflejo durante las excavaciones | 80 | 27 |
| Intervalo medio de fotograma durante las excavaciones | 16,66–16,67 ms | 16,67 ms |

El shader lee posiciones enteras de textura. Se agrupan las zonas solapadas y se recorta el dibujo WebGL al área afectada. Para cambios pequeños se reutiliza una superficie adicional de 320 × 320, unos 400 KiB RGBA más su textura. El reflejo se vuelve a capturar al cambiar el terreno, el nivel o la vista. En reposo se limita a 10 capturas por segundo y las ondas siguen animadas.

En la primera partida local se aprovechan hasta 250 ms de la presentación para decodificar las texturas y preparar el mundo. En desarrollo con StrictMode se observó una reconstrucción de 17–18 ms frente a dos inicializaciones y un repintado. La prueba de carga aislada que acumula todos los recursos en un solo fotograma aún tardó 92–94 ms de CPU. No se observó un aumento sostenido de FPS.

Se retrasó la carga de las texturas 1,2 s y se probó tanto saltando la presentación como dejándola terminar. El terreno provisional se sustituyó al llegar las imágenes y se pudo seguir jugando tras forzar la pérdida de WebGL. Al terminar la repetición no hubo llamadas de dibujo durante 800 ms de reposo. Se comprobó el repintado tras redimensionar y el reinicio en cámara lenta.

## ULTRA en partida y menús

Se activa en **Ajustes → Vídeo → Calidad gráfica → ULTRA**. Se mantiene la detección inicial del dispositivo. El ajuste se guarda como `particleQuality` para preservar la compatibilidad con los perfiles existentes. La interfaz lee la misma preferencia que la partida. El cambio actualiza los recursos, la cámara y el lienzo sin reiniciar la simulación.

| Área | Comportamiento de ULTRA |
| --- | --- |
| Resolución | Objetivo mínimo de 1,5× en pantallas 1× con presupuesto de 3840 × 2160 píxeles. La resolución adaptativa puede bajar durante la partida. El cambio de tamaño se aplica antes de pintar para impedir un fotograma negro. |
| Escenario | Relieve de Three.js con normales de grano y de contorno, brillos y luz rebotada. El cielo conserva los haces de luz en su caché. La silueta del terreno proyecta dos sombras desplazadas y la vegetación sigue el viento. La sombra y las anclas se invalidan al cambiar el terreno. |
| Personajes | Fuentes WebP compartidas mediante referencias débiles y caché HD local. Una preparación como máximo por fotograma. El personaje activo y las vistas ampliadas usan texturas de 192 o 384 píxeles según la escala. Los planos generales conservan la textura ligera para los personajes lejanos. Las poses apuntan a 60 Hz. |
| Agua | Una captura de paisaje de 1536 × 320 por fotograma visible, antes de pintar personajes y etiquetas. La franja sumergida se distorsiona para simular refracción. Las salpicaduras generan hasta seis ondas de dos segundos. El nivel físico del agua queda intacto. |
| Acción | Luz localizada de carga, proyectiles y zonas activas incluso de día. Destellos de impacto limitados a la zona afectada. Los planos de inicio de turno, vuelo y KO respetan la cámara manual y el ajuste cinematográfico. |
| Interfaz | Portada con profundidad y partículas, paneles y cabeceras ilustradas, escena del mapa en preparación, sala y victoria, fondos por pestaña online, miniaturas y podio de doble resolución. El mismo ajuste se aplica al tutorial, presentación, controles, pausa, arsenal y repetición. |

### Medidas locales

Chrome de escritorio mediante Playwright. Paso del Eclipse en Pradera Kanto, semilla 321. Vista de 1366 × 768 con lienzo de 2049 × 1152, sin limitar la resolución adaptativamente durante el ensayo. Se tomaron 80 fotogramas por escena y se descartaron los diez primeros para calcular los tiempos. La comparación recoge dos versiones de ULTRA. La primera ampliaba la máscara de sombra a máxima calidad. La final reutiliza la iluminación del cielo y usa un filtro medio únicamente en la máscara de sombra desenfocada.

| Escena | Primera versión de ULTRA | ULTRA final |
| --- | ---: | ---: |
| Sin agua en pantalla | 28,60 ms | 16,67 ms |
| Agua visible | 32,31 ms | 16,67 ms |
| Desplazamiento horizontal | 31,09 ms | 16,67 ms |
| Impactos | 30,84 ms | 16,67 ms |
| 27 excavaciones | 30,78 ms | 16,66 ms |

Los tiempos son intervalos medios de presentación del banco de pruebas. La primera preparación completa aislada con lectura de píxel costó 131 ms. La resolución real, la carga de la interfaz y el dispositivo influyen en la fluidez. El módulo diferido de Three.js ocupa 521,34 kB minificado y 130,49 kB gzip. Se mantiene el aviso de tamaño de Vite.

Se verificaron los seis biomas, 24 cráteres, filtro monocromo, pausa, cambios de calidad, controles, multijugador local con dos clientes de distinta calidad, victoria y repetición. En Kanto, 44 componentes RGB del repintado parcial difirieron en una unidad frente al completo. Los otros cinco escenarios coincidieron y el alfa fue idéntico en todos. Se probó el respaldo 2D en Chrome con WebGL desactivado. Quedan fuera de esta medición los móviles físicos, Safari, el consumo de batería y una partida remota por Internet.
