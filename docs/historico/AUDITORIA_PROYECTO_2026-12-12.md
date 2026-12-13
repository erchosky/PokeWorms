# Auditoría de PokéWorms · 12 de diciembre de 2026

Base local `main` en `c00c389`. Se revisaron las rutas de juego y los componentes que intervienen en ellas. La cobertura del servidor y la red se apoya en compilación y pruebas automatizadas. La revisión manual fue selectiva.

## Cambios que se pueden probar

Desde el menú, abre **Práctica**. El objetivo es dañar a los tres muñecos. Los anillos con marca de verificación indican qué tipos ya han recibido daño. Se puede acertar a varios con un único ataque. Los muñecos recuperan vida cada turno, las marcas se mantienen y el botón circular reinicia el contador. No concede XP ni cambia la partida guardada.

Al cargar un disparo se muestran el ángulo, la potencia prevista al soltar y el arco. El dorado indica la ventana de disparo perfecto y el cian indica carga normal. El círculo del impacto muestra el radio de la explosión principal. La guía usa el mismo lanzamiento y los mismos pasos de física que el juego. Simula hasta cuatro segundos contra la escena actual. Un blanco que se mueva, la dispersión de fragmentos y las reacciones en cadena pueden variar el resultado. No hay guía adicional en partidas normales ni en línea.

| Prioridad | Hallazgo | Cambio y alcance |
| --- | --- | --- |
| Alta | El botón de práctica solo aparecía al acabar el tutorial. Su reloj descontaba 999 segundos. | Acceso directo y puntería sin límite en práctica. La retirada y los tiempos de resolución se conservan. |
| Alta | La interfaz permitía elegir en fases en las que el motor rechazaba el cambio. Favoritos ignoraba las reglas de desbloqueo inicial. | Motor y controles consultan la misma fase. Favoritos respeta el esquema y la munición. Tab y Q no alternan repetidamente al mantenerlos pulsados. |
| Media | La cámara cortaba el último blanco y las etiquetas se superponían en horizontal. | Encuadre adelantado al apuntar en práctica, nombres por tipo, multiplicadores compactos y alineación de insignias. Se retiran avisos de último superviviente en entrenamiento y mensajes superpuestos en práctica. |
| Media | El indicador CPU podía aparecer para otra persona conectada. | La etiqueta usa el controlador del personaje y del equipo. Se probó el componente con un turno humano remoto. |
| Media | Los textos alternativos de eficacia indicaban valores antiguos. | Usan el multiplicador del impacto. Se conserva el cálculo de daño y el texto principal de la tabla de tipos. |

## Evidencias y cobertura

- **Código y empaquetado.** 304 pruebas en 45 archivos. Pasaron `npm test`, `npm run lint`, `npm run build`, `npm run build:server` y `npm run typecheck:server`. Se conservan las huellas deterministas existentes. Cuatro pruebas nuevas cubren el reloj y disparo, los siete proyectiles cargables, las marcas únicas y la identificación de una persona remota.
- **Chrome local.** A 1366 × 768 se recorrieron menú, tutorial, Pokédex, logros, ajustes, configuración, entrada a multijugador, reto diario y partida rápida. Se comprobó carga, vuelo, retirada y pausa. Una partida reanudada tras entrar y salir de práctica conservó Cavernas Celeste, topografía flotante y los seis valores de vida.
- **Pantalla de 812 × 375.** Se abrió el arsenal, se eligió Trueno y se alcanzaron Planta, Fuego y Agua. Al siguiente turno los tres recuperaron la vida, el contador seguía en 3/3 y al reiniciar volvió a 0/3. Se comprobó la vuelta al menú. Se utilizó Chrome de escritorio con ventana reducida y entrada de teclado y ratón.
- **Motor.** Seis partidas locales de dos equipos de dos CPU de nivel entrenador en islas con semillas 4242 a 4247 alcanzaron MATCH_OVER. La prueba simula el motor sin dibujar cada fotograma. No evalúa el equilibrio estadístico.
- **Red y datos.** La suite incluye salas, espectadores, sincronización del terreno, clasificación, persistencia, controles de acceso, progresión, repeticiones y audio. No se conectó a producción, no se modificaron bases de datos del usuario y no se hizo una prueba de carga externa. Los avisos de jsdom sobre audio y Canvas limitan lo que pueden demostrar esas pruebas.

| Bioma | Semilla | Turnos hasta el final |
| --- | --- | --- |
| Pradera Kanto | 4242 | 26 |
| Ruinas Viridian | 4243 | 9 |
| Cavernas Celeste | 4244 | 20 |
| Islas Espuma | 4245 | 28 |
| Torre Lavanda | 4246 | 32 |
| Volcán Canela | 4247 | 34 |

## Rendimiento y pendientes

1. Vite avisa del módulo de relieve de 521,34 kB minificado y 130,49 kB con gzip. Conviene medir la primera partida en móvil antes de dividir la carga. Los recursos locales de audio ocupan aproximadamente 18 MiB y los sprites 7 MiB en disco. Esto no equivale a la descarga inicial.
2. En Chrome local se midieron 1.000 predicciones tras 200 de calentamiento, alternando cuatro ataques. La media aproximada fue 0,012 ms y el percentil 95 fue 0,1 ms. La resolución del reloj limita la precisión. La medida excluye el dibujo, el resto del motor y el coste de la GPU.
3. Falta validar en Safari, móvil físico, mando y una sala real de dos clientes con latencia. Priorizar la apertura del arsenal al cambiar de turno y las etiquetas de jugadores remotos.
4. La interfaz inglesa aún contiene textos en español. Quedan fondos específicos de algunos biomas según FALTANTES.md. El estilo de los fondos y el calentamiento de las hojas de explosión requieren una revisión independiente en dispositivos de menor potencia.
