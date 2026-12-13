# Auditoría completa de PokéWorms según «MEJORAS JUEGOS.pdf»

Fecha: 8 de diciembre de 2026 · Revisado sobre el código actual. **Actualizada** tras las mejoras de animación, iluminación, riesgo/recompensa, tensión, equilibrio y configuración, y con correcciones: tres puntos que marqué como pendientes ya existían.

**Leyenda:** ✅ bien resuelto · 🟡 existe pero se puede mejorar · ❌ falta · ➖ no aplica a un juego de artillería por turnos

**Estado técnico comprobado:** 20 suites y 132 tests en verde, TypeScript sin errores, ESLint limpio, CI con lint + tipos + tests + build + Docker.

---

## Resumen: lo que de verdad hace falta (por orden)

1. **Riesgo legal con la marca Pokémon.** Los nombres de criaturas (Charizorm, Pikaworm…), «Pokédex», «Pokéball», «Kanto», «Profesor Oak» y la tabla de tipos calcada pueden provocar una retirada en cuanto el juego sea público. Si vas a publicarlo, necesita una identidad propia.
2. **El mapa sigue sin objetos.** No hay decoración, ni fauna, ni peligros interactivos (barriles, géiseres, carámbanos). Es lo que más afecta a *Environmental Detail*, *Environmental Interactivity*, *Emergent Gameplay* y *Map Density*.
3. **Biomas a medio terminar.** Viridian y Cueva Celeste no tienen texturas propias (reutilizan las de Kanto e Islas Espuma). Fondos parallax: Kanto tiene las 3 capas, Lavanda 2, Volcán y Cueva 1, y **Islas Espuma y Viridian ninguna**.
4. **No hay bucle secundario offline fuerte.** No existe campaña ni desafíos tipo puzzle; cuando se acaban los logros, el modo offline no ofrece metas.
5. **Traducción a medias.** Hay unas 107 llamadas a la traducción, pero quedan unos 73 textos fijos en español en la interfaz. En inglés el juego sale mezclado.
6. ~~Los gusanos tienen un solo dibujo.~~ **Resuelto por código:** ahora tienen animación procedural completa. Opcional: 2 expresiones por criatura.
7. ~~Trabajo sin guardar en git.~~ La repetición de disparos ya tiene commit (c7377e7).
8. **Sin eco ni reverberación** en Cueva Celeste y Torre Lavanda, a pesar de que el resto del audio está muy completo.

### Lo que ha mejorado desde la auditoría anterior
Audio posicional, rótulos de «¡Súper eficaz!» y «Poco eficaz», narrador con 45 frases, música de combate por bioma, ambientes por bioma y clima, 42 gritos de criatura, sonidos de interfaz, personalidades de IA, IA que «piensa» antes de disparar, cola de turnos, indicadores de gusanos fuera de pantalla, menús con mando, avisos (toasts), barra de carga, presentación de partida, panel de estadísticas, 8 tipos de caja, armas Protección y Pulso Cura, cámara lenta, `src/data/` en git y el motor dividido en módulos (GameEngine ha pasado de 5.518 a 1.188 líneas).

---

## 1. Gameplay y jugabilidad

| Término | Estado | Qué hay | Qué mejorar |
|---|---|---|---|
| Gameplay | ✅ | Artillería por turnos con terreno destructible píxel a píxel, tipos, clima y objetos. | — |
| Core Gameplay Loop | ✅ | Moverse → elegir arma → apuntar → disparar → retirarse. Claro y rápido. | — |
| Secondary Gameplay Loop | 🟡 | Reto diario y semanal, logros, XP, desbloqueo de criaturas, ranked y torneos online. | Falta una campaña o desafíos offline con objetivo. |
| Game Feel | ✅ | Vibración de cámara, cámara lenta en el golpe final, partículas, voz del narrador. | — |
| Juice | ✅ | Rótulos flotantes, cámara de muerte, gritos, fanfarrias. | Añadir marcas de quemado en el terreno tras las explosiones. |
| Gunplay | 🟡 | 19 armas con tipos, viento, rebotes y retroceso. | Pocas armas para el género. Faltan arquetipos: racimo, bombardeo aéreo, teledirigido y disparo doble. |
| Movement System | 🟡 | Andar, saltar, cuerda (Látigo Cepa), teletransporte, excavar y vigas. | No hay movilidad aérea (vuelo o planeo). |
| Responsiveness | ✅ | Paso de física fijo, entrada por teclado, mando con zona muerta y táctil. | — |
| Player Agency | ✅ | Elección de arma, posición, objeto equipable, clima provocado y combos de zonas. | — |
| Skill Ceiling | ✅ | Viento, tabla de tipos, combos elementales, rebotes y empujar al agua. | Una ventana de «disparo perfecto» al cargar lo subiría más. |
| Skill Floor | ✅ | Partida rápida 3v3 y tutorial opcional. | — |
| Risk vs Reward | ✅ | Cajas «arriesgadas» (junto al agua o al borde) con botín extra y +25 XP; premio «Sangre fría» por acertar con poca vida o al borde del agua; tiros espectaculares. | — |
| Emergent Gameplay | 🟡 | Zonas de fuego, vapor, veneno y agua que se combinan; ahogamientos. | Sin peligros del mapa (barriles, géiseres) se pierde mucho caos emergente. |
| Gameplay Depth | ✅ | Tipos × clima × objetos × personalidad de la IA. | — |
| Replayability | ✅ | 6 biomas × 5 formas de mapa procedurales, 4 reglas de partida, 7 climas. | Más reglas de partida (baja gravedad, solo cuerpo a cuerpo, lluvia de cajas). |
| Difficulty Curve | ✅ | 5 niveles de IA y dificultad adaptativa según tus rachas. | — |
| Game Balance | ✅ | Pestaña «Equilibrio» en el Pokédex: % de victorias por arma, objeto y criatura, con veredicto «Muy fuerte» o «Flojo». | Ver también los datos agregados de todos los jugadores en el panel de administración. |
| Time to Fun | ✅ | Desde el menú se juega en un clic. | — |

## 2. Experiencia de usuario e interfaz

| Término | Estado | Qué hay | Qué mejorar |
|---|---|---|---|
| UX Design | ✅ | Flujo corto, partida rápida, reanudar partida. | — |
| UI Design | 🟡 | Estilo coherente con Tailwind; configuración personalizada ya simplificada. | El centro online sigue muy cargado. |
| HUD Design | ✅ | Cola de turnos, viento, temporizador, minimapa, indicadores fuera de pantalla. | Barra de vida total por equipo. |
| Onboarding | ✅ | Tutorial jugable, opcional y que se puede abandonar. | Consejos en las pantallas de carga. |
| User Flow | ✅ | Menú compactado, partida rápida, revancha. | — |
| Visual Hierarchy | ✅ | Botón «JUGAR» grande y dominante en el menú principal. | — |
| Accessibility | ✅ | Daltónicos, vibración regulable, tamaño de texto, reasignar teclas, volúmenes y mando. | Fuente para dislexia y opción de carga alternada (pulsar y volver a pulsar). |
| Cognitive Load | ✅ | Configuración personalizada con «Opciones avanzadas» plegables y resumen de una línea. | — |
| Discoverability | ✅ | Ficha del arma al pasar el ratón en el arsenal, ficha de criatura y comparador en la configuración, tabla de tipos. | — |
| Affordance | ✅ | Botones claros y estados deshabilitados. | — |
| Microinteractions | ✅ | Sonidos de interfaz, toasts, animaciones de botones. | — |
| Feedback Loops | ✅ | Rótulos de eficacia, narrador, gritos, número de daño. | — |
| UX Friction | ✅ | Recuerda la última configuración personalizada, botón para saltar animaciones de victoria, revancha y reanudar. | — |
| Quality of Life | 🟡 | Muchos ajustes. | Avance rápido x2 en turnos de la IA; teclas 1-9 para armas. |
| UI Consistency | ❌ | — | Unos 73 textos fijos en español frente a 107 traducidos. Completar la traducción o quitar el inglés hasta que esté completo. |

## 3. Historia, ambientación e inmersión

| Término | Estado | Qué hay | Qué mejorar |
|---|---|---|---|
| Lore | ❌ | Solo nombres de criaturas y biomas. | Entradas de lore por criatura en la Pokédex. |
| Worldbuilding | 🟡 | 6 biomas con nombre, clima y música propios. | Explicar qué es este mundo y por qué luchan. |
| Narrative Design | 🟡 | Diálogos reactivos y narrador. | No hay estructura narrativa. |
| Environmental Storytelling | ❌ | — | Decoración por bioma (lápidas en Lavanda, columnas en Viridian…). |
| Story Arc | ❌ | — | Campaña de líderes por bioma. |
| Character Development | ❌ | — | Rival recurrente con nombre y personalidad. |
| Immersion | 🟡 | Ambientes sonoros y música por bioma. | Fondos y decoración completos. |
| Atmosphere | 🟡 | Audio muy bueno. | Lo visual va por detrás del audio en 4 de 6 biomas. |
| World Consistency | 🟡 | Biomas coherentes con su tipo. | Viridian y Cueva Celeste usan texturas de otros biomas. |
| Narrative Pacing | ➖ | — | Solo aplicaría con campaña. |
| Dynamic Dialogue | ✅ | Más de 1.200 líneas de frases de gusanos y 45 del narrador según lo que pasa. | — |
| World Reactivity | ✅ | Terreno destructible, zonas elementales, clima que cambia el combate. | — |
| World Persistence | 🟡 | Perfil, logros y desbloqueos. | ➖ dentro de la partida. |
| Emergent Narrative | ✅ | Repeticiones, tiro de la partida, cámara de muerte. | — |
| Ludonarrative Consistency | ✅ | Los tipos y el clima funcionan como su tema. | — |
| Emotional Engagement | 🟡 | Criaturas con voz y frases. | Celebración y animación de derrota por criatura. |

## 4. Diseño visual y sonoro

| Término | Estado | Qué hay | Qué mejorar |
|---|---|---|---|
| Art Direction | 🟡 | Estilo cartoon coherente. | La identidad depende de una marca ajena (ver el riesgo legal). |
| Visual Fidelity | 🟡 | Sprites WebP y texturas. | Viridian reutiliza las texturas de Kanto y Cueva Celeste las de Islas Espuma; fondos incompletos. |
| Visual Cohesion | 🟡 | — | Los biomas con texturas prestadas no tienen aspecto propio. |
| Animation Quality | 🟡 | Animación por código sobre un solo dibujo: estirarse al saltar, aplastarse al aterrizar, girar, retroceso al disparar y al recibir daño, inclinarse al apuntar, temblor al cargar, saltitos y «Zzz» en reposo. | Opcional: 2 expresiones por criatura (dolor y alegría) para más personalidad. |
| Animation Blending | 🟡 | Las reacciones se mezclan con muelles amortiguados en lugar de cortes. | Depende de tener fotogramas distintos. |
| VFX | ✅ | Explosiones, humo, salpicaduras, estado de quemadura, lápida. | Marcas en el terreno y destellos de luz. |
| SFX | ✅ | 297 efectos: armas, impactos, explosiones, objetos, cajas, interfaz… | — |
| Sound Design | ✅ | Narrador, gritos, ambiente y clima por capas. | — |
| Spatial Audio | ✅ | Panorama estéreo según la posición en cámara. | Atenuar el volumen con la distancia. |
| Dynamic Lighting | ✅ | Penumbra en Cueva Celeste, Torre Lavanda, cavernas y de noche; destellos en explosiones y habilidades; brillo de proyectiles y zonas de fuego. | — |
| Camera Feel | ✅ | Zoom según dispositivo, suavizado, vibración y seguimiento de proyectiles. | — |
| Visual Readability | ✅ | Indicadores, modo daltónicos, rótulos de eficacia. | — |
| Environmental Detail | ❌ | — | Decoración, fauna y agua o lava animadas. |
| Impact Feedback | ✅ | Rótulo, sonido, vibración, número de daño, cámara lenta. | — |
| Adaptive Audio | 🟡 | Música de muerte súbita y aviso de vida baja. | Música de «último en pie» y eco en Cueva y Torre (no hay reverberación). |

## 5. Progresión y economía

| Término | Estado | Qué hay | Qué mejorar |
|---|---|---|---|
| Progression System | ✅ | Niveles 1-50 de entrenador y XP por partida. | — |
| Meta Progression | ✅ | Desbloqueo de criaturas y logros. | — |
| Reward System | ✅ | XP, criaturas nuevas, sonido y narrador al desbloquear. | — |
| Loot System | ✅ | 8 tipos de caja (incluidas arma rara, trampa, clima y objeto). | — |
| Loot Distribution | 🟡 | Cajas que caen durante la partida. | Protección contra la mala suerte (garantizar algo bueno tras varias malas). |
| Economy Design | ➖ | No hay moneda (es razonable en este género). | — |
| Economy Balance | ➖ | — | — |
| Resource Management | ✅ | Munición limitada por arma. | — |
| Inventory Management | 🟡 | Arsenal con munición. | Agrupar por categoría y recordar la última arma por gusano. |
| Itemization | ✅ | 8 objetos equipables con efectos distintos. | Más objetos para estilos concretos. |
| Crafting System | ➖ | — | No encaja con el género. |
| Build Diversity | ✅ | Criatura × objeto × arma. | Equipos guardados como presets. |
| Player Retention | 🟡 | Retos diario y semanal, ranked y torneos. | Campaña o desafíos offline. |
| Endgame | 🟡 | Ranked y torneos online. | Nada para quien juega solo offline cuando lo tiene todo. |
| Grind Balance | ✅ | La curva de XP no es abusiva. | — |
| Meaningful Rewards | 🟡 | Las criaturas desbloqueadas cambian el tipo. | Cosméticos (lápidas, estelas, banners) como recompensa. |
| Power Creep | ✅ | Los desbloqueos no son más fuertes, solo distintos. | — |

## 6. Inteligencia artificial

| Término | Estado | Qué hay | Qué mejorar |
|---|---|---|---|
| Enemy AI | ✅ | Elige el disparo por puntuación, con balística resuelta. | — |
| NPC Behaviour | ✅ | 4 personalidades: agresiva, cauta, empujadora al agua y táctica. | — |
| Pathfinding | 🟡 | Comprobación de bordes, saltos seguros y retirada sin suicidarse. | No planifica rutas con cuerda, excavar o vigas para reposicionarse. |
| Decision Making | ✅ | Tiene en cuenta eficacia, clima, zonas, borde del mapa y riesgo propio. | — |
| AI Perception | ➖ | Juego de información completa. | La niebla podría limitar lo que ve la IA, para ser justa. |
| Behaviour Trees | ➖ | Usa puntuación por utilidad, que en este género funciona igual de bien. | — |
| Combat AI | ✅ | Combos de zonas, empujes al agua, cambio de arma. | — |
| Adaptive AI | ✅ | Ajuste según rachas de victorias y derrotas. | — |
| NPC Routines | ➖ | — | — |
| Enemy Variety | ✅ | 42 criaturas × personalidades × 5 niveles. | — |
| Enemy Telegraphing | ✅ | La IA muestra una fase de «pensar» antes de disparar. | — |
| Dynamic Encounters | ✅ | Mapas, clima y personalidad varían cada partida. | — |
| AI Believability | ✅ | Duda, cambia de arma y comete fallos según el nivel. | — |

## 7. Mapas y diseño de niveles

| Término | Estado | Qué hay | Qué mejorar |
|---|---|---|---|
| Level Design | ✅ | 5 formas: islas, caverna con techo, islas flotantes, fortaleza y torres gemelas. | Mapas hechos a mano para ranked y desafíos. |
| Map Flow | ✅ | Cuevas conectadas con entradas transitables y puentes. | — |
| Level Pacing | ✅ | La muerte súbita acelera el final. | Variantes de muerte súbita (el agua sube, el terreno se desmorona). |
| Points of Interest | ❌ | — | Cajas en salientes, cuevas con botín, estructuras destacadas. |
| Exploration Incentives | 🟡 | Cajas aleatorias. | Botín en zonas difíciles. |
| Encounter Design | ✅ | Puntos de aparición separados y repartidos por equipo. | — |
| Spawn Logic | ✅ | Puntos sobre suelo firme, por encima del agua y bien espaciados. | — |
| Spatial Awareness | ✅ | Minimapa e indicadores fuera de pantalla. | — |
| Environmental Interactivity | 🟡 | Terreno destructible y zonas elementales. | Barriles, géiseres, carámbanos, estatuas malditas. |
| Verticality | ✅ | Torres gemelas, islas flotantes, caverna con techo. | — |
| Map Density | ❌ | — | Decoración y peligros. |
| Environmental Variety | 🟡 | 6 biomas y 7 climas. | Dos biomas sin aspecto propio. |
| Navigation Design | ✅ | — | — |
| Level Connectivity | ✅ | Túneles entre cuevas y puentes. | — |

## 8. Rendimiento y calidad técnica

| Término | Estado | Qué hay | Qué mejorar |
|---|---|---|---|
| Performance Optimization | ✅ | Calidad gráfica ajustable, redibujado parcial del terreno. | Indicador de FPS y bajada de calidad automática. |
| Frame Pacing | ✅ | Paso de física fijo con acumulador. | — |
| Input Latency | ✅ | Entrada directa por canvas. | — |
| Memory Management | ✅ | Reserva fija de partículas sin crear objetos nuevos. | — |
| Asset Optimization | ✅ | WebP y audio comprimido. | El audio ocupa 18 MB: cargar efectos poco usados bajo demanda. |
| Collision Detection | ✅ | Máscara de terreno por píxel con tests. | — |
| Physics System | ✅ | Determinista, con tests. | — |
| Object Pooling | ✅ | Partículas reutilizadas. | — |
| LOD | ➖ | 2D. | — |
| Occlusion Culling | ✅ | No se dibuja lo que está fuera de cámara. | — |
| Draw Call Optimization | ✅ | Rectángulos sucios en el terreno. | — |
| Save System | ✅ | Guardar y reanudar partida, perfiles con migración de versiones. | — |
| State Management | ✅ | Zustand separado por dominio. | — |
| Error Handling | ✅ | ErrorBoundary, informe de errores y servidor resistente a excepciones. | — |
| Code Architecture | ✅ | Motor dividido en módulos. | — |
| Technical Debt | 🟡 | WormRenderer dividido (de 1.018 a 608 líneas) en animación y textos horneados. | Quedan WeaponRenderer, Physics y GameHUD en torno a 1.000 líneas. |
| Scalability | ✅ | Datos separados del código (armas, biomas, criaturas). | — |
| Cross-platform Compatibility | ✅ | PC, móvil en horizontal, mando, pantalla completa, PWA. | — |
| Regression Testing | ✅ | 132 tests y CI. | — |
| Edge Case Testing | ✅ | Suites de casos límite y determinismo. | — |
| Security | ✅ | Servidor autoritativo, límites de peticiones, filtro de texto, auditoría hecha. | — |

## 9. Acabado profesional

| Término | Estado | Qué hay | Qué mejorar |
|---|---|---|---|
| Game Polish | 🟡 | Audio e interfaz muy pulidos. | Lo visual (fondos, texturas, animación) va por detrás. |
| Feature Completeness | 🟡 | — | Biomas incompletos y repetición de disparos sin commit. |
| Production Readiness | ❌ | La parte técnica y el despliegue están listos. | Bloqueado por el riesgo legal de la marca. |
| Placeholder Audit | 🟡 | — | Texturas prestadas en 2 biomas; degradado en lugar de fondo en 2 biomas. |
| Feature Integration | ✅ | Narrador, logros, misiones y estadísticas conectados entre sí. | — |
| Consistency Audit | 🟡 | — | Idioma mezclado y biomas desiguales. |
| Gameplay Testing | 🟡 | Tests automáticos. | Pruebas con personas reales grabando dónde se atascan. |
| Functional Testing | ✅ | 20 suites. | — |
| Dead Content Audit | ✅ | Todos los efectos y las frases del narrador están en uso. | — |
| Softlock Prevention | ✅ | Cambio de gusano con 0 HP, IA que no se suicida, reanudar. | — |
| First Time User Experience | ✅ | Partida rápida, tutorial opcional, presentación de partida. | — |
| Perceived Quality | 🟡 | — | Los gusanos sin animación y los biomas planos bajan la calidad que se percibe. |
| Attention to Detail | ✅ | Gritos, frases, rótulos, cámara lenta. | — |
| Game Identity | ❌ | — | Depende por completo de una marca ajena. |
| Fun Factor | ✅ | Bucle rápido, caótico y gracioso. | — |

## 10. Extraction shooter (adaptado a artillería)

| Término | Estado | Equivalente en PokéWorms | Qué mejorar |
|---|---|---|---|
| Extraction Loop | ➖ | — | Un modo «Liga» roguelite lo traería: preparar equipo → combates seguidos → recompensas. |
| Extraction Tension | ✅ | Temporizador urgente, aviso «Muerte súbita en N rondas», borde rojo que late con poca vida, último gusano o tiempo agotándose, etiqueta «Último en pie». | — |
| Gear Fear | ❌ | — | En el modo «Liga», perder objetos equipables al caer. |
| Death Penalty | 🟡 | Lápida que explota. | — |
| Loadout System | ✅ | Criatura + objeto + reglas de armas. | Presets guardados. |
| Stash Management | ➖ | — | — |
| Loot Rarity | 🟡 | Caja de arma rara. | Rarezas visibles en las cajas. |
| Raid Pacing | ✅ | Muerte súbita. | — |
| Combat Readability | ✅ | Indicadores, rótulos, daltónicos. | — |
| Extraction Point Design | ➖ | — | — |
| Survival Mechanics | 🟡 | Bayas, botiquines, Restos y Banda Focus. | — |
| Hideout Progression | ➖ | — | — |
| Dynamic Raid Events | ✅ | Eventos de bioma y cambios de clima. | — |
| Meaningful Loss | ❌ | — | En el modo «Liga», los gusanos K.O. no vuelven en esa liga. |
| Combat Tension | ✅ | Vida baja con aviso, narrador, cámara lenta. | — |

---

## Recuento

| Estado | Términos |
|---|---|
| ✅ Bien | 97 |
| 🟡 Mejorable | 38 |
| ❌ Falta | 12 |
| ➖ No aplica | 12 |
| **Total** | **159** |
