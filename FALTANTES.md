# Qué falta de verdad — PokéWorms (revisado contra `public/` y `src/` el 2026-12-12, rama `graficos-fase-1`)

Este archivo sustituye a leer `ASSETS_CHECKLIST.md` y `MEJORAS_CHECKLIST.md` a ojo: las casillas de esos archivos están desactualizadas (por ejemplo, los 40 gusanos, tipos, roles, fx y logo aparecen sin marcar pero **ya existen** como `.webp`).

> Gemini suele devolver **PNG**. El juego carga **`.webp`**, también para el terreno (los antiguos `.jpg` de terreno ya no se publican: están en `docs/art-reference/terrain/` como referencia de estilo). Para dar de alta un recurso nuevo, conviértelo a WebP y regístralo en `AssetLoader.ts`.

---

## ✅ Lo que ya tienes (no pidas nada de esto)

| Bloque | Estado |
| :-- | :-- |
| 40 Poké-Worms + 2 extra (`gloomworm`, `ludicoworm`) | Completo |
| Armas en mano e iconos del arsenal (incluidos Protección y Pulso Cura) | Completo |
| Cajas (medkit, munición, baya, arma rara, clima, objeto), minas, paracaídas | Completo |
| Objetos equipables (4 + 4 SVG) | Completo |
| Iconos de tipos (10) y roles (6) | Completo |
| FX: estrella, explosión, humo, chispa, salpicadura agua/lava | Completo |
| **Explosiones animadas por elemento** (8 hojas de 8 fotogramas: fuego, agua, eléctrico, planta, fantasma, veneno, roca, psíquico) | Completo |
| **Los 13 proyectiles**, incluidos lanzallamas, hidrobomba, rayo, orbe de Hiperrayo, hoja y ancla del látigo y fragmento de Draco Meteoro | Completo |
| Terreno de **4 biomas** (kanto, volcano, seafoam, lavender): 5 texturas cada uno | Completo |
| Costra propia de Cueva Celeste (`cerulean_crust`) | Completo |
| **Superficies de fluido de los 6 biomas**: agua animada (Kanto), lava, agua helada, niebla, pantano ácido y abismo | Completo |
| **Efectos sobre los gusanos**: lápida, quemadura, veneno, parálisis, gota de sudor, rivalidad, bot y desconectado | Completo |
| **UI de puntería**: mira, objetivo de rayo y portal de Teletransporte | Completo |
| Logo e icono de la app (180, 192 y 512 px) | Completo |
| **Sonido** | **Prácticamente completo** (ver el final) |

---

## 🎨 Lo que falta, en el orden que yo pediría

Cada tanda es una conversación nueva en Gemini. Pega primero el **Prompt Maestro de Estilo** (sección 0 de `ASSETS_CHECKLIST.md`) y luego el texto de la tanda.

### Tanda 1 — Fondos parallax (el mayor salto visual) · 11 imágenes pendientes + 6 opcionales
Carpeta: `public/sprites/backgrounds/<bioma>/` · **6 biomas**.

Por bioma: `sky` (1920×1080), `hills_far` (2048×512, seamless en X), `hills_mid` (2048×512, seamless en X). Opcional: `ambient` (64×64, partícula flotante).

| Bioma | Cielo | Capa lejana | Capa media | Falta |
| :-- | :-- | :-- | :-- | :-- |
| `kanto_meadow` | ✅ | ✅ | ✅ | — |
| `cinnabar_volcano` | ✅ | Picos volcánicos humeantes | Riscos de basalto con ríos de lava | 2 |
| `seafoam_islands` | Noche ártica azul profundo con aurora turquesa/violeta | Icebergs y montañas nevadas | Glaciares y colinas nevadas | 3 |
| `lavender_tower` | ✅ | Montañas sombrías y torres lejanas | ✅ | 1 |
| `viridian_ruins` | Selva verde húmeda, rayos de sol entre nubes | Pirámides y templos lejanos entre selva | Selva densa con lianas y muros rotos | 3 |
| `cerulean_caverns` | Interior de cueva azul oscuro con vetas de cristal | ✅ | Paredes de roca con cristales cian | 2 |

Prompt tipo (cámbialo por bioma):
> Capa de fondo parallax 2D para un juego side-scroller, bioma "<nombre>": <descripción de la tabla>. Panorámica de **2048×512**, **fondo transparente por arriba**, **tiene que repetirse sin costura en horizontal** (el borde izquierdo y el derecho encajan). Sin primer plano, sin suelo, sin texto. Mismo estilo cartoon con contorno suave que los demás assets.

Para los `sky`: igual pero 1920×1080, opaco, **sin terreno**.

### Tanda 2 — Terreno de los 2 biomas que faltan · 9 imágenes
Carpeta: `public/sprites/terrain/` · Ahora Viridian reutiliza las texturas de Kanto, y Cueva Celeste las de Islas Espuma salvo la costra, que ya es propia.

- `viridian_soil`, `viridian_soft`, `viridian_hard`, `viridian_rock` (512×512, **seamless**) y `viridian_crust` (1024×105, seamless en X, transparente): tierra de selva con musgo, piedra de templo tallada.
- `cerulean_soil`, `cerulean_soft`, `cerulean_hard`, `cerulean_rock` (512×512, seamless): roca azul pizarra con vetas de cristal cian.

Truco: pídele "el mismo set que el de kanto pero con esta temática" y adjúntale `docs/art-reference/terrain/kanto_soil.jpg` como referencia de estilo y tamaño.

### Tanda 3 — Zonas elementales sobre el suelo · 11 imágenes
Carpeta: `public/sprites/zones/` (todavía no existe). Hoy se dibujan con formas de Canvas.
`zone_fire`, `zone_toxic`, `zone_water`, `zone_ice`, `zone_mud` (256×128) · `zone_smoke`, `zone_steam`, `zone_psychic` (256×256) · `zone_bush_small` (256×160) · `zone_bush_grown` (256×192) · `zone_cursed` (256×160). Detalle de cada una en la sección 4C de `ASSETS_CHECKLIST.md`.

### Tanda 4 — Iconos de clima · 7 imágenes
Carpeta: `public/sprites/weather/` (todavía no existe) · 128×128.
`clear`, `rain`, `sun`, `fog`, `sandstorm`, `hail`, `gale`.

### Tanda 5 — Extras de ambientación · 6 imágenes (opcional)
`fossils/` (`fossil_helix`, `fossil_bone`, `fossil_pokeball`, `fossil_amber`, 256×256). Hoy los fósiles se dibujan por código en `TerrainVisuals.ts`, así que solo mejorarían el acabado.
Terreno compartido `wood_bridge`, `glacier_ice` (512×512 seamless).

### Tanda 6 — Decoración, fauna y peligros · 44 imágenes (**opcional, decide tú**)
`props/<bioma>/` (30, 5 por bioma), `fauna/` (7 tiras de 4 fotogramas) y `hazards/` (7). Son lo que más "llena" el mapa, pero **hoy no hay nada en el código que los use**: antes de generarlos tienes que decidir las preguntas de la sección 6 de `MEJORAS_CHECKLIST.md` (peligros en online, si la decoración vuela con las explosiones, densidad). Si quieres, empiezo por los props y dejo fauna y peligros para más adelante.

### Opcional — Rehacer el agua de Kanto
`fluid_water` solo si quieres sustituir el par animado actual (`fluid_water_1/2`) por una franja como la de los demás biomas.

---

## 🔊 Sonido: casi no te falta nada

`MEJORAS_CHECKLIST.md` dice que hay "8 efectos y 4 músicas". Está obsoleto: ahora hay **297 efectos, 12 músicas y 45 locuciones**. Y todo lo que lista `sfxManifest.ts` existe en disco.

De la lista antigua, esto **ya está cubierto con otro nombre**:
- Ambientes por bioma → `ambient_*.mp3` (volcano, lavender_tower, cerulean_cave, ruins, snow, forest, beach…).
- Música de combate por bioma → `battle_<id-del-bioma>.mp3`, los 6 + `battle_default`.
- "Súper eficaz / no eficaz" → `narr_super_effective.mp3`, `narr_not_effective.mp3`.
- `crate_land`, `ui_click`, `parachute` (`crate_parachute`) y inicio de turno (`turn_player` / `turn_enemy`) → existen.

Lo único que de verdad no tienes, **y solo si implementas esas funciones**:
- `crowd_cheer.mp3`, `crowd_ooh.mp3` — público tras un K.O. espectacular o un fallo (puedo conectarlos cuando los tengas).
- `geyser.mp3`, `ice_crack.mp3`, `barrel_explode.mp3`, `bird_flock.mp3` — solo si haces peligros/fauna (Tanda 6).

Falta también eco o reverberación en Cueva Celeste y Torre Lavanda. Es un efecto de código, no hace falta ningún archivo nuevo.

---

## 💻 Lo que va por mi cuenta

- **Texturas propias de Viridian y Cueva Celeste:** basta con añadir sus entradas en `BIOME_SLOT_OVERRIDES` de `AssetLoader.ts` (o cambiar su prefijo en `BIOME_PREFIX`) cuando lleguen los archivos.
- **Fondos parallax nuevos:** ampliar `AVAILABLE_BG_LAYERS` en `AssetLoader.ts` con cada capa entregada.
- **Zonas elementales e iconos de clima:** hay que conectarlos en el cargador y en el dibujo, porque hoy no existe código que los cargue.
- **Rendimiento de las explosiones animadas** (ver `docs/ANALISIS_RENDIMIENTO_GRAFICOS_FASE_1.md`):
  - Calentar cada hoja en el lienzo de la partida para evitar un tirón de 5–11 ms la primera vez que sale cada elemento.
  - Precargar solo los elementos de las armas de la partida (unos 0,9 MB y 10 MiB menos).

## 🧩 Lo que falta en el juego (no son imágenes)

- **Bucle offline con objetivo:** no hay campaña ni desafíos tipo puzle. Hay que decidir la sección 6 de `MEJORAS_CHECKLIST.md`.
- **Peligros interactivos y decoración por bioma:** dependen de la Tanda 6 y de esas mismas decisiones.
- **Traducción:** según `AUDITORIA_PDF.md` quedan unos 73 textos fijos en español, así que en inglés el juego sale mezclado.
- **Identidad propia:** el juego depende de la marca Pokémon. Si va a ser público, es el primer bloqueo (ver `AUDITORIA_PDF.md`).
- **Pruebas pendientes:** móvil físico, Safari en iOS, partida en red entre dos equipos reales y pruebas con jugadores.

## Resumen en números

| | Imágenes |
| :-- | :-: |
| Tandas 1–4 (lo que pediría ya) | **38** (+6 partículas `ambient` opcionales) |
| Tanda 5 (fósiles y terreno compartido; opcional) | 6 |
| Tanda 6 (decoración, fauna, peligros; opcional) | 44 |
| Sonidos obligatorios | **0** |
