# Checklist de Assets Gráficos HD — PokéWorms (Guía para Gemini)

Esta checklist reúne **todos los elementos visuales del juego** que actualmente son PNG de baja resolución (`256×256` reducidos a `128×128`), emojis del sistema, iconos genéricos o formas dibujadas a mano en Canvas, con las **especificaciones exactas que debes pasarle a Gemini** para generarlos en alta resolución y poder implementarlos limpiamente en el juego.

---

## 0. Prompt Maestro de Estilo (copiar y pegar al inicio en Gemini)

Antes de pedirle imágenes a Gemini, dale siempre estas reglas para que **todo encaje con los Poké-Worms actuales**:

> **Estilo visual (copiar tal cual a Gemini):**
> - **Estilo:** Ilustración 2D cartoon estilo *Worms Armageddon* / cómic arcade moderno, vista lateral 2D (side-scroller).
> - **Trazo:** Contorno negro grueso, limpio y cerrado (`#141416`), ligeramente variable tipo tinta de cómic.
> - **Color:** Colores vibrantes y saturados con cel-shading suave y pequeños brillos especulares (que se lea perfecto incluso reducido a 32–48 px).
> - **Fondo:** **Fondo transparente (PNG)** — o si no soporta alfa, **fondo blanco puro `#FFFFFF` liso**, objeto 100% aislado, **SIN sombra proyectada en el suelo**, sin marco, sin texto y sin degradados de fondo.
> - **Consistencia:** Sin estilo fotorrealista, sin 3D renderizado, sin pixel art. Mismo acabado de dibujo animado limpio en todos los assets.

> 💡 **Consejo práctico con Gemini:** Pídele los objetos en tandas pequeñas (1 imagen por objeto o spritesheets en cuadrícula muy limpia de 2×2 / 4×4 con mucho margen entre objetos) y siempre indicando la **orientación exacta** que figura en cada sección.

---

## Orden Recomendado (Prioridades)

| Prioridad | Bloque | Cantidad | Impacto visual en partida |
| :---: | :--- | :---: | :--- |
| **1** | **Armas en mano + Proyectiles + Iconos del Arsenal** | 47 | Muy alto (ahora son rectángulos/círculos e iconos genéricos) |
| **2** | **Cajas del mapa + Objetos equipables + Extras del gusano** | 18 | Muy alto (quita emojis y cajas básicas) |
| **3** | **40 Poké-Worms en HD (512×512)** | 40 | Alto en zoom y pantallas Retina/4K |
| **4** | **Terreno (texturas tileables) + Fósiles + Zonas en el suelo** | 37 | Alto (cambia totalmente la calidad del mapa) |
| **5** | **Fondos Parallax por bioma + Agua/Lava + Iconos de Clima** | 27 | Alto (atmósfera de cada escenario) |
| **6** | **Partículas/VFX + Logo + Iconos de Tipos y Roles (UI)** | 24 | Pulido final profesional |

---

## Prioridad 1 — Armas, Proyectiles e Iconos del Arsenal

### 1A. Armas equipadas en la mano del gusano — `public/sprites/weapons/held/`
- **Resolución:** `512×256` (armas alargadas) o `256×256` (orbes/granadas), PNG transparente.
- **Regla crítica para Gemini:**
  - **Vista estrictamente lateral (perfil 2D)**, apuntando **horizontalmente hacia la DERECHA (`→`)**.
  - **SIN manos ni dedos dibujados** (el juego pinta las manos flotantes con el color de cada Poké-Worm).
  - La empuñadura/zona de agarre debe quedar centrada en vertical y ligeramente a la izquierda.

- [x] `flamethrower.png` (`512×256`) — **Lanzallamas:** bazooka/lanzallamas cartoon naranja y amarillo con boquilla acampanada, pequeño tanque de combustible y detalle de llama.
- [x] `hydro_pump.png` (`512×256`) — **Hidrobomba:** cañón de agua a presión azul y celeste (estilo cañones de Blastoise / manguera turbo) con boquilla metálica.
- [x] `seed_bomb.png` (`256×256`) — **Bomba Germen:** granada con forma de semilla/bulbo verde brillante con hojitas arriba y mecha corta.
- [x] `sludge_bomb.png` (`256×256`) — **Bomba Lodo:** orbe/frasco viscoso de lodo tóxico morado con burbujas y goterones pegajosos.
- [x] `shadow_ball.png` (`256×256`) — **Bola Sombra:** esfera de energía fantasmal morado oscuro y negro con aura violeta ondulante.
- [x] `draco_meteor.png` (`256×256`) — **Cometa Draco:** granada cósmica tipo meteorito índigo/morado con grietas brillantes naranjas de magma dracónico.
- [x] `thunder.png` (`256×256`) — **Trueno:** walkie-talkie / radio táctica militar cartoon amarilla y negra con antena en forma de rayo (para pedir ataque aéreo).
- [x] `rolling_voltorb.png` (`256×256`) — **Voltorb Rodante:** Voltorb rojo arriba y blanco abajo con ojos muy enfadados (listo para soltar).
- [x] `iron_tail.png` (`512×256`) — **Cola Férrea:** bate metálico / cola de acero reluciente plateado con brillos tipo espada-bate cartoon.
- [x] `dig.png` (`512×256`) — **Excavar:** taladro/broca espiral de roca y acero (marrón/gris metálico) apuntando a la derecha.
- [x] `vine_whip.png` (`512×256`) — **Látigo Cepa:** liana verde enrollada/lanzador vegetal con hojas y punta tipo gancho/brote.
- [x] `teleport.png` (`256×256`) — **Teletransporte:** baliza/dispositivo psíquico futurista rosa y cian con un cristal flotando encima.
- [x] `rain_dance.png` (`256×256`) — **Danza Lluvia:** tótem/orbe mágico azul con una nube tormentosa y gotas de lluvia brillantes.
- [x] `sunny_day.png` (`256×256`) — **Día Soleado:** tótem/orbe solar dorado y naranja radiante con rayos estilizados.
- [x] `hyper_beam.png` (`512×256`) — **Hiperrayo:** cañón futurista blanco y dorado con un núcleo de energía amarilla/blanca brillando en la boca.
- [x] `super_pokeball.png` (`256×256`) — **Súper Pokéball:** Granada Sagrada estilo Pokéball rosa/fucsia y blanca, banda central dorada y una pequeña corona/cruz dorada arriba (guiño a la *Holy Hand Grenade* de Worms).

### 1B. Iconos del Arsenal (menú de armas y HUD) — `public/sprites/weapons/icons/`
- **Resolución:** `256×256` cuadrado, PNG transparente.
- **Regla para Gemini:** Icono centrado con margen del 10%, silueta muy clara y contraste alto (se mostrará a `32×32`–`48×48 px` dentro del menú de armas, reemplazando los iconos genéricos actuales de `lucide-react`).

- [x] `flamethrower.png` — Icono de **Lanzallamas** (bazooka ígneo en diagonal con llama)
- [x] `hydro_pump.png` — Icono de **Hidrobomba** (cañón de agua disparando chorro azul)
- [x] `seed_bomb.png` — Icono de **Bomba Germen** (granada-semilla verde con mecha)
- [x] `sludge_bomb.png` — Icono de **Bomba Lodo** (bola tóxica morada burbujeante)
- [x] `shadow_ball.png` — Icono de **Bola Sombra** (esfera fantasmal violeta oscuro)
- [x] `draco_meteor.png` — Icono de **Cometa Draco** (meteorito racimo cayendo en llamas)
- [x] `thunder.png` — Icono de **Trueno** (nube/rayo eléctrico táctico amarillo)
- [x] `rolling_voltorb.png` — Icono de **Voltorb Rodante** (Voltorb enfadado con líneas de velocidad)
- [x] `iron_tail.png` — Icono de **Cola Férrea** (bate/cola metálica con brillo de impacto)
- [x] `dig.png` — Icono de **Excavar** (taladro/broca perforando roca)
- [x] `vine_whip.png` — Icono de **Látigo Cepa** (liana gancho verde con hojas)
- [x] `teleport.png` — Icono de **Teletransporte** (portal/espiral psíquica rosa y cian)
- [x] `rain_dance.png` — Icono de **Danza Lluvia** (nube azul con gotas)
- [x] `sunny_day.png` — Icono de **Día Soleado** (sol dorado radiante)
- [x] `hyper_beam.png` — Icono de **Hiperrayo** (haz láser dorado devastador)
- [x] `super_pokeball.png` — Icono de **Súper Pokéball** (Pokéball Sagrada con halo dorado)

### 1C. Proyectiles en vuelo y piezas de armas — `public/sprites/projectiles/`
- **Resolución:** `256×256`, PNG transparente.
- **Regla para Gemini:**
  - Los **direccionales** deben apuntar hacia la **DERECHA (`→`)**.
  - Los **esféricos/giratorios** deben estar **perfectamente centrados** para rotar 360° sin bamboleo.

- [ ] `flamethrower_proj.png` — **Proyectil Lanzallamas** (cohete/bola de fuego naranja-amarilla con estela corta, apuntando `→`).
- [ ] `hydro_pump_proj.png` — **Proyectil Hidrobomba** (torpedo/proyectil de agua a presión azul-celeste con espuma, apuntando `→`).
- [x] `seed_bomb_proj.png` — **Bomba Germen en vuelo** (semilla explosiva verde con hojas, centrada).
- [x] `sludge_bomb_proj.png` — **Bomba Lodo en vuelo** (pegote esférico morado tóxico con gotas, centrado).
- [x] `shadow_ball_proj.png` — **Bola Sombra en vuelo** (orbe fantasmal morado-negro con halo violeta suave, centrado).
- [x] `draco_meteor_proj.png` — **Cometa Draco principal** (granada meteorito índigo con grietas de magma, centrada).
- [x] `draco_meteor_cluster.png` — **Fragmento Cometa Draco** (meteorito pequeño ardiendo, salen 5 por racimo, centrado).
- [ ] `thunder_bolt.png` — **Rayo de Trueno** (rayo eléctrico zigzag amarillo-blanco con contorno oscuro, orientado horizontal `→`).
- [x] `rolling_voltorb_proj.png` — **Voltorb Rodante** (esfera perfecta rojo/blanco con ojos furiosos, centrada para rodar).
- [x] `super_pokeball_proj.png` — **Súper Pokéball Sagrada** (esfera perfecta rosa/blanca con banda y botón dorados + detalle sagrado, centrada).
- [ ] `hyper_beam_charge.png` — **Esfera de carga Hiperrayo** (núcleo energético blanco-amarillo-naranja con destellos radiales, centrado).
- [ ] `vine_anchor.png` (`128×128`) — **Punta/brote ancla de Látigo Cepa** (capullo/gancho vegetal verde que se clava en la pared).
- [ ] `vine_leaf.png` (`128×128`) — **Hoja de Látigo Cepa** (hoja verde cartoon que se repite a lo largo de la cuerda).

### 1D. Miras y cursores tácticos — `public/sprites/ui/`
- [ ] `crosshair.png` (`128×128`) — **Mira de apuntado** (retícula circular con 4 muescas, blanca/amarilla con contorno negro grueso, centrada).
- [ ] `airstrike_target.png` (`256×256`) — **Objetivo de Trueno** (diana amarilla eléctrica con símbolo de rayo para el ataque aéreo).
- [ ] `teleport_target.png` (`256×256`) — **Objetivo de Teletransporte** (anillo psíquico luminoso con destellos).

---

## Prioridad 2 — Cajas del Mapa, Objetos Equipables y Extras del Gusano

### 2A. Cajas, Minas y Paracaídas — `public/sprites/crates/`
- **Resolución:** `256×256`, PNG transparente, vista frontal 2D con base recta abajo.

- [x] `medkit.png` — **Botiquín:** caja médica estilo Poké-Centro blanca y roja brillante con cruz de curación/símbolo médico y cierre metálico.
- [x] `ammo.png` — **Caja de munición:** caja de madera clásica de *Worms* con tablones, refuerzos oscuros y emblema dorado/Pokéball en el centro.
- [x] `berry.png` — **Baya:** baya Pokémon gigante brillante (estilo Baya Aranja/Zidra fucsia-rosa con hojitas verdes frescas y gotas de brillo).
- [x] `mine_idle.png` — **Mina (en espera):** mina terrestre metálica gris oscuro con base pesada y LED rojo oscuro/apagado en la parte superior.
- [x] `mine_triggered.png` — **Mina (activada):** exactamente igual que `mine_idle.png` (misma posición/tamaño), pero con el LED rojo-amarillo brillando intensamente.
- [x] `parachute.png` — **Paracaídas:** campana de paracaídas de tela blanca con franjas rojas estilo Pokéball, con espacio limpio abajo para atar las cuerdas a la caja.

### 2B. Objetos equipables (Held Items) — `public/sprites/items/`
- **Resolución:** `256×256`, PNG transparente. *(Reemplazan los emojis `🎗️🍎🥾🎈` en el juego y los menús).*

- [x] `focus_sash.png` — **Banda Focus:** cinta roja de artes marciales anudada con extremos al viento (estilo objeto Pokémon).
- [x] `leftovers.png` — **Restos:** manzana roja brillante con un mordisco caricaturesco y hoja verde arriba.
- [x] `heavy_boots.png` — **Botas Pesadas:** par de botas gruesas blindadas marrón/dorado con suela metálica pesada.
- [x] `air_balloon.png` — **Globo:** globo rosa/fucsia brillante inflado con reflejo blanco y nudo abajo (para el hilo que va al gusano).

### 2C. Extras del Gusano y Estados Alterados — `public/sprites/worms_fx/`
- **Resolución:** `256×256` (o `128×128` para micro-iconos), PNG transparente.

- [ ] `tombstone.png` (`256×256`) — **Lápida:** lápida de piedra gris con la parte superior en forma de Pokéball roja/blanca agrietada sobre base de piedra. **Sin texto** (el juego escribe el nombre del gusano encima).
- [ ] `status_burn.png` (`128×128`) — **Estado Quemado:** llamita naranja-amarilla cartoon.
- [ ] `status_poison.png` (`128×128`) — **Estado Envenenado:** burbuja tóxica morada brillante con reflejo.
- [ ] `status_paralyze.png` (`128×128`) — **Estado Paralizado:** chispa/rayo eléctrico amarillo quebrado.
- [ ] `grudge_badge.png` (`128×128`) — **Rivalidad (Grudge):** símbolo cómic rojo de vena/enfado (reemplaza el emoji `💢`).
- [ ] `sweat_drop.png` (`128×128`) — **Gota de sudor:** gota azul estilo cómic/anime (cuando le apuntan o tiene poca vida).
- [ ] `badge_bot.png` (`128×128`) — **Insignia Bot CPU:** cabecita de robot cartoon limpia (reemplaza `🤖`).
- [ ] `badge_disconnected.png` (`128×128`) — **Insignia Desconectado:** icono de señal Wi-Fi tachada en rojo (reemplaza `📵`).

---

## Prioridad 3 — Los 40 Poké-Worms en Alta Resolución — `public/sprites/worms/`

Actualmente todos existen en `256×256` y el código los reduce a `128×128`. Al rehacerlos o reescalarlos en HD se verán ultra nítidos con zoom y en pantallas Retina.

- **Resolución:** `512×512`, PNG transparente.
- **Regla crítica de encuadre para Gemini:**
  - Gusano con cuerpo en forma de "S" clásica de *Worms* (sin piernas), **mirando hacia la DERECHA (`→`)**.
  - Base del cuerpo apoyada cerca del borde inferior central (`y ≈ 92%` del lienzo) y ocupando aprox. el **82–88%** de la imagen para que todos tengan el mismo tamaño relativo.
  - Expresión pícara/desafiante estilo *Worms Armageddon*, contorno negro grueso, mismos colores y rasgos del Pokémon que lo inspira.

### Los 10 Originales
- [ ] `charizorm.png` — **Charizorm** (Charizard · Fuego · naranja, alas verde-azulado, cuernos y cola con llama)
- [ ] `blastworm.png` — **Blastworm** (Blastoise · Agua · azul, caparazón con cañones y gafas de sol chulas)
- [ ] `venuworm.png` — **Venuworm** (Venusaur · Planta · verde azulado, flor roja gigante en la espalda y lianas)
- [ ] `pikaworm.png` — **Pikaworm** (Pikachu · Eléctrico · amarillo, orejas negras en punta, mofletes rojos, cola de rayo)
- [ ] `gengworm.png` — **Gengworm** (Gengar · Fantasma · morado oscuro, pinchos, ojos rojos y sonrisa maliciosa)
- [ ] `snorworm.png` — **Snorworm** (Snorlax · Normal · azul marino/crema, muy regordete — se dibuja +8% más grande)
- [ ] `machworm.png` — **Machworm** (Machamp · Lucha · gris azulado musculoso, crestas en la cabeza y cinturón de campeón)
- [ ] `mewtworm.png` — **Mewtworm** (Mewtwo · Psíquico · lila pálido y morado, cuernos cortos y cola psíquica)
- [ ] `tyranworm.png` — **Tyranworm** (Tyranitar · Roca · verde oliva blindado con placas, pinchos y rombo azul en la panza)
- [ ] `dragoworm.png` — **Dragoworm** (Dragonite · Dragón · naranja dorado amigable, antenitas, minialas y panza crema a rayas)

### Los 30 Adicionales
- [ ] `alakaworm.png` — **Alakaworm** (Alakazam · Psíquico · amarillo y marrón, bigote largo y aire de genio)
- [ ] `amphaworm.png` — **Amphaworm** (Ampharos · Eléctrico · amarillo con rayas negras y orbe rojo brillante en frente/cola)
- [ ] `arcaworm.png` — **Arcaworm** (Arcanine · Fuego · naranja con rayas negras y melena crema esponjosa)
- [ ] `blaziworm.png` — **Blaziworm** (Blaziken · Lucha · rojo, amarillo y blanco con cresta en V y detalles de fuego)
- [ ] `celeworm.png` — **Celeworm** (Celebi · Planta · verde claro místico con antenas, ojos azules y alitas de hada)
- [ ] `cerulworm.png` — **Cerulworm** (Ceruledge · Fantasma · armadura índigo oscuro con penacho de fuego azul/rosa)
- [ ] `chandelworm.png` — **Chandelworm** (Chandelure · Fuego · cuerpo negro-violeta estilo lámpara con llamas violeta/cian)
- [ ] `corvikworm.png` — **Corvikworm** (Corviknight · Roca · plumaje metálico azul-negro blindado, alas y ojos rojos)
- [ ] `eeveeworm.png` — **Eeveeworm** (Eevee · Normal · marrón con collar de pelo crema esponjoso y orejas grandes)
- [ ] `flygaworm.png` — **Flygaworm** (Flygon · Dragón · verde brillante, gafas rojas en los ojos y alas romboidales)
- [ ] `gardeworm.png` — **Gardeworm** (Gardevoir · Psíquico · blanco y verde elegante con aleta roja en el pecho)
- [ ] `gompworm.png` — **Gompworm** (Garchomp · Dragón · azul marino tiburón, panza roja/amarilla y aletas)
- [ ] `greniworm.png` — **Greniworm** (Greninja · Agua · azul ninja con bufanda de lengua rosa y aletas en la cabeza)
- [ ] `gyaraworm.png` — **Gyaraworm** (Gyarados · Agua · serpiente marina azul con cresta, bigotes y expresión feroz)
- [ ] `incineworm.png` — **Incineworm** (Incineroar · Fuego · tigre luchador rojo y negro con cinturón de fuego)
- [ ] `jigglyworm.png` — **Jigglyworm** (Jigglypuff · Normal · rosa redondito con mechón rizado y ojazos azules)
- [ ] `lucaworm.png` — **Lucaworm** (Lucario · Lucha · azul y negro con antifaz, orejas picudas y pincho en el pecho)
- [ ] `metaworm.png` — **Metaworm** (Metagross · Psíquico · acero azulado con X plateada en la cara y ojos rojos)
- [ ] `mimiworm.png` — **Mimiworm** (Mimikyu · Fantasma · disfraz amarillo descosido de Pikachu con garabatos y sombra abajo)
- [ ] `onixworm.png` — **Onixworm** (Onix · Roca · cuerpo segmentado hecho de rocas grises con cuerno de piedra)
- [ ] `psyduworm.png` — **Psyduworm** (Psyduck · Agua · pato amarillo con pico crema, 3 pelos y cara de migraña)
- [ ] `rayquaworm.png` — **Rayquaworm** (Rayquaza · Dragón · dragón verde esmeralda con marcas amarillas y aletas rojas)
- [ ] `sceptiworm.png` — **Sceptiworm** (Sceptile · Planta · verde ágil con hojas afiladas, detalles rojos y cola de pino)
- [ ] `scizoworm.png` — **Scizoworm** (Scizor · Lucha · coraza rojo carmesí metálica, alitas y cresta de insecto)
- [ ] `serpeworm.png` — **Serpeworm** (Serperior · Planta · serpiente real verde/crema con cuello alto amarillo y mirada altiva)
- [ ] `sylveworm.png` — **Sylveworm** (Sylveon · Psíquico · blanco y rosa pastel con lazos y cintas celestes)
- [ ] `togeworm.png` — **Togeworm** (Togekiss · Normal · blanco mullido con triángulos rojos y azules y alitas suaves)
- [ ] `torterworm.png` — **Torterworm** (Torterra · Planta · verde/marrón blindado con un pequeño árbol y rocas en la espalda)
- [ ] `typhworm.png` — **Typhworm** (Typhlosion · Fuego · azul oscuro y crema con collar de llamas vivas en el cuello)
- [ ] `zapworm.png` — **Zapworm** (Zapdos · Eléctrico · pájaro eléctrico amarillo picudo con plumas negras en zigzag)

---

## Prioridad 4 — Terreno (Texturas), Fósiles y Zonas del Suelo

### 4A. Texturas de terreno repetibles (Seamless Tiles) — `public/sprites/terrain/`
- **Resolución:** `512×512` (tiras de corteza superior `512×64`), **sin costuras / seamless tileable** (se repiten en mosaico sobre el terreno destructible).
- **Estilo:** Ilustrado 2D cartoon pintado a mano (tipo *Worms Armageddon* / *Worms W.M.D.*), sin texto, con detalle rico pero sin saturar tanto que tape a los gusanos.

**Pradera Kanto (`kanto_meadow`):**
- [x] `kanto_soil.jpg` (`512×512` seamless) — Tierra marrón cálida con capas sedimentarias, piedrecitas y raíces sutiles.
- [x] `kanto_crust.png` (`1024×110` horizontal seamless, fondo transparente) — Borde superior de césped verde vivo con hierbitas y flores pequeñas.
- [x] `kanto_rock.jpg` (`512×512` seamless) — Roca gris azulada indestructible con grietas metálicas/oscuras.
- [x] `kanto_soft.jpg` (`512×512` seamless) — Tierra arenosa/blanda beige claro.
- [x] `kanto_hard.jpg` (`512×512` seamless) — Piedra dura / ladrillo antiguo gris-marrón.

**Volcán Canela (`cinnabar_volcano`):**
- [x] `volcano_soil.jpg` (`512×512` seamless) — Basalto volcánico oscuro con finas vetas naranjas incandescentes.
- [x] `volcano_crust.png` (`1024×105` horizontal seamless) — Corteza volcánica marrón/rojiza chamuscada con brasas.
- [x] `volcano_rock.jpg` (`512×512` seamless) — Obsidiana negra indestructible con brillos duros.
- [x] `volcano_soft.jpg` (`512×512` seamless) — Ceniza volcánica gris-marrón blanda.
- [x] `volcano_hard.jpg` (`512×512` seamless) — Piedra volcánica compacta/ladrillo de templo oscuro.

**Islas Espuma (`seafoam_islands`):**
- [x] `seafoam_soil.jpg` (`512×512` seamless) — Roca glaciar azul-turquesa helada con vetas claras.
- [x] `seafoam_crust.png` (`1024×100` horizontal seamless) — Capa gruesa de nieve blanca con reflejos celestes y carámbanos pequeños.
- [x] `seafoam_rock.jpg` (`512×512` seamless) — Roca ártica azul marino indestructible.
- [x] `seafoam_soft.jpg` (`512×512` seamless) — Nieve blanda compactada blanco-azulada.
- [x] `seafoam_hard.jpg` (`512×512` seamless) — Piedra congelada azul grisácea.

**Torre Lavanda (`lavender_tower`):**
- [x] `lavender_soil.jpg` (`512×512` seamless) — Tierra/piedra espectral morado oscuro con destellos violetas.
- [x] `lavender_crust.png` (`1024×108` horizontal seamless) — Musgo fantasmal turquesa-verde oscuro con briznas misteriosas.
- [x] `lavender_rock.jpg` (`512×512` seamless) — Roca de cripta casi negra con reflejos lilas indestructibles.
- [x] `lavender_soft.jpg` (`512×512` seamless) — Tierra blanda de cementerio gris-lavanda.
- [x] `lavender_hard.jpg` (`512×512` seamless) — Ladrillos antiguos de cripta morado-gris.

**Materiales compartidos (todos los biomas):**
- [ ] `wood_bridge.png` (`512×512` seamless) — Tablones de madera de puente cartoon con vetas y clavos.
- [ ] `glacier_ice.png` (`512×512` seamless) — Hielo cristalino celeste brillante y resbaladizo con reflejos diagonales.

### 4B. Fósiles enterrados en el subsuelo — `public/sprites/terrain/fossils/`
- **Resolución:** `256×256`, PNG transparente. Estilo fósil antiguo en tonos crema/piedra para estampar semitransparentes dentro de la tierra.

- [ ] `fossil_helix.png` — **Fósil Hélix** (concha en espiral estilo Omanyte).
- [ ] `fossil_bone.png` — **Hueso fósil** (hueso cartoon estilo Cubone).
- [ ] `fossil_pokeball.png` — **Pokéball antigua enterrada** (desgastada/oxidada).
- [ ] `fossil_amber.png` — **Ámbar Viejo** (cristal de ámbar dorado translúcido con grietas).

### 4C. Zonas elementales sobre el terreno — `public/sprites/zones/`
- **Resolución:** `256×128` (zonas planas en suelo) o `256×256` (nubes/arbustos/campos), PNG transparente, vista lateral 2D.

- [ ] `zone_fire.png` (`256×128`) — **Incendio:** fila de llamas naranjas y amarillas ardiendo sobre el suelo.
- [ ] `zone_smoke.png` (`256×256`) — **Humo:** nube densa y esponjosa de humo gris oscuro cartoon.
- [ ] `zone_steam.png` (`256×256`) — **Vapor:** nube esponjosa de vapor blanco-celeste brillante.
- [ ] `zone_toxic.png` (`256×128`) — **Lodo Tóxico:** charco viscoso morado fosforescente con burbujas explotando.
- [ ] `zone_water.png` (`256×128`) — **Charco de Agua:** charco azul celeste brillante con ondas suaves.
- [ ] `zone_ice.png` (`256×128`) — **Placa de Hielo:** placa plana de hielo celeste brillante con destellos.
- [ ] `zone_bush_small.png` (`256×160`) — **Brote de Arbusto (turno 1):** brote verde pequeño con hojitas recién salidas.
- [ ] `zone_bush_grown.png` (`256×192`) — **Arbusto Frondoso (turno 2+):** arbusto tupido verde vivo que sirve de cobertura.
- [ ] `zone_psychic.png` (`256×256`) — **Campo Psíquico:** aura circular rosa/magenta translúcida con anillos místicos.
- [ ] `zone_mud.png` (`256×128`) — **Barro Pegajoso:** charco espeso de barro marrón con salpicaduras y burbujas lentas.
- [ ] `zone_cursed.png` (`256×160`) — **Zona Maldita:** niebla espectral morado oscuro con volutas fantasmales (aparece donde muere un gusano).

---

## Prioridad 5 — Fondos Parallax por Bioma, Agua/Lava y Clima

### 5A. Fondos por Bioma — `public/sprites/backgrounds/<bioma>/`
Para cada uno de los **4 biomas** se necesitan 4 piezas:
- `sky.png` — **`1920×1080`** (16:9), cielo completo ilustrado con su astro/ambiente (sin terreno en primer plano).
- `hills_far.png` — **`2048×512`**, PNG transparente arriba, **repetible en horizontal (seamless X)** — siluetas/montañas lejanas.
- `hills_mid.png` — **`2048×512`**, PNG transparente arriba, **repetible en horizontal (seamless X)** — colinas/elementos cercanos con más detalle.
- `ambient.png` — **`64×64`**, PNG transparente — partícula flotante ambiental del bioma.

**Pradera Kanto (`kanto_meadow/`):**
- [ ] `kanto_meadow/sky.png` — Cielo azul luminoso con nubes esponjosas cartoon y sol brillante arriba a la derecha.
- [ ] `kanto_meadow/hills_far.png` — Montañas suaves azules/verdes lejanas estilo Kanto (seamless X).
- [ ] `kanto_meadow/hills_mid.png` — Colinas verdes redondeadas con arbolitos y arbustos (seamless X).
- [ ] `kanto_meadow/ambient.png` — Hoja verde fresca flotando.

**Volcán Canela (`cinnabar_volcano/`):**
- [ ] `cinnabar_volcano/sky.png` — Cielo volcánico dramático rojo-oscuro a naranja fuego con humo lejano y resplandor cálido abajo.
- [ ] `cinnabar_volcano/hills_far.png` — Siluetas de picos volcánicos humeantes en rojo oscuro/marrón (seamless X).
- [ ] `cinnabar_volcano/hills_mid.png` — Riscos de basalto y grietas con ríos de lava lejanos (seamless X).
- [ ] `cinnabar_volcano/ambient.png` — Brasa incandescente naranja-amarilla.

**Islas Espuma (`seafoam_islands/`):**
- [ ] `seafoam_islands/sky.png` — Cielo nocturno ártico azul profundo con aurora boreal turquesa y violeta brillante.
- [ ] `seafoam_islands/hills_far.png` — Icebergs y montañas nevadas azules lejanas (seamless X).
- [ ] `seafoam_islands/hills_mid.png` — Glaciares cristalinos y colinas nevadas cercanas (seamless X).
- [ ] `seafoam_islands/ambient.png` — Copo de nieve estilizado blanco-celeste.

**Torre Lavanda (`lavender_tower/`):**
- [ ] `lavender_tower/sky.png` — Cielo nocturno violeta oscuro con luna llena enorme y nubes fantasmales.
- [ ] `lavender_tower/hills_far.png` — Silueta de montañas sombrías y torres lejanas en púrpura oscuro (seamless X).
- [ ] `lavender_tower/hills_mid.png` — Colinas tétricas con árboles retorcidos y siluetas de lápidas/rejas cartoon (seamless X).
- [ ] `lavender_tower/ambient.png` — Fuego fatuo espectral violeta-turquesa.

### 5B. Superficie de Agua / Lava / Niebla (opcional) — `public/sprites/backgrounds/`
- **Resolución:** `512×128`, PNG transparente arriba, **seamless en horizontal (X)** para animar olas en la parte inferior del mapa.
- [ ] `fluid_water.png` — Olas de agua azul brillante con espuma blanca (Pradera Kanto).
- [ ] `fluid_lava.png` — Superficie de lava burbujeante rojo-naranja-amarilla (Volcán Canela).
- [ ] `fluid_ice_water.png` — Agua ártica helada azul intenso con espuma/hielitos (Islas Espuma).
- [ ] `fluid_mist.png` — Niebla tóxica/espectral morada y fucsia ondulante (Torre Lavanda).

### 5C. Iconos de Clima (HUD) — `public/sprites/weather/`
- **Resolución:** `128×128`, PNG transparente. *(Reemplazan emojis `⛅🌧️☀️🌫️🌪️❄️💨` en el HUD).*
- [ ] `clear.png` — Despejado (sol con pequeña nube blanca)
- [ ] `rain.png` — Lluvia (nube azul oscura con gotas cayendo)
- [ ] `sun.png` — Día Soleado (sol radiante dorado-naranja)
- [ ] `fog.png` — Niebla Densa (nubes brumosas violetas/grises)
- [ ] `sandstorm.png` — Tormenta de Arena (remolino de arena ocre/dorado)
- [ ] `hail.png` — Granizo (nube helada con cristales/bolas de hielo)
- [ ] `gale.png` — Vendaval (espirales/ráfagas de viento turquesa-blanco)

---

## Prioridad 6 — Partículas, VFX e Interfaz (UI / Branding)

### 6A. Partículas y Efectos — `public/sprites/fx/`
- **Resolución:** `128×128` o `256×256`, PNG transparente.
- [ ] `star_bounce.png` (`128×128`) — **Estrella de rebote:** estrella dorada cartoon con contorno negro (cuando un gusano rebota).
- [ ] `explosion_puff.png` (`256×256`) — **Nube de explosión:** fogonazo cómic naranja-amarillo-blanco (para mezclar en explosiones).
- [ ] `smoke_puff.png` (`128×128`) — **Nube de humo/polvo:** nube blanca/gris neutra (para humo de explosiones y derrapes).
- [ ] `teleport_spark.png` (`128×128`) — **Destello de teletransporte:** estrella de 4 puntas psíquica rosa y cian.
- [ ] `splash_water.png` (`128×128`) — **Salpicadura de agua:** gota/chorro cartoon celeste.
- [ ] `splash_lava.png` (`128×128`) — **Salpicadura de lava:** gota incandescente naranja-amarilla.

### 6B. Branding e Interfaz — `public/sprites/ui/`
- [ ] `logo.png` (`1024×384`, transparente) — **Logo oficial "POKÉWORMS":** tipografía cómic gruesa 2D con contorno negro pesado, `"POKÉ"` en amarillo dorado brillante, `"WORMS"` en rojo-rosa explosivo, con un guiño visual (una Pokéball explosiva o mecha encendida).
- [ ] `app_icon.png` (`512×512`) — **Icono de app / Favicon:** Pokéball estilo cómic con mecha o silueta de Poké-Worm, legible incluso a `32×32 px`.

### 6C. Iconos de Tipos Elementales (10) — `public/sprites/types/`
- **Resolución:** `128×128`, PNG transparente, estilo emblema/medallón cartoon nítido.
- [ ] `fire.png` (Fuego · naranja)
- [ ] `water.png` (Agua · azul)
- [ ] `grass.png` (Planta · verde)
- [ ] `electric.png` (Eléctrico · amarillo)
- [ ] `ghost.png` (Fantasma · violeta)
- [ ] `normal.png` (Normal · gris plateado)
- [ ] `fighting.png` (Lucha · rojo)
- [ ] `psychic.png` (Psíquico · rosa)
- [ ] `rock.png` (Roca · marrón ocre)
- [ ] `dragon.png` (Dragón · índigo)

### 6D. Iconos de Roles (6) — `public/sprites/roles/`
- **Resolución:** `128×128`, PNG transparente. *(Reemplazan los emojis `🛡️⚡🎯🥊🌿🔥` en el selector de equipo y HUD).*
- [ ] `tank.png` — Tanque (escudo blindado)
- [ ] `agile.png` — Ágil (rayo/alas veloces)
- [ ] `artillery.png` — Artillero (diana/mira táctica)
- [ ] `brawler.png` — Bruto (guante de boxeo rojo)
- [ ] `support.png` — Soporte (hoja/cruz curativa verde)
- [ ] `hybrid.png` — Híbrido (estrella/llama equilibrada naranja)

---

## Cambios de Código Necesarios al Implementar (para hacer cuando tengas las imágenes)

- [ ] **Gusanos HD:** Subir `BAKED_SPRITE_SIZE` de `128` a `256` o `512` en [SpriteLoader.ts](src/renderer/SpriteLoader.ts) (si no, los PNG de 512×512 se seguirían reduciendo a 128×128).
- [x] **AssetLoader genérico:** Cargador lazy con fallback automático al dibujo actual de Canvas en [AssetLoader.ts](src/renderer/AssetLoader.ts).
- [x] **Armas y Proyectiles:** Conectados `public/sprites/weapons/held/` y `public/sprites/projectiles/` con animaciones de carga/retroceso en [WeaponRenderer.ts](src/renderer/WeaponRenderer.ts) y `public/sprites/weapons/icons/` en [WeaponArsenal.tsx](src/ui/WeaponArsenal.tsx) y [GameHUD.tsx](src/ui/GameHUD.tsx).
- [x] **Cajas, Items y Extras:** Conectados `crates/` y `items/` en [CanvasRenderer.ts](src/renderer/CanvasRenderer.ts), [WormRenderer.ts](src/renderer/WormRenderer.ts), [GameHUD.tsx](src/ui/GameHUD.tsx), [MatchSetup.tsx](src/ui/MatchSetup.tsx) y [OnlineHub.tsx](src/ui/OnlineHub.tsx).
- [x] **Terreno:** Integradas texturas tileables (suelo, roca, blando, duro) y cortezas de los 4 biomas en [TerrainVisuals.ts](src/renderer/TerrainVisuals.ts) (incluyendo cráteres, quemaduras y trozos que caen).
- [ ] **UI y Logo:** Integrar `logo.png` en [MainMenu.tsx](src/ui/MainMenu.tsx), iconos de clima/tipos/roles en HUD y Pokédex, y `app_icon.png` en [index.html](index.html).
