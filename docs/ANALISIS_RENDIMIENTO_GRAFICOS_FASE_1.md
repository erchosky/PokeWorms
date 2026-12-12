# Análisis de rendimiento · rama `graficos-fase-1`

Fecha: 12 de diciembre de 2026. Commit analizado: `2efb137`, comparado con `main`.

## Veredicto

**Se puede integrar.** En régimen estable la rama cuesta lo mismo por fotograma que `main`. Hay dos costes nuevos que conviene corregir antes o justo después de integrarla:

1. **Un tirón de 5 a 11 ms la primera vez que se dibuja cada explosión elemental** (medido en un Mac con Apple Silicon). En móviles será mayor.
2. **Cada partida descarga unos 1,6 MB más y ocupa unos 19 MiB más de memoria decodificada.** Se precargan las 8 hojas de explosión aunque la partida solo use 2 o 3 elementos.

## Qué cambia

| Grupo | Archivos | En disco | Decodificado (RGBA) | ¿Se precarga en cada partida? |
| --- | ---: | ---: | ---: | --- |
| Hojas de explosión (1024 × 512, 8 fotogramas) | 8 | 1384 KiB | 16,00 MiB | Sí, las 8 |
| Franjas de fluido (1024 × ~180) | 5 | 181 KiB | 3,64 MiB | Solo la del bioma (≈ 0,7 MiB) |
| Proyectiles extra (256 px) | 7 | 80 KiB | 1,12 MiB | Sí |
| Interfaz: mira, objetivo de rayo, portal (256 px) | 3 | 61 KiB | 0,75 MiB | Sí |
| Cajas nuevas (192 px) | 3 | 28 KiB | 0,42 MiB | Sí |
| Efectos de gusano: estados, insignias, gota (128 px) | 6 | 24 KiB | 0,38 MiB | Sí |
| Costra de Celeste | 1 | 45 KiB | 0,47 MiB | Solo en ese bioma |
| Iconos de arsenal (Protección, Pulso Cura) | 2 | 16 KiB | 0,20 MiB | No, solo en el menú |
| **Total** | **35** | **1,78 MiB** | **22,97 MiB** | **≈ 1,6 MB y ≈ 19 MiB por partida** |

Los recursos secundarios se piden 140 ms después del terreno y del cielo, así que no retrasan la primera imagen de la partida.

## Mediciones

Entorno: Chrome 156 en el Mac de desarrollo (10 núcleos, DPR 2), servidor Vite de desarrollo y lienzo de 2560 × 1305 (el monitor 2K de pruebas). Cada medida incluye `getImageData(0,0,1,1)` para obligar a terminar el trabajo de GPU. Así se pueden comparar los valores entre sí, aunque no son tiempos absolutos de fotograma. Para comparar con `main` en la misma compilación, se anuló el sprite nuevo y el renderizador usó su camino de respaldo, que es el código de `main`.

### 1. Explosiones en régimen estable: sin diferencia

Seis explosiones de radio 60 en pantalla, tres rondas y 108 fotogramas por caso. El valor es la media de dos repeticiones.

| Calidad | Respaldo (como `main`) | Con hojas animadas |
| --- | ---: | ---: |
| ULTRA | 19,7 ms | 19,6 ms |
| Alta | 19,4 ms | 19,0 ms |
| Media | 14,3 ms | 14,5 ms |

La hoja animada añade un `drawImage` por explosión y omite el destello genérico y los rayos. El balance es neutro y la diferencia queda dentro del ruido. El grupo nuevo tiene como máximo 12 explosiones, no reserva memoria por fotograma y descarta las que quedan fuera de cámara.

### 2. Agua, lava y niebla: sin diferencia

`drawFluid` a 2560 px de ancho con 90 fotogramas por bioma. La franja nueva se dibuja en dos capas desplazadas.

| Bioma | Camino antiguo | Franja nueva |
| --- | ---: | ---: |
| Volcán Canela | 3,77 ms | 3,76 ms |
| Islas Espuma | 3,55 ms | 3,54 ms |
| Torre Lavanda | 3,48 ms | 3,47 ms |
| Ruinas Viridian | 3,62 ms | 3,61 ms |
| Cavernas Celeste | 3,56 ms | 3,56 ms |

Las 5 a 7 copias de imagen por capa no se notan frente al trazado y relleno de la ola, que ya existían.

### 3. Sprites pequeños: más baratos o iguales

| Dibujo | Coste por llamada |
| --- | ---: |
| Mira vectorial (`main`) | 7–15 µs |
| Mira con sprite de 256 px reducido a 26 px (rama) | 4–6 µs |
| Mira preparada a 52 px | 2,5–3 µs |
| Burbuja de veneno vectorial (`main`) | 1,0–1,3 µs |
| Burbuja de veneno con sprite de 128 px reducido a 10 px (rama) | 1,3–1,7 µs |

Son microsegundos y no afectan a los FPS. Reducir 256 px a 26 px en un solo paso sí puede dejar bordes dentados. Es un tema de calidad visual, no de rendimiento. `finishedObject` ya prepara las cajas a 128 px y se podría aplicar lo mismo a la mira, al portal y a los efectos de estado.

### 4. Primer uso de cada hoja de explosión: tirón

`preloadMatchAssets` descarga las hojas, pero no las decodifica ni las sube a la GPU. Ese trabajo ocurre en el hilo principal durante el primer `drawImage`, justo en el fotograma del impacto.

| Hoja | Primer dibujo | Segundo dibujo |
| --- | ---: | ---: |
| fire | 10,9 ms | 9,4 ms* |
| water | 6,6 ms | 0,1 ms |
| electric | 5,2 ms | 0,1 ms |
| grass / ghost / poison / rock / psychic | 4,7–5,1 ms | 0,0–0,1 ms |

\* La primera medida incluye el arranque del lienzo.

Se probó a calentar las hojas fuera del lienzo de juego, sin resultado:

- Con `img.decode()` el primer dibujo sigue costando entre 4,6 y 6 ms.
- Con `createImageBitmap()` cuesta entre 4,4 y 9,7 ms.
- Dibujarlas antes en otro lienzo tampoco ayuda: el primer dibujo en el lienzo de juego sigue costando entre 5,8 y 8,3 ms.

En Chrome, la subida a la GPU se hace por lienzo de destino. **El calentamiento tiene que hacerse en el propio lienzo de la partida.**

En este Mac, 5–11 ms se suman a un fotograma que en ULTRA ya ronda los 16,7 ms, así que la primera explosión de cada elemento puede perder un fotograma. En el móvil horizontal de pruebas el tirón será varias veces mayor. Es una estimación: no se ha medido en el teléfono.

### 5. Partida real (orientativo)

Partida rápida en Cavernas Celeste a 1366 × 768 en el panel del navegador, con unos 12 300 fotogramas:

- Mediana de 8,3 ms (pantalla de 120 Hz) y p95 de 33 ms.
- Una tarea larga de 120 ms al arrancar la partida.

Las cifras dependen del panel, que se ve reducido y comparte la ventana, y en ese intervalo no se registraron explosiones. Sirven para confirmar que la partida corre con fluidez, no para comparar con `main`. La tarea larga del arranque corresponde a la preparación del terreno y del cielo que describe `AUDITORIA_RENDER.md`, no a esta rama.

## Recomendaciones (por prioridad)

1. **Calentar las hojas de explosión en el lienzo de juego.** `CanvasRenderer.warmUp` ya aprovecha hasta 250 ms de la presentación. Se puede añadir un paso que dibuje una vez cada hoja cargada en el `ctx` de la partida, debajo de la presentación, y otro para la franja de fluido. Las partidas online y las reanudadas no tienen presentación: ahí conviene repartir el calentamiento en los primeros fotogramas, como mucho una hoja por fotograma.
2. **Precargar solo los elementos que se van a usar.** `explosionSheetFor` depende del tipo del arma, así que con el arsenal de los equipos se sabe qué hojas hacen falta. Lo habitual será `fire` más 2 o 3 elementos, lo que ahorra unos 0,9 MB de descarga y unos 10 MiB de memoria por partida. El resto se puede pedir en segundo plano.
3. **Plantear hojas más ligeras en calidad baja o media.** Con celdas de 128 px cada hoja ocuparía 512 × 256, una cuarta parte de la memoria y de la subida a la GPU. ULTRA y alta mantendrían las de 256 px, que en DPR 2 ya se amplían.
4. **Preparar los sprites pequeños al tamaño de pantalla.** Es opcional y mejora sobre todo la nitidez. El coste actual no es un problema.

## Revisión del código desde el punto de vista del rendimiento

- `ParticleSystem`: el grupo de explosiones tiene tamaño fijo y se compacta sin crear objetos. Los anillos animados se saltan el dibujo genérico. Correcto.
- `drawFluid`: usa dos capas, se limita a la vista y escala el ancho de 1024 px a 512 px. Correcto.
- `wormUiBitmaps`: la clave de caché cambia una sola vez, cuando llega la insignia, y se vuelve a preparar una vez. Correcto.
- `WeaponRenderer` y `WormRenderer`: llaman a `getExtraProjectile` y `getWormFx` en cada fotograma, que solo consultan un `Map`, y mantienen el respaldo vectorial si falla la carga. Correcto.
- `AssetLoader.getBiomeTextures`: con `texturePackKey` Cavernas Celeste deja de compartir el paquete de Espuma por la costra propia. Se decodifican 5 texturas más en ese bioma, solo al cargarlo.

## Pendiente de medir

- El tirón del primer uso y los FPS sostenidos en el móvil físico horizontal (~740 × 360).
- La memoria de vídeo real en Safari para iOS con los 19 MiB añadidos.
- Una comparación de una partida completa entre `main` y la rama en compilación de producción, con varias explosiones de elementos distintos.
