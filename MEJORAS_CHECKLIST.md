# Lista de lo que necesito — Mejoras para que el juego no se vea vacío

Esta lista cubre **solo lo nuevo** que no está ya en [`ASSETS_CHECKLIST.md`](ASSETS_CHECKLIST.md). Para las imágenes, usa el mismo **Prompt Maestro de Estilo** (sección 0 de ese archivo) antes de cada tanda en Gemini.

> **Leyenda:** 🎨 = imagen que tienes que generar · 🔊 = sonido que tienes que conseguir · 🧠 = decisión tuya · 💻 = lo hago yo en código (no necesitas traer nada)

---

## 0. Urgente (antes de cualquier otra cosa)

- [ ] **Hacer commit de `src/data/`**: armas, biomas, Poké-Worms, misiones… nunca se ha subido a git porque `.gitignore` tenía `data/`. Ya está corregido a `/data/`, pero falta el commit. Sin él, nadie puede compilar el juego desde el repositorio.

---

## 1. 🎨 Decoración sobre el terreno — `public/sprites/props/<bioma>/`

Es lo que más quita la sensación de vacío. Objetos que se colocan encima del suelo y salen volando o se rompen con las explosiones.

**Especificaciones para Gemini:**
- **Resolución:** `256×256` (objetos pequeños) o `256×512` (objetos altos: árboles, columnas, estatuas).
- **Vista lateral 2D**, PNG transparente.
- **La base del objeto debe tocar el borde inferior de la imagen y estar centrada en horizontal** (el juego la "planta" en el suelo por ese punto).
- Sin sombra en el suelo, sin hierba ni tierra debajo.

**Pradera Kanto (`kanto_meadow/`)**
- [ ] `tree.png` (`256×512`) — Árbol redondo de copa verde esponjosa.
- [ ] `bush.png` — Arbusto verde con bayas rojas.
- [ ] `sign.png` — Cartel de madera de ruta (sin texto).
- [ ] `flowers.png` — Grupo de flores amarillas y rosas.
- [ ] `fence.png` — Tramo de valla de madera blanca.

**Volcán Canela (`cinnabar_volcano/`)**
- [ ] `dead_tree.png` (`256×512`) — Árbol seco y carbonizado.
- [ ] `obsidian.png` — Roca de obsidiana negra con grietas de magma.
- [ ] `smoke_vent.png` — Fumarola, una pequeña chimenea de roca humeante.
- [ ] `bones.png` — Huesos cartoon semienterrados.
- [ ] `warning_sign.png` — Cartel amarillo de peligro con un símbolo de llama.

**Islas Espuma (`seafoam_islands/`)**
- [ ] `pine_snow.png` (`256×512`) — Pino nevado.
- [ ] `ice_crystal.png` — Cristal de hielo celeste en punta.
- [ ] `snowman.png` — Muñeco de nieve cartoon con bufanda.
- [ ] `igloo.png` — Iglú pequeño.
- [ ] `frozen_rock.png` — Roca con escarcha y carámbanos.

**Torre Lavanda (`lavender_tower/`)**
- [ ] `tombstone_a.png` — Lápida redonda de piedra gris (sin texto).
- [ ] `tombstone_b.png` — Cruz de piedra agrietada.
- [ ] `candles.png` — Grupo de velas moradas encendidas.
- [ ] `twisted_tree.png` (`256×512`) — Árbol retorcido y sin hojas.
- [ ] `lantern.png` — Farolillo de papel con llama violeta.

**Ruinas Viridian (`viridian_ruins/`)**
- [ ] `column.png` (`256×512`) — Columna de templo rota y cubierta de lianas.
- [ ] `statue.png` (`256×512`) — Estatua de piedra con cara siniestra y musgo.
- [ ] `jungle_plant.png` — Planta tropical de hojas grandes.
- [ ] `ruin_block.png` — Bloque de piedra tallada con un glifo.
- [ ] `mushrooms.png` — Grupo de setas verdes brillantes.

**Cueva Celeste (`cerulean_caverns/`)**
- [ ] `crystal_cluster.png` — Racimo de cristales cian bioluminiscentes.
- [ ] `stalagmite.png` (`256×512`) — Estalagmita de roca azulada.
- [ ] `glow_mushroom.png` — Setas que brillan en azul y violeta.
- [ ] `minecart.png` — Vagoneta de mina abandonada.
- [ ] `stalactite.png` (`256×512`) — Estalactita **colgando del techo** (la base está en el borde **superior** de la imagen).

---

## 2. 🎨 Fondos y texturas de los 2 biomas que faltan

`ASSETS_CHECKLIST.md` solo cubre 4 biomas, pero el juego tiene 6. **Ruinas Viridian** y **Cueva Celeste** no tienen ni fondo ni texturas de terreno (ahora se dibujan con colores planos).

**Fondos — `public/sprites/backgrounds/<bioma>/`** (mismas medidas que la sección 5A del otro archivo)
- [ ] `viridian_ruins/sky.png` (`1920×1080`) — Cielo de selva verde húmedo con niebla y rayos de sol entre nubes.
- [ ] `viridian_ruins/hills_far.png` (`2048×512`, seamless X) — Siluetas de pirámides y templos lejanos entre la selva.
- [ ] `viridian_ruins/hills_mid.png` (`2048×512`, seamless X) — Selva densa con lianas y restos de muros.
- [ ] `viridian_ruins/ambient.png` (`64×64`) — Hoja tropical verde lima.
- [ ] `cerulean_caverns/sky.png` (`1920×1080`) — Interior de una cueva enorme, azul oscuro con vetas de cristal brillante.
- [ ] `cerulean_caverns/hills_far.png` (`2048×512`, seamless X) — Siluetas de estalagmitas gigantes en índigo.
- [ ] `cerulean_caverns/hills_mid.png` (`2048×512`, seamless X) — Paredes de roca con cristales cian.
- [ ] `cerulean_caverns/ambient.png` (`64×64`) — Chispa de luz cian flotante.

**Texturas de terreno — `public/sprites/terrain/`** (5 por bioma, mismas medidas que la sección 4A del otro archivo: `crust`, `soil`, `soft`, `hard`, `rock`)
- [ ] `viridian_crust.png`, `viridian_soil.jpg`, `viridian_soft.jpg`, `viridian_hard.jpg`, `viridian_rock.jpg` — Tierra de selva con musgo; piedra de templo tallada.
- [ ] `cerulean_crust.png`, `cerulean_soil.jpg`, `cerulean_soft.jpg`, `cerulean_hard.jpg`, `cerulean_rock.jpg` — Roca azul pizarra con vetas de cristal cian.

**Agua del fondo — `public/sprites/backgrounds/`** (`512×128`, seamless X)
- [ ] `fluid_acid_swamp.png` — Pantano ácido verde lima burbujeante.
- [ ] `fluid_abyss.png` — Agua abisal azul profundo con reflejos cian.

---

## 3. 🎨 Fauna ambiental — `public/sprites/fauna/`

Bichos que pasan por el fondo y huyen cuando hay una explosión cerca. Solo decoran, no hacen daño.

**Especificaciones:** tira horizontal de **4 fotogramas** de animación, cada uno de `128×128` (imagen total `512×128`), PNG transparente, mirando a la **derecha (`→`)**, con el mismo margen en todos los fotogramas.

- [ ] `bird_flap.png` — Pajarito cartoon marrón aleteando (bandadas en Kanto y Viridian).
- [ ] `fish_jump.png` — Pez naranja con bigotes saltando fuera del agua (Kanto e Islas Espuma).
- [ ] `bat_flap.png` — Murciélago azul aleteando (Cueva Celeste y Torre Lavanda).
- [ ] `ghost_float.png` — Fantasmita morado flotando (Torre Lavanda).
- [ ] `butterfly.png` — Mariposa blanca y morada aleteando (Kanto y Viridian).
- [ ] `ember_bird.png` — Pajarito de fuego aleteando (Volcán Canela).
- [ ] `seagull.png` — Gaviota blanca planeando (Islas Espuma).

---

## 4. 🎨 Peligros y objetos interactivos — `public/sprites/hazards/`

Objetos del mapa con los que se puede jugar: explotan, empujan o hacen daño.

**Especificaciones:** `256×256`, vista lateral, PNG transparente, con la base en el borde inferior.

- [ ] `barrel.png` — Barril explosivo rojo con un símbolo de llama.
- [ ] `barrel_damaged.png` — El mismo barril abollado y echando chispas (a punto de explotar).
- [ ] `geyser_idle.png` — Agujero de géiser en la roca (Volcán Canela).
- [ ] `geyser_burst.png` (`256×512`) — Chorro de vapor y agua saliendo hacia arriba.
- [ ] `ice_spike.png` — Carámbano gigante que cae al recibir un golpe (Islas Espuma).
- [ ] `cursed_statue.png` (`256×512`) — Estatua con ojos brillantes que lanza una maldición (Ruinas Viridian).
- [ ] `crystal_bomb.png` — Cristal inestable que estalla en esquirlas (Cueva Celeste).

---

## 5. 🔊 Sonidos — `public/audio/`

Ahora hay 8 efectos y 4 músicas. Muchos sonidos se generan por código, así que estos son **mejoras**: lo más importante son los ambientes y la música por bioma.

**Formato:** MP3 (o OGG). Efectos: mono, de menos de 2 segundos, sin silencio al principio. Bucles: entre 30 y 90 segundos, que empalmen sin corte. Usa librerías con licencia libre (CC0) o hazlos tú.

**Ambiente de fondo en bucle — `audio/ambient/`**
- [ ] `kanto_meadow.mp3` — Pájaros, viento suave, grillos.
- [ ] `cinnabar_volcano.mp3` — Lava burbujeando, retumbos lejanos.
- [ ] `seafoam_islands.mp3` — Viento helado, olas, hielo crujiendo.
- [ ] `lavender_tower.mp3` — Viento lúgubre, campanas lejanas, susurros.
- [ ] `viridian_ruins.mp3` — Selva: insectos, gotas, pájaros exóticos.
- [ ] `cerulean_caverns.mp3` — Goteo con eco, zumbido grave de cristal.

**Música de combate por bioma — `audio/music/`** (si no puedes hacer las 6, con 3 ya hay variedad)
- [ ] `battle_kanto.mp3`
- [ ] `battle_volcano.mp3`
- [ ] `battle_ice.mp3`
- [ ] `battle_ghost.mp3`
- [ ] `battle_ruins.mp3`
- [ ] `battle_cave.mp3`

**Efectos nuevos — `audio/sfx/`**
- [ ] `super_effective.mp3` — Golpe fuerte con un brillo musical (cuando sale "¡Súper eficaz!").
- [ ] `not_effective.mp3` — Golpe sordo y apagado.
- [ ] `crowd_cheer.mp3` — Público animando (tras un K.O. espectacular).
- [ ] `crowd_ooh.mp3` — Público lamentándose (fallos y autogoles).
- [ ] `crate_land.mp3` — Caja de madera cayendo al suelo.
- [ ] `parachute_open.mp3` — Paracaídas abriéndose.
- [ ] `barrel_explode.mp3` — Explosión metálica.
- [ ] `geyser.mp3` — Chorro de vapor.
- [ ] `ice_crack.mp3` — Hielo rompiéndose.
- [ ] `bird_flock.mp3` — Bandada de pájaros saliendo volando.
- [ ] `turn_start.mp3` — Fanfarria corta al empezar el turno.
- [ ] `ui_click.mp3` — Clic de botón del menú.

---

## 6. 🧠 Decisiones que solo puedes tomar tú

- [ ] **Peligros en el online:** ¿barriles, géiseres y demás salen también en Online/Clasificatoria, o solo en partidas casuales?
- [ ] **Decoración destructible:** ¿los objetos salen volando con las explosiones (más espectacular) o solo desaparecen?
- [ ] **Campaña para un jugador:** ¿la quieres? Si sí: cuántos líderes (sugerencia: uno por bioma, 6), su nombre y personalidad, y una regla especial por combate (por ejemplo, "solo armas de fuego" o "lluvia permanente").
- [ ] **Desafíos tipo puzzle:** ¿retos cortos con objetivo fijo ("elimina a los 3 con un disparo")? ¿Cuántos para empezar? (Sugerencia: 10.)
- [ ] **Densidad:** ¿mapa muy cargado de decoración, o sobrio para que se lea bien la partida?

---

## 7. Pendientes de `ASSETS_CHECKLIST.md` que más ayudan con el "vacío"

No hace falta todo el archivo. Para que el mapa se vea lleno, lo primero es:
- [ ] **5A — Fondos parallax** de los 4 biomas (16 imágenes). Hoy el cielo es un degradado liso.
- [ ] **5B — Superficie de agua/lava** (4 imágenes).
- [ ] **4C — Zonas elementales** sobre el terreno (11 imágenes: fuego, humo, charcos…).
- [ ] **2C — Lápida** al morir un gusano (1 imagen).

---

## 8. 💻 Lo que hago yo (no necesitas traer nada)

- Sistema de colocación de decoración, fauna y peligros con la semilla del mapa (las partidas siguen siendo reproducibles y deterministas).
- Fondo de varias capas con nubes en movimiento y agua animada (con dibujos provisionales mientras llegan las imágenes).
- Rótulos de "¡Súper eficaz!", "¡Crítico!" y "¡K.O.!", cámara lenta en el golpe final y frases de reacción de los gusanos.
- Conectar cada sonido y cada imagen nueva en cuanto los pongas en su carpeta.
- Modo campaña o desafíos, cuando decidas los puntos de la sección 6.

> **Puedo empezar ya sin imágenes:** programo todo con formas provisionales y, cuando dejes cada PNG/MP3 en su carpeta, se cambia automáticamente.
