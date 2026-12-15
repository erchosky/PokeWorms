# Checklist Actualizada de Assets Gráficos — PokéWorms (Guía para Gemini)

> **Estado actual del repositorio:** ¡Habéis implementado **281 imágenes** en `public/sprites/` y `public/art/` (en formato `.webp`)! Casi todo el núcleo del juego (19 armas, 19 iconos, 13 proyectiles, 9 cajas, 8 objetos equipables, 42 Poké-Worms, 15 retratos de Gloomworm, 6 biomas de terreno + 29 props + 6 panoramas, 11 zonas, 8 hojas de explosiones animadas, 10 tipos, 6 roles, 4 lápidas, logo + logo Ultra y 9 props de Historia) **ya existe y está conectado en código**.

Esta checklist separa claramente:
1. **Lo que aún FALTA crear** (sigue dibujado a código en Canvas, usa emoji o no existe todavía).
2. **Lo que YA existe pero está en baja resolución** (para subirlo a HD / Ultra HD con Gemini).
3. **Inventario marcado `[x]` de todo lo ya implementado.**

---

## 0. Prompt Maestro de Estilo (pegar al inicio en Gemini)

> **Estilo visual PokéWorms:**
> - **Estilo:** Ilustración 2D cartoon estilo *Worms Armageddon* / cómic arcade moderno, vista lateral 2D (side-scroller).
> - **Trazo:** Contorno negro grueso, limpio y cerrado (`#141416`), ligeramente variable tipo tinta de cómic.
> - **Color:** Colores vibrantes y saturados con cel-shading suave y brillos especulares nítidos (legible incluso reducido a 32–48 px).
> - **Fondo:** **Fondo 100% transparente (PNG)** — o si Gemini no da transparencia, **fondo blanco puro `#FFFFFF` liso** (o verde croma si el objeto es blanco), objeto aislado, **SIN sombra en el suelo**, sin marco y sin texto.
> - **Formato final en repo:** Convertir a `.webp` con alfa al integrar en `public/sprites/...`.

---

## Resumen de Trabajo Pendiente

| Prioridad | Bloque | Cantidad | Por qué importa |
| :---: | :--- | :---: | :--- |
| **1** | **Faltan todavía (sin imagen / código / emoji)** | 19 esenciales | Quita los últimos dibujos procedurales en Historia, Terreno, HUD y Cajas |
| **2** | **Subir resolución de los más pequeños / pixelados** | 12 prioritarios (+53 opcionales) | `gloomworm`/`ludicoworm` (256px), fósiles (96px) y panoramas (1254×624) |
| **3** | **Extras de pulido (Parallax, Medallas, Partículas, Ultra)** | Opcional | Eleva el acabado en pantallas 2K/4K, Logros y Modo Historia |

---

## A. LO QUE TODAVÍA FALTA CREAR (Prioridad 1 — Sin imagen en disco)

### A1. Props del Modo Historia que siguen siendo formas de Canvas — `public/sprites/story/`
Ya tenéis 9 ilustrados (`bell`, `cage`, `cage_damaged`, `candle`, `candle_lit`, `effigy`, `flag`, `flag_lit`, `lever`), pero estos **7 elementos** en [storyProps.ts](src/renderer/canvas/storyProps.ts) aún se pintan con líneas/círculos:

- [ ] `sprout.webp` (`256×256`) — **Brote curativo del guardián:** planta/brote mágico verde vibrante con tallo curvado, dos hojas abiertas y un capullo rosa luminoso arriba (base centrada abajo).
- [ ] `bellows.webp` (`256×256`) — **Fuelle de fragua volcánica:** fuelle clásico de herrero en cuero marrón oscuro con remaches metálicos, pliegues cálidos y boquilla de hierro apuntando a la **DERECHA (`→`)**.
- [ ] `bellows_damaged.webp` (`256×256`, opcional) — Mismo fuelle exactamente en la misma posición, pero agrietado y echando chispas/humo.
- [ ] `turret_base.webp` (`256×256`) — **Base de torreta defensiva:** pedestal metálico/rocoso trapezoidal estilo fortaleza con cúpula roja central (sin el cañón, base plana abajo).
- [ ] `turret_cannon.webp` (`256×128`) — **Cañón de la torreta:** tubo blindado oscuro apuntando **horizontalmente a la DERECHA (`→`)**, con pivote a la izquierda para rotar siguiendo al objetivo.
- [ ] `bomb.webp` (`256×256`) — **Bomba de cuenta atrás (Historia):** bomba esférica negra brillante estilo cómic con mecha curva encendida arriba a la derecha (sin número encima; el juego dibuja el contador).
- [ ] `portal.webp` (`256×256`) — **Portal dimensional:** vórtice/espiral ovalada vertical en blanco-celeste luminoso (neutra para poder tintar en cian, magenta, amarillo o verde según la pareja de portales).
- [ ] `spring.webp` (`256×160`) — **Manantial curativo:** fuente/poza baja de agua turquesa bioluminiscente con borde de piedra y burbujas mágicas subiendo.
- [ ] `falling_rock.webp` (`192×192`) — **Roca cayendo (telegrafía de derrumbe):** pedrusco irregular estilo cartoon con grietas y contorno grueso (reemplaza el pentágono gris actual).

### A2. Dos materiales de terreno que siguen siendo 100% procedurales — `public/sprites/terrain/`
Los 6 biomas ya tienen sus 5 texturas (`soil`, `rock`, `soft`, `hard`, `crust`), pero en [TerrainVisuals.ts](src/renderer/TerrainVisuals.ts#L341-L355) estos **2 materiales compartidos** siguen pintándose por fórmula matemática píxel a píxel:

- [ ] `wood_bridge.webp` (`512×512`, **seamless tileable**) — **Puente de madera:** tablones de madera cartoon con vetas cálidas, juntas oscuras entre tablas y cabezas de clavos metálicos.
- [ ] `glacier_ice.webp` (`512×512`, **seamless tileable**) — **Hielo glaciar sólido:** bloque de hielo cristalino celeste brillante con facetas diagonales y destellos blancos internos.

### A3. Iconos de Clima para el HUD — `public/sprites/weather/`
No existe carpeta `weather/` todavía; en [GameHUD.tsx](src/ui/GameHUD.tsx#L537-L544) el clima solo aparece como texto (`Lluvia (3t)`).

- **Resolución:** `128×128` (o `256×256`), PNG/WebP transparente, estilo medallón/icono cartoon igual que `types/` y `roles/`.

- [ ] `clear.webp` — **Despejado:** sol sonriente/limpio asomando tras una nubecita blanca.
- [ ] `rain.webp` — **Lluvia:** nube gris-azul cargada con gotas azules diagonales.
- [ ] `sun.webp` — **Día Soleado:** sol radiante dorado-naranja intenso con rayos marcados.
- [ ] `fog.webp` — **Niebla Densa:** capas de niebla ondulante violeta-gris misteriosa.
- [ ] `sandstorm.webp` — **Tormenta de Arena:** remolino de arena ocre/dorada con motas volando.
- [ ] `hail.webp` — **Granizo:** nube helada azul claro soltando cristales/bolas de hielo brillantes.
- [ ] `gale.webp` — **Vendaval:** tres ráfagas/espirales de viento turquesa y blanco muy dinámicas.

### A4. Insignias y elementos de combate que siguen en emoji / forma básica
- [ ] `public/sprites/crates/risky_badge.webp` (`128×128`) — **Insignia de Caja Arriesgada:** saco de oro / emblema dorado brillante cartoon con estrellita (reemplaza el **emoji `💰`** que hoy se dibuja en [worldDrawing.ts](src/renderer/canvas/worldDrawing.ts#L269)).
- [ ] `public/sprites/ui/rock_girder.webp` (`256×64`, horizontal) — **Viga Roca colocable:** viga rectangular blindada de piedra/acero con remaches para la vista previa de `rock_girder` en [overlays.ts](src/renderer/canvas/overlays.ts#L180).
- [ ] `public/sprites/fx/protect_shield.webp` (`256×256`) — **Escudo de Protección:** burbuja/barrera energética hexagonal celeste-rosa semitransparente alrededor del gusano protegido.

### A5. Pequeños huecos de biomas (Opcional)
- [ ] `public/sprites/props/cinnabar_volcano/magma_geyser.webp` (`256×256`) — **5.º prop para Volcán Canela** (es el único bioma con 4 props mientras los otros 5 biomas tienen 5).
- [ ] **8 capas Parallax faltantes (`2048×512`, seamless horizontal en X, fondo transparente arriba)** — *Solo si queréis reactivar parallax multicapa sobre/en lugar de los panoramas estáticos* (hoy solo existen 4: `kanto_meadow` far+mid, `lavender_tower` mid, `cerulean_caverns` far):
  - [ ] `backgrounds/cinnabar_volcano/hills_far.webp` y `hills_mid.webp`
  - [ ] `backgrounds/seafoam_islands/hills_far.webp` y `hills_mid.webp`
  - [ ] `backgrounds/lavender_tower/hills_far.webp`
  - [ ] `backgrounds/viridian_ruins/hills_far.webp` y `hills_mid.webp`
  - [ ] `backgrounds/cerulean_caverns/hills_mid.webp`

---

## B. IMÁGENES YA EXISTENTES QUE CONVIENE SUBIR DE RESOLUCIÓN (Prioridad 2)

Estas imágenes **ya están implementadas**, pero al medir sus píxeles reales en disco son las que más se quedan cortas en zoom, pantallas Retina o modo Ultra HD:

### B1. Salto de resolución más notable (recomendado hacer primero)
| Archivo(s) | Resolución ACTUAL | Resolución OBJETIVO | Notas para Gemini |
| :--- | :---: | :---: | :--- |
| [ ] `worms/gloomworm.webp` | `256×256` | **`512×512`** (o `384×384`) | Es el único junto a Ludicoworm que está a 256px (los otros 40 están a 384px). Mismo encuadre mirando `→`. |
| [ ] `worms/ludicoworm.webp` | `256×256` | **`512×512`** (o `384×384`) | Igualar nitidez al resto del plantel (ahora a 256px). Mismo encuadre mirando `→`. |
| [ ] `terrain/fossil_0.webp` .. `fossil_3.webp` (4) | `96×96` | **`256×256`** | Muy pequeños al hacer zoom sobre cráteres (Hélix, Hueso, Pokéball antigua, Ámbar Viejo). |
| [ ] `art/kanto_meadow.webp` | `1254×624` | **`2560×1280`** (2:1) | Se estira bastante en monitores 1080p/2K/4K (Ultra HD). |
| [ ] `art/cinnabar_volcano.webp` | `1254×624` | **`2560×1280`** (2:1) | Igual: versión HD/2K sin perder la composición actual. |
| [ ] `art/seafoam_islands.webp` | `1254×624` | **`2560×1280`** (2:1) | Igual: versión HD/2K con aurora y glaciares nítidos. |
| [ ] `art/lavender_tower.webp` | `1254×624` | **`2560×1280`** (2:1) | Igual: versión HD/2K con luna y silueta de torre nítidas. |
| [ ] `art/viridian_ruins.webp` | `1254×624` | **`2560×1280`** (2:1) | Igual: versión HD/2K de templo selvático. |
| [ ] `art/cerulean_caverns.webp` | `1254×624` | **`2560×1280`** (2:1) | Igual: versión HD/2K de cueva de cristales bioluminiscentes. |
| [ ] `art/summit.webp` (fondo menú) | `1672×941` | **`2560×1440`** (16:9) | Fondo principal del menú en 4K/Ultra. |

### B2. Subida a HD de sprites de combate (si queréis nitidez máxima en zoom / Retina)
| Grupo | Cantidad | Actual | Objetivo HD | Orientación / Notas |
| :--- | :---: | :---: | :---: | :--- |
| [ ] `weapons/icons/*.webp` | 19 | `160×160` | **`256×256`** | Centrado, alto contraste (arsenal y HUD). |
| [ ] `projectiles/*.webp` (esféricos: `seed_bomb`, `sludge_bomb`, `shadow_ball`, `draco_meteor`, `rolling_voltorb`, `super_pokeball`) | 6 | `160×160` | **`256×256`** | Perfectamente centrados para rotar 360°. |
| [ ] `crates/*.webp` (`medkit`, `ammo`, `berry`, `mine_idle`, `mine_triggered`, `parachute`, `rare_weapon`, `weather`, `held_item`) | 9 | `192×192` | **`384×384`** | Vista frontal 2D, base plana abajo. |
| [ ] `items/*.webp` (los 8 objetos equipables) | 8 | `192×192` | **`256×256`** | Centrados, sin sombra. |
| [ ] `weapons/held/*.webp` (11 cuadradas + 8 alargadas) | 19 | `192×192` / `384×192` | **`384×384`** / **`512×256`** | Apuntando `→`, **sin manos**. |
| [ ] `gloomworm/*.webp` (15 retratos de estado de ánimo) | 15 | `256×256` | **`512×512`** | Retratos de diálogo en Historia y narrador. |
| [ ] `worms/*.webp` (los 40 restantes hoy en `384×384`) | 40 | `384×384` | **`512×512`** (o `_ultra` `1536×1536` para destacados) | Hoy solo `charizorm_ultra.webp` y `pikaworm_ultra.webp` existen en `1536×1536`. |

---

## C. EXTRAS OPCIONALES DE PULIDO (Prioridad 3)

No bloquean nada, pero eliminarían los últimos iconos/formas genéricas de UI y efectos:

- [ ] **Medallas y Trofeo de Progresión (`public/sprites/ui/`, `256×256`):**
  - [ ] `medal_bronze.webp`, `medal_silver.webp`, `medal_gold.webp` (para la pestaña Medallas en [AchievementsModal.tsx](src/ui/AchievementsModal.tsx#L407)).
  - [ ] `trophy.webp` (trofeo cartoon para pantalla de Victoria / Pódium).
- [ ] **4 Partículas ambientales ilustradas (`public/sprites/fx/`, `64×64`):**
  - [ ] `ambient_leaf.webp` (hoja), `ambient_ember.webp` (brasa), `ambient_snow.webp` (copo de nieve), `ambient_wisp.webp` (fuego fatuo) — hoy se dibujan con curvas/círculos en [ParticleSystem.ts](src/renderer/ParticleSystem.ts#L685).
- [ ] **3 Hojas de explosión dedicadas que hoy reutilizan otra (`public/sprites/fx/explosions/`, `1024×512`, cuadrícula 4×2 de 8 frames de 256×256):**
  - [ ] `dragon.webp` — Explosión cósmica índigo/naranja para Cometa Draco (hoy usa `fire.webp`).
  - [ ] `fighting.webp` — Impacto cinético rojo-blanco estilo cómic para Cola Férrea (hoy usa `rock.webp`).
  - [ ] `normal.webp` — Estallido energético dorado-blanco para Hiperrayo / Súper Pokéball (hoy usa `fire.webp`).
- [ ] **Fósiles únicos del Archivo de Gloomworm (opcional, 20 reliquias en `storyFossils.ts`):**
  - Ahora mismo los 20 capítulos reutilizan `fossil_0..3.webp`; si queréis mini-ilustraciones únicas para la pantalla de colección (bandana roja, carné de socorrista, factura del volcán, foto con Gengworm, etc.), serían 20 iconos de `256×256`.

---

## D. INVENTARIO COMPLETO YA IMPLEMENTADO `[x]` (281 archivos en disco)

- [x] **Armas en mano (`sprites/weapons/held/`, 19/19):** `dig`, `draco_meteor`, `flamethrower`, `heal_pulse`, `hydro_pump`, `hyper_beam`, `iron_tail`, `protect`, `rain_dance`, `rock_girder`, `rolling_voltorb`, `seed_bomb`, `shadow_ball`, `sludge_bomb`, `sunny_day`, `super_pokeball`, `teleport`, `thunder`, `vine_whip`.
- [x] **Iconos de armas (`sprites/weapons/icons/`, 19/19):** los 19 completos.
- [x] **Proyectiles y piezas (`sprites/projectiles/`, 13/13):** `draco_meteor`, `draco_meteor_cluster`, `flamethrower`, `hydro_pump`, `hyper_beam`, `rolling_voltorb`, `seed_bomb`, `shadow_ball`, `sludge_bomb`, `super_pokeball`, `thunder`, `vine_anchor`, `vine_leaf`.
- [x] **Miras y cursores (`sprites/ui/`, 3/3):** `crosshair`, `teleport_target`, `thunder_target`.
- [x] **Cajas y paracaídas (`sprites/crates/`, 9/9):** `ammo`, `berry`, `held_item`, `medkit`, `mine_idle`, `mine_triggered`, `parachute`, `rare_weapon`, `weather`.
- [x] **Objetos equipables (`sprites/items/`, 8/8):** `air_balloon`, `assault_vest`, `choice_scarf`, `focus_sash`, `heavy_boots`, `leftovers`, `life_orb`, `rocky_helmet`.
- [x] **Extras de gusano y lápidas (`sprites/worms_fx/`, 11/11):** `badge_bot`, `badge_disconnected`, `grudge_badge`, `status_burn`, `status_paralyze`, `status_poison`, `sweat_drop`, `tombstone`, `tombstone_crown`, `tombstone_crystal`, `tombstone_skull`.
- [x] **Poké-Worms (`sprites/worms/`, 42 + 2 Ultra):** los 40 originales en `384×384`, `gloomworm` + `ludicoworm` en `256×256`, y `charizorm_ultra` + `pikaworm_ultra` en `1536×1536`.
- [x] **Retratos de Gloomworm (`sprites/gloomworm/`, 15/15):** `angry`, `cackle`, `chill`, `dizzy`, `laugh`, `psychedelic`, `shocked`, `skeptical`, `sleeping`, `smug`, `snack`, `tipsy`, `tired`, `wired`, `zoned`.
- [x] **Terreno de los 6 biomas (`sprites/terrain/`, 30/30):** `soil`, `rock`, `soft`, `hard` (`512×512`) y `crust` (`1024×~110`) para `kanto`, `volcano`, `seafoam`, `lavender`, `viridian`, `cerulean`.
- [x] **Fluidos de los 6 biomas (`sprites/terrain/`, 9/9):** `fluid_water_1/2`, `fluid_acid_1/2`, `fluid_lava`, `fluid_ice_water`, `fluid_mist`, `fluid_acid_swamp`, `fluid_abyss`.
- [x] **Fósiles (`sprites/terrain/`, 4/4):** `fossil_0..3` (`96×96`).
- [x] **Props decorativos por bioma (`sprites/props/`, 29):** Kanto (5), Volcán (4), Espuma (5), Lavanda (5), Viridian (5), Cueva Celeste (5).
- [x] **Zonas elementales (`sprites/zones/`, 11/11):** `bush_grown`, `bush_small`, `cursed`, `fire`, `ice`, `mud`, `psychic`, `smoke`, `steam`, `toxic`, `water`.
- [x] **Panoramas (`public/art/`, 7/7):** los 6 biomas (`1254×624`) + `summit.webp` (`1672×941`).
- [x] **Explosiones y FX (`sprites/fx/`, 14):** 8 hojas animadas (`electric`, `fire`, `ghost`, `grass`, `poison`, `psychic`, `rock`, `water`) + 6 sprites (`explosion_puff`, `smoke_puff`, `splash_lava`, `splash_water`, `star_bounce`, `teleport_spark`).
- [x] **Props de Modo Historia (`sprites/story/`, 9):** `bell`, `cage`, `cage_damaged`, `candle`, `candle_lit`, `effigy`, `flag`, `flag_lit`, `lever`.
- [x] **UI, Branding, Tipos y Roles:** `logo.webp` + `logo_ultra.webp`, 7 iconos PWA en `public/icons/`, 10 tipos (`sprites/types/`), 6 roles (`sprites/roles/`).

---

## E. Cambios de Código al Integrar las Nuevas Imágenes

- [ ] **Props de Historia restantes:** conectar `sprout`, `bellows`, `turret_base`/`turret_cannon`, `bomb`, `portal`, `spring` y `falling_rock` en [AssetLoader.ts](src/renderer/AssetLoader.ts) y [storyProps.ts](src/renderer/canvas/storyProps.ts).
- [ ] **Puentes de madera y hielo glaciar:** cargar `wood_bridge.webp` y `glacier_ice.webp` en [AssetLoader.ts](src/renderer/AssetLoader.ts) y usarlos en [TerrainVisuals.ts](src/renderer/TerrainVisuals.ts#L341-L355).
- [ ] **Iconos de clima:** añadir `WeatherSpriteIcon` en [AssetIcons.tsx](src/ui/AssetIcons.tsx) y mostrarlo en [GameHUD.tsx](src/ui/GameHUD.tsx#L537-L544).
- [ ] **Caja arriesgada:** reemplazar el emoji `💰` por `risky_badge.webp` en [worldDrawing.ts](src/renderer/canvas/worldDrawing.ts#L269).
- [ ] **Resolución de cocinado en memoria (si subís los gusanos a 512px):** [SpriteLoader.ts](src/renderer/SpriteLoader.ts#L6) usa `BAKED_SPRITE_SIZE = 128` para la copia base y [hdSprites.ts](src/renderer/hdSprites.ts#L28) usa `192` / `384` en primer plano; cuando subáis sprites a `512×512`, se puede subir el tope de primer plano de `384` a `512` en calidad Alta/Ultra.
