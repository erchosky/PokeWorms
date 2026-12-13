# Modo Historia · «El Juego de Gloomworm»

La campaña tiene 20 capítulos en cuatro arcos. El juego de Gloomworm abarca los capítulos 1–5, el Coleccionista los 6–10, la Arquitecta los 11–15 y el Gran Plató los 16–20. Consulta el [estado de la construcción](#estado-de-la-construcción).

---

## 1. La regla de oro

> **El online es justo. La historia es una trampa.**

Si una idea hace la partida más justa, va al online. Si es una trampa de Gloomworm, va a la historia. Así los dos modos nunca se parecen.

| | Online / partida rápida | Historia |
|---|---|---|
| Mapa | Generado por semilla | Hecho a mano para cada nivel, con jaulas, efigies, brotes y meta |
| Bandos | Simétricos | Desiguales: empiezas solo, rescatas aliados, te enfrentas a jefes |
| Objetivo | Eliminar al rival | Rescatar, romper, llegar, sobrevivir, cortar la curación del jefe |
| Reglas | Fijas | Gloomworm las cambia a mitad de partida (agua, viento, minas) |
| Gloomworm | Narra | Habla, se burla, hace trampas y reacciona a lo que haces |
| Presentación | HUD normal | Tarjeta de reglas, rastreador de objetivo, barra de jefe |
| Después | Experiencia | Mapa con desvíos, el equipo conserva la vida, reclutas, estrellas, fichas |

## 2. Premisa

Despiertas encerrado en el tablero de Gloomworm, el gusano planta de la bandana roja que ya narra cada partida. Cada bioma es una **sala** de su juego, con una regla propia. Cada sala la custodia un **guardián**. Al vencerlo descubres que también era un prisionero y **se une a tu equipo**.

Arco de Gloomworm, para que la historia avance aunque los niveles sean cortos:

| Capítulo | Sala | Tono de Gloomworm |
|---|---|---|
| 1 | Pradera Kanto | Se burla. Eres un juguete nuevo. |
| 2 | Islas Espuma | Le intrigas. Empieza a apostar contra ti. |
| 3 | Volcán Canela | Se irrita y hace trampas más descaradas. |
| 4 | Torre Lavanda | Se le escapa la verdad: los guardianes eran prisioneros. |
| 5 | Ruinas Viridian | Desesperado. Tus reclutas pelean a tu lado. |
| 6 | Cueva Celeste | Cara a cara. (Cierre, pendiente de diseño fino.) |

## 3. Cómo se juega una sesión

1. **Menú → Historia → mapa del capítulo.** Ves el camino, las bifurcaciones, tu equipo con su vida y las estrellas.
2. **Tarjeta de reglas.** Dos frases de Gloomworm, objetivos, estrellas y sus **apuestas** opcionales. Se puede saltar.
3. **Partida.** El objetivo siempre está a la vista. En algún momento **Gloomworm cambia las reglas**.
4. **Resultado.** Estrellas, fichas y recompensa. Vuelves al mapa y eliges camino.
5. **Derrota.** Reintento inmediato con el mismo estado de entrada. Tras dos fallos se ofrece una pista y un **modo relajado**, siempre opcionales.

El modo historia nunca se abre solo, nunca obliga a jugar el tutorial y se puede abandonar en cualquier momento desde la pausa.

## 4. Sistemas comunes

### Equipo y vida persistente

- La vida de cada gusano **se mantiene entre niveles** del mismo capítulo.
- Un gusano caído **no muere para siempre**: entra en el siguiente nivel **herido** (35 % de vida).
- Al empezar un capítulo todo el equipo empieza sano.
- Los rescatados y los guardianes vencidos se unen al equipo.

Esto convierte el desvío fácil (curación) en una decisión real.

### Mapa con desvíos

Cada capítulo tiene esta forma:

```
X-1 → X-2 → ┬ X-3A  Difícil · recompensa fuerte (objeto o recluta)
            └ X-3B  Fácil · cura al equipo
→ X-4 → X-5 JEFE
```

### Estrellas (3 por nivel)

1. Completar el nivel.
2. Una condición del propio nivel, como rescatar a tiempo o ahogar a dos enemigos.
3. Un reto extra.

Las estrellas se guardan como **récord por nivel** y se suman en el mapa.

### Apuestas de Gloomworm

Modificadores opcionales que se aceptan en la tarjeta de reglas. Cada una da **fichas de Gloomworm**, que se convierten en experiencia de entrenador al ganar.

| Apuesta | Efecto | Fichas |
|---|---|---|
| Coraza gruesa | Enemigos +30 % de vida | +1 |
| Viento loco | Viento fuerte y aleatorio en cada turno | +1 |
| Uno menos | Empiezas con un gusano menos (si tienes más de uno libre) | +2 |

Las fichas solo se cobran al ganar. Nunca hacen falta para avanzar.

### Fallo y reintento

- **Reintentar** vuelve a cargar el nivel con la vida que tenía el equipo al entrar.
- Tras **2 derrotas seguidas** en un nivel aparecen:
  - **Pista de Gloomworm**: una frase burlona con el truco del nivel.
  - **Modo relajado**: enemigos con un 25 % menos de vida. La tercera estrella no se puede conseguir en ese intento.

### Giros de Gloomworm

Catálogo de trucos que los niveles combinan:

- **Agua que sube**: X píxeles por ronda, desde una ronda concreta.
- **Golpe de viento**: viento fijado, invertido o aleatorio cada turno.
- **Minas de regalo**: minas que caen junto a tus gusanos.
- **Lluvia de cajas**: botiquines o trampas sobre puntos marcados.
- **Cambio de clima** forzado.
- **Fases de jefe**: coraza, reubicación, brotes que lo curan, furia.

Cada giro se anuncia con una frase de Gloomworm y un cartel. Nunca castiga sin avisar al menos un turno antes, salvo el primer susto de cada capítulo.

### Elementos de escenario

| Elemento | Qué hace | Cómo se rompe |
|---|---|---|
| Jaula | Retiene a un aliado: no juega, no recibe daño, pero se ahoga si el agua lo cubre | Explosión o Cola Férrea cerca |
| Efigie de Gloomworm | Blanco de puzle | Explosión |
| Brote del guardián | Cura al jefe en cada ronda mientras siga en pie | Explosión |
| Bandera de salida | Meta a la que llegar | Se alcanza con un gusano |

---

## 5. Capítulo 1 · Pradera Kanto · «Despertar»

**Regla de la sala:** jaulas y agua. Es el capítulo que enseña que la historia no es "matar a todos".
**Elenco:** empiezas con **Charizorm** (Fuego). **Blastworm** (Agua) y **Venuworm** (Planta) están enjaulados.

### 1-1 · Despertar

Despiertas solo en la colina. Tus dos compañeros cuelgan en jaulas sobre la pradera. Dos secuaces vigilan.

- **Objetivo:** rompe las 2 jaulas y vence a los secuaces.
- **Lo que enseña:** las jaulas se rompen a explosiones y el aliado liberado juega al momento.
- **Giro:** ninguno. Gloomworm solo observa: *«Oh, se ha despertado uno.»*
- ★ Completar · ★ Liberar a los dos antes de la ronda 4 · ★ Que nadie baje de 50 PV

### 1-2 · La caja dorada

Valle en V. En el fondo hay una caja dorada con una Súper Pokéball. Los enemigos están más cerca.

- **Objetivo:** vence al equipo rival (3).
- **Decisión:** bajar a por la caja te deja expuesto en el fondo del valle.
- **Giro (ronda 3):** Gloomworm fija un viento fuerte en tu contra. *«Uy. Se me resbaló el dedo.»*
- ★ Completar · ★ Coger la caja dorada · ★ Ganar en 8 rondas o menos

### 1-3A · Al filo del agua (difícil)

Dos prisioneros (**Pikaworm** y **Jigglyworm**) en jaulas sobre cornisas bajas. El agua sube **desde la ronda 1**. Tres guardias en las alturas.

- **Objetivo:** libera a los prisioneros y vence a los guardias.
- **Presión:** cada ronda el agua se acerca a las jaulas. Si cubre una, ese prisionero se ahoga.
- **Derrota:** se ahogan los dos o cae tu equipo.
- **Recompensa:** los rescatados se unen al equipo para el resto del capítulo.
- ★ Completar · ★ Rescatar a los dos · ★ Rescatarlos antes de la ronda 3

### 1-3B · El manantial (fácil)

Sin enemigos. Cuatro efigies de Gloomworm repartidas por un claro con un saliente de roca. Munición contada: **5 disparos**.

- **Objetivo:** rompe las 4 efigies.
- **Giro (tras romper 2):** *«Demasiado fácil.»* El viento sube.
- **Derrota:** te quedas sin disparos con efigies en pie.
- **Recompensa:** el manantial cura al equipo entero y levanta a los heridos.
- ★ Completar · ★ Usar 4 disparos o menos · ★ Romper dos efigies con un solo disparo

### 1-4 · ¿Creíais que el agua no subía?

Combate contra tres rivales en un mapa con un centro bajo y dos alturas.

- **Objetivo:** vence al equipo rival.
- **Giro (ronda 3):** *«¿Creíais que el agua no subía?»* El agua sube 30 px por ronda. El centro se inunda y hay que pelear por las alturas.
- ★ Completar · ★ Ahogar a 2 enemigos · ★ No perder a nadie

### 1-5 · Jefe: el Guardián de la Pradera

**Torterworm** (Planta), con 320 PV, sobre una meseta con escoltas.

| Fase | Vida | Qué pasa | Qué tiene que hacer el jugador |
|---|---|---|---|
| 1 · Coraza de hojas | 100–66 % | Solo le hacen daño los ataques **súper eficaces**. El resto rebota con «¡La coraza lo bloquea!» | Usar Fuego y los tipos que vencen a Planta |
| 2 · Raíces | 66–33 % | Se entierra, reaparece en la otra colina y brotan **2 brotes** que le curan 15 PV por ronda | Elegir entre pegar al jefe o cortar la curación |
| 3 · Furia de Gloomworm | < 33 % | *«Basta de jardinería.»* Caen minas junto a tu equipo y el agua empieza a subir | Rematar bajo presión |

- **Recompensa:** Torterworm se une al equipo (capítulo 2). Gloomworm se enfada por primera vez: *«…Interesante. Odio lo interesante.»*
- ★ Completar · ★ Que el guardián se cure menos de 30 PV en total · ★ No perder a nadie

---

## 6. Capítulo 2 · Islas Espuma · «La marea»

**Regla de la sala:** la **marea** sube y baja 40 px cada ronda, con un patrón visible en el HUD. El viento es fuerte.
**Gloomworm:** le intrigas. Empieza a apostar contra ti en voz alta.

| Nivel | Idea | Giro | Estrellas 2 y 3 |
|---|---|---|---|
| 2-1 Bajamar | Con marea baja se abren cuevas con botiquines bajo las islas | En la ronda 3 la marea vuelve antes de lo anunciado | Coger los 2 botiquines · Ganar sin pisar el agua |
| 2-2 El faro | **Defiende** el faro (150 PV) durante 6 rondas. Los enemigos lo atacan a él | A la ronda 4 llega una segunda oleada por mar | Faro por encima del 50 % · Ninguna baja |
| 2-3A Témpanos (difícil) | Placas de hielo que se agrietan y se hunden al recibir golpes. Llega a la isla lejana con todo el equipo | El viento cambia de lado cada ronda | Nadie se ahoga · En 6 rondas o menos. **Recompensa:** Globo |
| 2-3B Pesca (fácil) | Saca 3 cajas del agua con Látigo Cepa antes de que la marea se las lleve | — | 3 cajas · Sin caerte al agua. **Recompensa:** curación y munición |
| 2-4 Vendaval | El viento es 100 y alterna de lado. Se anuncia **un turno antes** | En la ronda 4 el anuncio miente una vez (*«Ups»*) | Ganar con 3 impactos a favor de viento · En 10 rondas |

**Jefe 2-5 · La Serpiente de la Marea (Gyaraworm)**

1. Vive bajo el agua y emerge en una de tres islas cada ronda, avisando con burbujas. Solo se le puede golpear cuando está fuera.
2. Crea remolinos que arrastran a los gusanos hacia el agua.
3. Tsunami: una subida grande de marea. Hay que acabarlo desde las alturas.

**Recluta:** Gyaraworm.

## 7. Capítulo 3 · Volcán Canela · «Erupción»

**Regla de la sala:** **erupciones telegrafiadas**. Unas grietas brillan una ronda antes de explotar. El suelo de abajo es lava.
**Gloomworm:** irritado. Confisca armas y cambia la lava de sitio.

| Nivel | Idea | Giro | Estrellas 2 y 3 |
|---|---|---|---|
| 3-1 Grietas | Aprender a leer las grietas y atraer a los enemigos hacia ellas | Una grieta aparece bajo tu propio gusano | 2 enemigos caídos por erupción · Nadie quemado |
| 3-2 Ladera arriba | La lava sube rápido. Llega a la cima con al menos 2 gusanos mientras te cortan el paso | A media subida se derrumba el camino fácil | 3 gusanos en la cima · En 7 rondas |
| 3-3A Sin fuego (difícil) | Gloomworm te **confisca las armas de Fuego**. Los rivales son de Fuego | Devuelve un arma, pero a ellos | Ganar sin armas de Fuego recuperadas · Ninguna baja. **Recompensa:** Vidasfera |
| 3-3B Fuente termal (fácil) | Puzle de llegar a las termas cavando y con vigas | — | Sin daño · Con 2 vigas o menos. **Recompensa:** curación |
| 3-4 La forja | Rompe 3 fuelles mientras peleas. Cada ronda con fuelles en pie acerca una gran erupción | Si llega a cero, la forja estalla y reparte daño a todos | Romper los fuelles antes de la ronda 5 · Ganar con la forja intacta |

**Jefe 3-5 · El Herrero de Magma (Incineworm)**

1. Armadura de magma: solo el Agua la agrieta. Cuando se rompe, recibe daño normal.
2. Lluvia de erupciones sobre las grietas marcadas.
3. El suelo se vuelve lava de fuera hacia dentro, a pedazos.

**Recluta:** Incineworm.

## 8. Capítulo 4 · Torre Lavanda · «Oscuridad»

**Regla de la sala:** **visibilidad limitada**. Solo ves alrededor de tus gusanos y de las velas encendidas. Los enemigos aparecen al atacar o al quedar iluminados.
**Gloomworm:** se le escapa la verdad. Los guardianes eran prisioneros, y tú también.

| Nivel | Idea | Giro | Estrellas 2 y 3 |
|---|---|---|---|
| 4-1 Velas | Enciende 3 velas con Fuego para revelar el mapa | Gloomworm sopla una vela a mitad de partida | 3 velas antes de la ronda 4 · Ninguna baja |
| 4-2 Pisos | Torre vertical. Se pelea piso a piso y cada 2 rondas cae un suelo | El suelo que cae es el tuyo | Ganar desde el piso alto · En 9 rondas |
| 4-3A Cazafantasmas (difícil) | Fantasmas invisibles. Los ataques Psíquicos los revelan | Se clonan una vez | Revelarlos a todos · Sin daño de sorpresa. **Recompensa:** Chaleco Asalto |
| 4-3B Capilla (fácil) | Toca las campanas (efigies) en el orden de una melodía | — | Sin fallar el orden · Con 4 disparos. **Recompensa:** curación y una pieza de historia |
| 4-4 Sala de espejos | Gloomworm crea **copias de tu equipo** como enemigos | Las copias cambian de sitio con los originales | Ganar sin herir a un aliado · Ninguna baja |

**Jefe 4-5 · El Doble (Gengworm)**

1. Tres clones y uno real, que es el único que proyecta sombra. Un clon golpeado explota sobre lo que tenga cerca.
2. Intercambia su posición con la de tus gusanos.
3. Apagón total salvo destellos de rayo.

**Recluta:** Gengworm.

## 9. Capítulo 5 · Ruinas Viridian · «Mecanismos»

**Regla de la sala:** **palancas y puentes**. Golpear una palanca abre o cierra puentes y puertas. Los techos se derrumban.
**Gloomworm:** desesperado. Tus cuatro guardianes reclutados pelean contigo.

| Nivel | Idea | Giro | Estrellas 2 y 3 |
|---|---|---|---|
| 5-1 Palancas | Acciona palancas para tender puentes hasta los enemigos | Una palanca está trucada y abre una trampa | Ganar con los 3 puentes · Ninguna caída |
| 5-2 Ladrón de armas | Cada 2 rondas Gloomworm **roba tu arma más usada**. Se recupera en cajas | Te roba la que más necesitas para el jefe del nivel | Recuperar 2 armas · Ganar en 10 rondas |
| 5-3A Derrumbe (difícil) | Cada ronda cae parte del techo en zonas marcadas | Cae el techo entero en la ronda 6 | Ganar antes de la ronda 6 · Ninguna baja. **Recompensa:** Pañuelo Elección |
| 5-3B Archivo (fácil) | Puzle tranquilo y el pasado de Gloomworm | — | Leer los 3 murales · Sin daño. **Recompensa:** curación |
| 5-4 Todos contra ti | Batalla grande: tus reclutas contra los secuaces de todas las salas | Gloomworm cambia de bando a un secuaz… a tu favor | Ningún recluta caído · Ganar con un combo elemental |

**Jefe 5-5 · El Coloso (Tyranworm)**

1. Cava túneles y sale bajo tus gusanos, avisando con temblores.
2. Derrumba el techo del escenario.
3. La arena se parte en islas.

**Final del capítulo:** Gloomworm huye a la Cueva Celeste. Arranca el capítulo 6.

## 10. Capítulo 6 · Cueva Celeste · «Fin del juego»

**Regla de la sala:** todas las reglas anteriores resuenan, y llegan dos nuevas: **portales de cristal** y **bombas con cuenta atrás**.
**Gloomworm:** juega en casa. Al vencerle, el tablero **no se rompe**: no era el dueño.

| Nivel | Idea | Estrellas 2 y 3 |
|---|---|---|
| 6-1 Ecos | Marea + viento anunciado a la vez; dos botiquines y dos cajas trampa idénticas | Ahogar a 1 · Ninguna baja |
| 6-2 Cristales | Llegar a la salida alta solo por portales; al llegar el primero, se agrieta el islote central | Todo el equipo llega · En 7 rondas |
| 6-3A Bombas de relojería (difícil) | Bombas con número que estallan en cadena; úsalas contra los artificieros. **Recompensa:** Casco Dentado | 1 KO con bomba · Ninguna baja |
| 6-3B Lago subterráneo (fácil) | Islotes, portales y tres cajas (una trampa) con el agua subiendo. **Recompensa:** curación | Todas las cajas buenas · En 4 rondas |
| 6-4 El trono vacío | **Controlar una zona** tres rondas mientras llegan refuerzos | Ninguna baja · En 8 rondas |

**Jefe 6-5 · Gloomworm.** Coraza de mugre que solo quema el Fuego → apagón y saltos entre cristales con sus leales → gas tóxico y sus dos últimas bombas. **Final:** «No era el dueño. Es el Coleccionista. Llévame contigo». Se une al equipo y pasa a narrar a tu favor.

## 10b. Capítulo 7 · Pradera Marchita · «La huida»

**Regla de la sala:** **gas tóxico** que sube cada ronda y quita vida al final de la ronda a quien esté debajo (no ahoga: obliga a subir).
**Gloomworm:** ahora te guía. Mismo sarcasmo, nuevo objetivo.

| Nivel | Idea | Estrellas 2 y 3 |
|---|---|---|
| 7-1 El Notario | **Escolta** a un testigo débil hasta la salida; si cae, pierdes | Llega con 40 PV · El gas no toca a nadie |
| 7-2 Niebla tóxica | El valle se llena de gas; botiquines y trampas en el fondo | El gas no toca a nadie · En 9 rondas |
| 7-3A Asedio (difícil) | **Aguantar 6 rondas** en una colina contra tres oleadas por los dos lados. **Recompensa:** Banda Focus | Ninguna baja · Nadie baja de 30 PV |
| 7-3B Invernadero (fácil) | Puzle de efigies con 5 disparos mientras sube el gas. **Recompensa:** curación | 4 disparos · Doble rotura |
| 7-4 La colina marchita | El gas empuja a todos hacia la cima, que es la **zona** a controlar | El gas no toca a nadie · En 7 rondas |

**Jefe 7-5 · La Recaudadora (Togeworm).** Escudo que solo cede a la **Lucha**: hay que acercarse y pegarle con la Cola Férrea → gas y minas → se intercambia de sitio con tus gusanos con viento loco.

## 10c. Capítulo 8 · Islas a la Deriva · «El archipiélago»

**Regla de la sala:** **portales entre islas** sueltas y marea.

| Nivel | Idea | Estrellas 2 y 3 |
|---|---|---|
| 8-1 Saltos | Cadena de portales hasta la última isla con todo el equipo | Ninguna baja · En 6 rondas |
| 8-2 Contrabando | Recoger 3 cajas buenas entre 5 (2 trampas) con marea alta | Todas las buenas · Ninguna baja |
| 8-3A Tormenta (difícil) | Viento de 100 que miente, mareas de 80 y abordaje por el centro. **Recompensa:** Botas Pesadas | Ahogar a 2 · Ninguna baja |
| 8-3B Faro roto (fácil) | Campanas en islas distintas, en orden, con un portal de apoyo. **Recompensa:** curación | Sin desafinar · 5 disparos |
| 8-4 Bombas a la deriva | Bombas junto a los artilleros; una en tu isla para la ronda 6 | 2 KO con bombas · En 9 rondas |

**Jefe 8-5 · El Almirante (Greniworm).** Salta de isla en isla → siembra bombas (una en tu isla) → tsunami con viento loco.

## 10d. Capítulo 9 · Volcán Helado · «Fuego y hielo»

**Regla de la sala:** bombas, grietas y puentes de hielo sobre lava.

| Nivel | Idea | Estrellas 2 y 3 |
|---|---|---|
| 9-1 Campo minado | Seis bombas en cadena entre los dos bandos | 2 KO con bombas · Ninguna baja |
| 9-2 Rey del cráter | **Zona** en el fondo del cráter con grietas alrededor | Ninguna baja · En 7 rondas |
| 9-3A Escolta en llamas (difícil) | Llevar al Cartógrafo por puentes de hielo mientras sube la lava. **Recompensa:** Restos | Llega con 50 PV · En 7 rondas |
| 9-3B Forja fría (fácil) | Terrazas heladas unidas por portales hasta unas termas. **Recompensa:** curación | En 3 rondas · Sin herramientas |
| 9-4 Asedio volcánico | **Aguantar 6 rondas** en la cima con grietas que te siguen | Ninguna baja · 1 KO con erupción |

**Jefe 9-5 · Dragón de Escarcha (Dragoworm).** Escarcha que solo derrite el Fuego → vuela de pico en pico con grietas → bombas en el valle y lava.

## 10e. Capítulo 10 · Cumbre del Tablero · «El Coleccionista»

**Regla de la sala:** todas a la vez. La primera sala repite las **jaulas** del capítulo 1, a oscuras.

| Nivel | Idea | Estrellas 2 y 3 |
|---|---|---|
| 10-1 La galería | Tres aliados en jaulas, a oscuras, vigilados | Liberar en 3 rondas · Ninguna baja |
| 10-2 Todas las reglas | Marea + viento que miente + grietas | 1 KO con erupción · En 10 rondas |
| 10-3A La última oleada (difícil) | **Aguantar 7 rondas** contra cuatro oleadas y minas. **Recompensa:** Pañuelo Elección | Ninguna baja · Nadie baja de 25 PV |
| 10-3B El archivo secreto (fácil) | Tres documentos a oscuras unidos por portales: explican cómo romper el tablero. **Recompensa:** curación | En 3 rondas · Sin herramientas |
| 10-4 Rey del tablero | **Zona** 4 rondas con gas desde los bordes y dos bombas al lado | El gas no toca a nadie · 1 KO con bomba |

**Jefe final 10-5 · El Coleccionista (Mewtworm).** Vitrina psíquica que solo atraviesa el **Fantasma** (hay cajas de Bola Sombra en el campo) → apagón, copias de los guardianes y cambios de sitio → gas, bombas y viento loco. **Final:** el tablero se rompe y todas las salas quedan libres.

## 10f. Arco III · Los fragmentos (capítulos 11 a 15)

Al romperse el tablero, sus pedazos quedan flotando como **fragmentos** con reglas averiadas. **La Arquitecta**, que lo construyó, quiere recogerlos y montarlo otra vez. Gloomworm sigue de tu lado.

| Capítulo | Regla de la sala | Niveles | Jefe |
|---|---|---|---|
| 11 · Fragmento Ingrávido | **Ingravidez:** los gusanos pesan un 35–55 % (saltos y empujones enormes; los proyectiles no cambian) | Primer salto (islas flotantes) · Fuera del mapa (sácalos volando) · Viento solar *(difícil, Globo)* / Lluvia de estrellas *(fácil)* · Gravedad intermitente (zona; la gravedad cambia cada dos rondas) | **El Equilibrista:** salta entre islas flotantes; fase 2 casi sin peso, fase 3 gravedad aplastante y minas |
| 12 · Fragmento Glitch | **Glitch:** cada pocas rondas todos aparecen en un sitio al azar · **Ruleta:** tu arsenal son 3 armas al azar por ronda | Barajados · Ruleta · Pantallazo azul *(difícil, oscuridad + glitch cada ronda, Banda Focus)* / Depuración *(fácil)* · Partida guardada (aguantar 6) | **El Error:** solo el Fantasma le afecta al principio; glitch cada ronda con copias; ruleta y oscuridad |
| 13 · Fragmento Fortaleza | **Torretas** que marcan a tu gusano más cercano y disparan al final de la ronda · **Manantiales** que curan a quien esté dentro, de cualquier bando | Asalto (destruir torretas) · Fuego cruzado (disputar el manantial) · Muralla *(difícil, bombas, Casco Dentado)* / El patio *(fácil)* · Patio de armas (zona sobre el manantial) | **El Alcaide:** armadura que solo agrietan Lucha y Roca, manantial propio, torretas de reserva y cierre de emergencia con gas |
| 14 · Fragmento que se Deshace | **Erosión:** cada ronda se hunde una franja de cada borde y el mapa encoge | Bordes · Torre a la deriva (a oscuras, subir a la cima) · Colapso *(difícil, aguantar 6 con gas, Botas Pesadas)* / Último refugio *(fácil, velas)* · Isla menguante (zona) | **La Grieta:** erosión desde el principio, oscuridad e intercambios, glitch y gas al final |
| 15 · Taller de la Arquitecta | Todas las reglas del arco | Los planos (sin peso, torretas) · Piezas del tablero (ruleta) · Prueba de carga *(difícil, gravedad 150 %, Pañuelo Elección)* / Revisión *(fácil, campanas)* · El tablero se recompone (zona con gas y glitch) | **La Arquitecta:** andamiaje que solo oxidan Agua y Eléctrico; fase 2 sin peso, saltos, glitch y copias de los jefes del arco; fase 3 erosión, gas y ruleta |

## 10g. Arco IV · El Gran Plató (capítulos 16 a 20)

De vacaciones tras el capítulo 15, los gusanos famosos que rompieron el tablero reciben una invitación a un concurso de televisión. **La Presentadora** lo convierte en otra trampa. Gloomworm hace de comentarista en directo.

| Capítulo | Regla de la sala | Niveles | Jefe |
|---|---|---|---|
| 16 · Audiciones | **Aplausómetro:** se gana dando espectáculo (daño, súper eficaces ×1,6, KO +35, caídas al agua +55, combos +30; si te pegan, resta). El público regala cajas al llegar a ciertas cifras | Primera audición · Número de riesgo (caídas al agua) · El jurado exigente *(difícil, turnos de 20 s, Vidasfera)* / Ensayo general *(fácil)* · Votación del público (giro de guion: todos a 40 PV) | **El Jurado:** intocable hasta 150 de aplausómetro; después turnos exprés y minas, y veredicto con viento loco |
| 17 · La Gran Carrera | **Puntos de control numerados** que solo cuentan en orden · turnos cortos | Salida · Contrarreloj (marea, 6 rondas) · Carrera de obstáculos *(difícil, bombas y cámara-torreta, Botas Pesadas)* / Vuelta de calentamiento *(fácil)* · Relevos (**zona que se mueve** cada dos rondas) | **La Campeona:** salta entre islas; sprint de 15 s por turno; última vuelta con marea enorme y minas |
| 18 · Duelos | **Equipo limitado** a 1, 2 o 3 gusanos · giros que igualan la vida | Uno contra uno · Dos contra dos (todos a 50) · Duelo a ciegas *(difícil, 2 contra 3 a oscuras, Chaleco Asalto)* / Duelo de honor *(fácil, aplausómetro)* · Todo o nada (todos a 30 desde el principio) | **El Duelista:** 3 de los tuyos; duelo relámpago con intercambios y apagón final |
| 19 · Prime Time | **Focos móviles** (zona), **patrocinadores** (regalos por aplausos) y cámaras-torreta | Foco móvil · Patrocinadores · Directo sin red *(difícil, aguantar 6 a 40 PV, Casco Dentado)* / Pausa publicitaria *(fácil, cajas con trampa)* · Cambio de plano (glitch cada tres rondas) | **La Estrella:** intocable hasta 180 de aplausómetro; salta de foco en foco con cámaras; humo tóxico y ruleta |
| 20 · La Gran Final | Todas las reglas del plató | Repesca (jaulas) · Prueba de eliminación (carrera entre bombas) · Prueba de resistencia *(difícil, 7 rondas a 15 s con erosión, Pañuelo Elección)* / Camerino *(fácil, campanas)* · Semifinal (3 contra 3 bajo un foco móvil) | **La Presentadora:** intocable hasta 200 de aplausómetro; gala con dobles de los jefes del arco, cámaras, turnos de 20 s y glitch; final de infarto con todos a 50 PV, erosión y ruleta |

Salvaguardas contra atascos: si ya no quedan rivales, el objetivo de aplausómetro se da por cumplido, y la «puerta de público» de una jefa se abre sola si caen todos sus acompañantes.

## 11. Lista contra la monotonía

Antes de dar por bueno un nivel:

- [ ] En los primeros 30 segundos hay una decisión real.
- [ ] El objetivo no es solo "elimina a todos", o lo es con una regla que lo cambia.
- [ ] Introduce **una** idea nueva o combina dos ya conocidas.
- [ ] Hay un giro anunciado por Gloomworm.
- [ ] Después de un nivel tenso viene un respiro, un puzle o una elección.
- [ ] Perder enseña algo y reintentar es instantáneo.
- [ ] Las tres estrellas piden jugar distinto, no solo mejor.
- [ ] A la distancia real de cámara se distinguen el objetivo, el giro y su resultado.

## 12. Arquitectura

- **Datos** (`src/data/story/`): capítulos, niveles, terreno hecho a mano, apariciones, elementos, objetivos, giros, estrellas, apuestas y frases.
- **Motor** (`src/engine/story/`): `StoryRuntime`, que vive dentro de `GameEngine` y solo existe si `MatchConfig.story` está definido.
  - Decide el final de partida, gestiona jaulas, efigies y brotes, aplica giros por ronda y fases del jefe, y cuenta estrellas a partir de eventos reales.
  - Es determinista: no usa el reloj ni `Math.random`.
  - El online no lo toca y la partida de historia no usa el guardado local de partida.
- **Interfaz** (`src/ui/story/`): mapa del capítulo, tarjeta de reglas, rastreador de objetivos, barra del jefe y pantalla de resultado con reintento.
- **Progreso** (`src/data/story/storyProgress.ts`): estrellas por nivel, desvío elegido, estado del equipo, fichas y derrotas seguidas, en `localStorage` versionado.
- **Render** (`src/renderer/canvas/storyProps.ts`): jaulas, efigies, brotes, bandera y la coraza del jefe, en Canvas 2D. Funciona igual con y sin WebGL.

## Estado de la construcción

| Parte | Estado |
|---|---|
| Documento de diseño (capítulos 1 a 20) | Hecho |
| Capítulo 1 (6 niveles con la bifurcación) | Jugable y probado en navegador (1-1 completo) |
| Capítulos 2 a 20 (114 niveles) | Construidos y compilados, **sin probar en partida** |
| Desbloqueo en orden, guardianes reclutados en el equipo de cada capítulo | Hecho |
| Mapa, tarjeta de reglas, apuestas, resultado y reintento | Hecho |

### Mecánicas nuevas de los capítulos 11 a 15

| Mecánica | Dónde aparece |
|---|---|
| Ingravidez y gravedad aplastante (solo para los gusanos, la puntería no cambia) | capítulo 11, 15-1, 15-3A, 15-3B, jefe 15 |
| Glitch: todos se teletransportan a un sitio al azar cada N rondas | capítulo 12, jefe 14, 15-4, jefe 15 |
| Ruleta de armas: 3 armas al azar por ronda más la Cola Férrea | 12-2, 12-4, jefe 12, 15-2, jefe 15 |
| Torretas que marcan y disparan al final de la ronda | capítulo 13, 15-1, 15-4, jefe 15 |
| Manantiales que curan a quien esté dentro (los dos bandos) | capítulo 13, 14-3B |
| Erosión: los bordes del mapa se hunden cada ronda | capítulo 14, jefe 15 |
| El tipo de ataque cuerpo a cuerpo y de Excavar ya cuenta contra armaduras | jefe 13 |

### Mecánicas nuevas de los capítulos 6 a 10

| Mecánica | Dónde aparece |
|---|---|
| Portales por parejas de color (los usan los dos bandos) | 6-2, 6-3B, capítulo 8, 9-3B, 10-3B |
| Bombas con cuenta atrás que estallan al recibir un golpe, en cadena | 6-3A, jefe 6, 8-4, jefe 8, 9-1, jefe 9, 10-4, jefe 10 |
| Gas tóxico que sube y daña al final de la ronda | capítulo 7, jefe 6, 10-4, jefe 10 |
| Zona que controlar al final de la ronda (resta si la ocupa el rival) | 6-4, 7-4, 9-2, 10-4 |
| Escolta de un protegido (si cae, pierdes) | 7-1, 9-3A |
| Cajas trampa idénticas a las buenas | 6-1, 6-3B, 7-2, 8-2 |
| Aguantar N rondas contra oleadas | 7-3A, 9-4, 10-3A |
| Jefe con escudo que solo cede a la Lucha (cuerpo a cuerpo) | jefe 7 |
| Jefe con escudo que solo cede al Fantasma | jefe 10 |

### Mecánicas del motor que usan los capítulos 2 a 5

| Mecánica | Dónde aparece |
|---|---|
| Marea alta/baja cada ronda, con aviso | 2-1, 2-2, 2-3A, jefe 2 |
| Viento anunciado una ronda antes (y que miente una vez) | 2-3A, 2-4 |
| Banderas / metas (una, varias o todo el equipo) | 2-2, 2-3A, 3-2, 3-3B, 5-3B |
| Refuerzos que llegan por oleadas (y nunca dejan la sala atascada) | 2-2, jefe 2, 4-3A, jefe 4, 5-4 |
| Cajas que recoger antes de que se las lleve el agua | 2-3B |
| Grietas, rocas y temblores marcados que estallan al final de la ronda | 3-1, jefe 3, 5-3A, jefe 5 |
| Derrumbes de terreno anunciados | 3-2, 4-2, 5-1, 5-3A, jefe 5 |
| Armas confiscadas / regaladas al rival | 3-3A |
| Cuenta atrás condicionada a que sigan en pie unos objetos (la forja) | 3-4 |
| Armadura que solo agrieta un tipo | jefe 3 |
| Oscuridad con luces suaves (tus gusanos, velas, disparos, destellos enemigos) | capítulo 4 |
| Velas que se encienden con Fuego (y Gloomworm sopla una) | 4-1 |
| Campanas en orden (fallar reinicia la melodía) | 4-3B |
| Sala de espejos: enemigos con la piel de tu equipo e intercambio de sitio | 4-4 |
| Jefe que intercambia su sitio con tus gusanos, sombras que explotan | jefe 4 |
| Palancas que tienden puentes (y una trampa) | 5-1 |
| Ladrón de armas: roba tu arma más usada y la esconde en una caja | 5-2 |
| Deserción: un secuaz se pasa a tu bando | 5-4 |
| Jefe que salta de isla en isla / cava bajo tus gusanos | jefes 2 y 5 |

### Diferencias con el diseño de arriba

- **2-2 El faro:** en vez de defender el faro, hay que subir a encenderlo; al hacerlo llega la oleada del mar (y llega igual en la ronda 6).
- **2-3B Pesca:** se recogen 3 cajas de rocas que la marea inunda, con Látigo Cepa y vigas.
- **Jefe 2:** los remolinos son una marea enloquecida y llegan dos rémoras; el tsunami es agua que sube rápido.
- **3-3B y 5-3B:** puzles de alcanzar metas con herramientas contadas y límite de rondas.
- **Jefe 4:** el auténtico brilla en la oscuridad; las Sombras son señuelos con poca vida que revientan al caer.
- **4-2 Pisos:** los suelos se hunden al final de las rondas 3, 5 y 7 (el primero, el tuyo).
- **Capítulo 5:** el equipo puede llevar hasta 6 gusanos (los 3 iniciales y los guardianes vencidos).
