# Qué falta de verdad — PokéWorms (revisado contra `public/` el 2026-12-08)

Este archivo sustituye a leer `ASSETS_CHECKLIST.md` y `MEJORAS_CHECKLIST.md` a ojo: las casillas de esos archivos están desactualizadas (por ejemplo, los 40 gusanos, tipos, roles, fx y logo aparecen sin marcar pero **ya existen** como `.webp`).

> Gemini suele devolver **PNG**. Los fondos y los efectos de gusanos que usa el juego están registrados como `.webp`. Para dar de alta un recurso nuevo, conviértelo y regístralo en el cargador. Las texturas de terreno admiten los respaldos JPEG o PNG indicados en el código.

---

## ✅ Lo que ya tienes (no pidas nada de esto)

| Bloque | Estado |
| :-- | :-- |
| 40 Poké-Worms + 2 extra (`gloomworm`, `ludicoworm`) | Completo |
| Armas en mano (16) e iconos del arsenal (16) | Completo |
| Cajas, minas, paracaídas (6) y objetos equipables (4 + 4 SVG) | Completo |
| Iconos de tipos (10) y roles (6) | Completo |
| FX: estrella, explosión, humo, chispa, salpicadura agua/lava | Completo |
| Logo | Completo |
| Terreno de **4 biomas** (kanto, volcano, seafoam, lavender): 5 texturas cada uno | Completo |
| Agua y ácido animados (`fluid_water_1/2`, `fluid_acid_1/2`) | Completo |
| **Sonido** | **Prácticamente completo** (ver el final) |

---

## 🎨 Lo que falta, en el orden que yo pediría

Cada tanda es una conversación nueva en Gemini. Pega primero el **Prompt Maestro de Estilo** (sección 0 de `ASSETS_CHECKLIST.md`) y luego el texto de la tanda.

### Tanda 1 — Fondos parallax (el mayor salto visual) · 11 imágenes pendientes + 6 opcionales
Carpeta: `public/sprites/backgrounds/<bioma>/` · **6 biomas** (el checklist original solo contaba 4).

Los archivos WebP que ya usa el juego son las tres capas de Kanto, el cielo de Cinnabar, el cielo y la capa media de Lavender y la capa lejana de Cerulean.

Por bioma: `sky.png` (1920×1080), `hills_far.png` (2048×512, seamless en X), `hills_mid.png` (2048×512, seamless en X). Opcional: `ambient.png` (64×64, partícula flotante).

| Bioma | Cielo | Capa lejana | Capa media |
| :-- | :-- | :-- | :-- |
| `kanto_meadow` | Azul luminoso, nubes esponjosas, sol arriba a la derecha | Montañas suaves azul-verdosas | Colinas verdes con arbolitos |
| `cinnabar_volcano` | Rojo oscuro a naranja fuego, humo lejano | Picos volcánicos humeantes | Riscos de basalto con ríos de lava |
| `seafoam_islands` | Noche ártica azul profundo con aurora turquesa/violeta | Icebergs y montañas nevadas | Glaciares y colinas nevadas |
| `lavender_tower` | Noche violeta con luna llena enorme | Montañas sombrías y torres lejanas | Colinas tétricas con árboles retorcidos y lápidas |
| `viridian_ruins` | Selva verde húmeda, rayos de sol entre nubes | Pirámides y templos lejanos entre selva | Selva densa con lianas y muros rotos |
| `cerulean_caverns` | Interior de cueva azul oscuro con vetas de cristal | Estalagmitas gigantes en índigo | Paredes de roca con cristales cian |

Prompt tipo (cámbialo por bioma):
> Capa de fondo parallax 2D para un juego side-scroller, bioma "<nombre>": <descripción de la tabla>. Panorámica de **2048×512**, **fondo transparente por arriba**, **tiene que repetirse sin costura en horizontal** (el borde izquierdo y el derecho encajan). Sin primer plano, sin suelo, sin texto. Mismo estilo cartoon con contorno suave que los demás assets.

Para los `sky.png`: igual pero 1920×1080, opaco, **sin terreno**.

### Tanda 2 — Terreno de los 2 biomas que faltan · 10 imágenes
Carpeta: `public/sprites/terrain/` · Ahora Viridian reutiliza las texturas de Kanto y Cerulean las de Seafoam.

- `viridian_soil.jpg`, `viridian_soft.jpg`, `viridian_hard.jpg`, `viridian_rock.jpg` (512×512, **seamless**) y `viridian_crust.png` (1024×105, seamless en X, transparente): tierra de selva con musgo, piedra de templo tallada.
- `cerulean_soil.jpg`, `cerulean_soft.jpg`, `cerulean_hard.jpg`, `cerulean_rock.jpg` y `cerulean_crust.png`: roca azul pizarra con vetas de cristal cian.

Truco: pídele "el mismo set que el de kanto pero con esta temática" y adjúntale `kanto_soil.jpg` como referencia de estilo y tamaño.

### Tanda 3 — Superficies de fluido · 6 imágenes
Carpeta: `public/sprites/backgrounds/` · 512×128, transparente arriba, seamless en X.
`fluid_lava.png` (la lava hoy es color plano), `fluid_ice_water.png`, `fluid_mist.png`, `fluid_acid_swamp.png`, `fluid_abyss.png`, y `fluid_water.png` solo si quieres rehacer el agua actual.

### Tanda 4 — Zonas elementales sobre el suelo · 11 imágenes
Carpeta: `public/sprites/zones/`. Hoy se dibujan con formas de Canvas.
`zone_fire`, `zone_toxic`, `zone_water`, `zone_ice`, `zone_mud` (256×128) · `zone_smoke`, `zone_steam`, `zone_psychic` (256×256) · `zone_bush_small` (256×160) · `zone_bush_grown` (256×192) · `zone_cursed` (256×160). Detalle de cada una en la sección 4C de `ASSETS_CHECKLIST.md`.

### Tanda 5 — Proyectiles que faltan · 7 imágenes
Carpeta: `public/sprites/projectiles/` · 256×256 (las dos del látigo 128×128).
**Ojo con los nombres:** el código carga `projectiles/<id-del-arma>.webp`, no `..._proj.png`. Los nombres correctos son:
`flamethrower`, `hydro_pump`, `thunder`, `hyper_beam` (orbe de carga), `vine_anchor`, `vine_leaf`, y `draco_meteor_cluster` (fragmento pequeño).
Los 6 que ya tienes: `seed_bomb`, `sludge_bomb`, `shadow_ball`, `draco_meteor`, `rolling_voltorb`, `super_pokeball`.

### Tanda 6 — UI y estados · 17 imágenes
- `public/sprites/weather/` (128×128): `clear`, `rain`, `sun`, `fog`, `sandstorm`, `hail`, `gale` (7).
- `public/sprites/worms_fx/`: `status_poison`, `status_paralyze`, `grudge_badge`, `sweat_drop`, `badge_bot`, `badge_disconnected` (128) (6). `tombstone.webp` y `status_burn.webp` ya están en uso.
- `public/sprites/ui/`: `crosshair` (128), `airstrike_target`, `teleport_target` (256), `app_icon` (512) (4).

### Tanda 7 — Extras de ambientación · 6 imágenes
`fossils/` (`fossil_helix`, `fossil_bone`, `fossil_pokeball`, `fossil_amber`, 256×256) y terreno compartido `wood_bridge.png`, `glacier_ice.png` (512×512 seamless).

### Tanda 8 — Decoración, fauna y peligros · 44 imágenes (**opcional, decide tú**)
`props/<bioma>/` (30, 5 por bioma), `fauna/` (7 tiras de 4 fotogramas) y `hazards/` (7). Son lo que más "llena" el mapa, pero **hoy no hay nada en el código que los use**: antes de generarlos tienes que decidir las preguntas de la sección 6 de `MEJORAS_CHECKLIST.md` (peligros en online, si la decoración vuela con las explosiones, densidad). Si quieres, empiezo por los props y dejo fauna y peligros para más adelante.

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
- `geyser.mp3`, `ice_crack.mp3`, `barrel_explode.mp3`, `bird_flock.mp3` — solo si haces peligros/fauna (Tanda 8).

---

## 💻 Lo que va por mi cuenta

`AssetLoader.ts` ya registra las siete capas parallax entregadas y los efectos `tombstone` y `status_burn` de `worms_fx/`. Para conectar más capas o efectos hay que ampliar sus listas de recursos. Las demás familias pendientes requieren integrar sus imágenes en el cargador y el renderizado. Las texturas propias de Viridian y Cerulean requieren actualizar el mapa de prefijos de terreno.

## Resumen en números

| | Imágenes |
| :-- | :-: |
| Tandas 1–7 (lo que pediría ya) | **68** (+6 partículas `ambient.png` opcionales) |
| Tanda 8 (decoración, fauna, peligros; opcional) | 44 |
| Sonidos obligatorios | **0** |
