# PokéWorms

## Dirección del juego

Para analizar, desarrollar, pulir o validar el juego, usa **threejs-game-director** como skill principal. Lee su SKILL.md al comenzar. Busca las especialidades junto al director en la instalación activa y abre solo las que corresponden a la fase actual. Si falta alguna, indica la limitación. Las instrucciones explícitas del usuario tienen prioridad.

**develop-web-game queda exclusivamente como complemento opcional para pruebas y validaciones**. Puedes aprovechar su cliente de Playwright y los controles de simulación existentes. No la uses como guía principal ni para decidir la dirección artística, el diseño o la arquitectura.

Prioriza calidad gráfica, rendimiento, personajes, animaciones y jugabilidad. Al evaluar un cambio, comprueba que a la distancia real de cámara se distinguen el personaje activo, el objetivo, el ataque y su resultado.

## Selección por tarea

| Tarea | Skill |
| --- | --- |
| Bucle de juego, entradas, cámara, físicas, objetivos, ritmo y respuesta al impacto | threejs-gameplay-systems |
| Dirección de arte, siluetas, materiales, iluminación, shaders y presupuesto gráfico | threejs-aaa-graphics-builder |
| Explosiones, estelas, habilidades y sincronización visual de impactos | threejs-aaa-vfx-builder |
| HUD, menús, accesibilidad, adaptación de pantalla y controles táctiles | threejs-game-ui-designer |
| Diagnóstico de cuellos de botella, WebGL, memoria y fallos de entrada | threejs-debug-profiler |
| Pruebas en navegador, capturas, regresiones y compilación de producción | threejs-qa-release |
| Creación de modelos, esqueletos o clips de animación 3D | threejs-3d-generator |
| Ilustraciones, texturas, fondos e iconos nuevos | threejs-image-generator |
| Música, efectos de sonido, ambiente y voces | threejs-audio-generator |

## Aplicación al repositorio

- En trabajos amplios, define primero la acción, el riesgo, la recompensa y el reintento. Valida una escena representativa antes de extenderla. Para un ajuste puntual limita el trabajo a los sistemas afectados.
- El juego combina Canvas 2D, sprites articulados y pasos de Three.js. Conserva el estilo ilustrado, la opción persistida de calidad y la ruta sin WebGL. Reutiliza el arte local. No gastes créditos guardados ni inicies servicios de pago sin autorización.
- Mantén separadas la simulación determinista de src/engine, la presentación de src/renderer y la interfaz de src/ui. Deriva indicadores y recompensas de eventos reales. Verifica las repeticiones y la sincronización si cambia la simulación.
- Respeta los cambios locales. Trabaja en la rama solicitada. Publicar en remoto requiere petición expresa.

## Evidencia

- Consulta los scripts de package.json. Para cambios de código ejecuta las pruebas afectadas y, al integrar, npm test, npm run lint y npm run build. Si cambia código compartido con el servidor, incluye su comprobación de tipos y compilación.
- Con threejs-qa-release prueba controles reales, progresión, fallo y reintento según el alcance. Revisa errores y capturas durante una partida en escritorio y en horizontal táctil. Verifica movimiento, contacto y recuperación en secuencia cuando cambien animaciones o efectos.
- Para rendimiento compara la misma escena, cámara y calidad. Identifica el navegador, GPU o renderizado por software. Distingue tiempos de una operación de tiempos de fotograma. Comprueba el modo sin WebGL cuando cambie el renderizado.
- Para trabajos amplios conserva decisiones en artifacts/game-progress.md y resultados en artifacts/final-evidence.md. Declara las vistas antes de capturar siguiendo el manifiesto del director. Usa la rúbrica visual de diez categorías para valoraciones AAA. Registra las skills realmente leídas, mediciones, límites y qué queda sin verificar.
