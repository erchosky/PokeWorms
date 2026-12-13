/**
 * Gloomworm's lines for the chapter map, the chapter intros and the end-of-chapter teasers.
 */
/** Map lines for chapters 2–20 (villain in 2–6, bitter ex-employee ally in 7–15, TV commentator in 16–20). */
export const CHAPTER_LINES: Record<number, { start: string; branch: string; boss: string; finished: string; mid: string }> = {
  2: {
    start: 'Bienvenidos a mi parque acuático sin licencia de Costas. Mira el aviso de marea o acabas comiendo arena.',
    branch: 'Témpanos con vendaval por un Globo, o pesca jubilada pa curarte. Elige… si te da la neurona.',
    boss: 'Gyaraworm lleva seis años de trauma por ser Magikarp y salta de isla en isla. Apunta adonde va, no adonde estaba.',
    finished: 'Me has mangado hasta la Serpiente. Pasa al Volcán Canela, que ya verás la factura de calefacción.',
    mid: 'Aquí el viento sopla fuerte y el parte de la AEMET miente más que yo.',
  },
  3: {
    start: 'Mi volcán ilegal. Las grietas avisan una ronda antes de petar: las grietas no mienten, yo sí.',
    branch: 'Pelea sin Fuego por una Vidasfera, o balneario termal sin pasar por la Seguridad Social. Tú sabrás.',
    boss: 'El Herrero viene en modo Pressing Catch con armadura de magma. Guárdale la Hidrobomba, listo.',
    finished: 'Te llevas al luchador pirómano. En Torre Lavanda me han cortado la luz por impago, buena suerte a ciegas.',
    mid: 'Tres fuelles, una caldera sin ITV y cuenta atrás. Reviéntalos o salimos todos asados.',
  },
  4: {
    start: 'Me ha cortado la luz la eléctrica y ahora esto está lleno de okupas fantasma. Solo ves lo que alumbras.',
    branch: 'Cazar espectros a ciegas o tocar campanas de misa en la capilla. ¿Susto o catequesis?',
    boss: 'Gengworm el Okupa te espera: solo el auténtico brilla, las copias revientan en tu cara.',
    finished: 'Hasta el fantasma me hace un ERE y se va contigo. Me quedan las Ruinas Viridian y ya estoy de los nervios.',
    mid: 'En la sala de espejos te pegas contra tus clones. Por fin alguien igual de manco que tú.',
  },
  5: {
    start: 'Mis ruinas sin ITE: palancas trucadas, abismos y un carterista con mucho estilo. O sea, yo.',
    branch: 'Derrumbe a contrarreloj por botín, o el archivo con mis trapos sucios. ¿Miedo o salseo?',
    boss: 'Tyranworm excava túneles pa dejar esto como un descampao de polígono. Y luego… hablamos tú y yo.',
    finished: 'No me queda ni un becario en nómina. Sube a la Cueva Celeste, que nos vamos a pegar a mano abierta.',
    mid: 'Toda mi plantilla de las cinco salas en oleadas contra ti. ¡Respetad mi autoridad!',
  },
  6: {
    start: 'Mi cueva de cristal: aquí mezclo todas las trampas más portales y bombas con mecha. Se acabó el cachondeo.',
    branch: 'Bombas de relojería por un Casco Dentado, o un lago zen pa curarte. Decide antes de que explote algo.',
    boss: 'Por fin cara a cara, pringao. Mi coraza de mugre de Ruta 5 solo arde con Fuego. Ven si tienes huevos.',
    finished: 'Vale, confieso: yo era un falso autónomo del Coleccionista sin vacaciones ni Seguridad Social. ¡Me uno a ti, vamos a por ese cabrón!',
    mid: 'Mi trono está vacío: okúpalo tres rondas mientras mis últimos enchufaos intentan echarte.',
  },
  7: {
    start: 'Soy yo, Gloomworm, ahora en tu bando y con ganas de sindicato. La pradera apesta a gas tóxico: a por el Notario.',
    branch: 'Asedio de cobradores por una Banda Focus, o un invernadero pa curarse. Corre, que el tufo sube.',
    boss: 'La Recaudadora de Hacienda: sonrisa de anuncio y embargo en mano. Su escudo solo cede a Lucha (Cola Férrea).',
    finished: 'La Recaudadora dimite y se viene con nosotros. Rumbo a las islas a la deriva que dejó tiradas el Coleccionista.',
    mid: 'El gas nos empuja a todos a la cima de la colina. Quédate arriba y que traguen humo ellos.',
  },
  8: {
    start: 'Islas soltadas a la deriva con portales de chichinabo. Mi ex-jefe es más chapucero que yo, y ya es decir.',
    branch: 'Tormenta de contrabandistas por Botas Pesadas, o campanas de faro pa curarte. ¿Fardos o música?',
    boss: 'Greniworm el Almirante salta entre islas soltando bombas. Vigila las burbujas antes del tsunami.',
    finished: 'El Almirante arría la bandera y se apunta. Ahora al Volcán Helado… sí, congelado, cosas de nuevo rico.',
    mid: 'Bombas a la deriva pegadas a sus artilleros: un tiro listo y montas una mascletà.',
  },
  9: {
    start: 'El muy hortera ha congelado mi viejo volcán y lo ha llenado de minas. Menudo atentado estético.',
    branch: 'Escoltar al Cartógrafo sobre hielo por unos Restos, o termas heladas pa curarte el resfriado.',
    boss: 'Dragoworm de Escarcha: el de Correos Exprés con mala leche. Fuego pa la escarcha y Dragón pa rematar.',
    finished: 'El Dragón ficha por nuestra banda. Ya se ve la Cumbre del Tablero: hoy le pasamos la factura al Coleccionista.',
    mid: 'Seis rondas aguantando oleadas y grietas sobre el cráter. Quien sobreviva tiene barra libre.',
  },
  10: {
    start: 'La Cumbre del Tablero: nos tiene a los colegas en vitrinas PSA 10 como cartas especuladas. A romper cristales.',
    branch: 'Última oleada por Pañuelo Elección, o su archivo secreto con papeles de Panamá y cura gratis.',
    boss: 'Mewtworm, El Coleccionista: el criptobro calvo detrás de todo. Solo el Fantasma (Bola Sombra) parte su vitrina.',
    finished: '¡Tablero reventado en mil cachos! Mierda… ha salido La Arquitecta a recoger los trozos. Se jodió la siesta.',
    mid: 'Cuatro rondas okupando el centro del tablero entre gas y bombas. Que sude el jefe.',
  },
  11: {
    start: 'Los fragmentos del tablero flotan y no pesas ni un pimiento. Saltos de diez metros y hostiones que te mandan a Cuenca.',
    branch: 'Viento solar de Tarifa por un Globo, o lluvia de cajas gratis pa curarse sin estrés.',
    boss: 'Flygaworm el Equilibrista sigue picado por no tener Mega Evolución y toquetea la gravedad. Dale con Dragón.',
    finished: 'El Equilibrista se apunta a nuestra banda. Siguiente cacho: un fragmento más bugeado que la web del SEPE.',
    mid: 'Aquí sus becarios tocan el interruptor de gravedad cada dos rondas. Salta ligero, pelea pesado.',
  },
  12: {
    start: 'Este fragmento va peor que el Wi-Fi de Renfe: nos baraja al azar cada dos rondas. Mira dónde caes antes de tirar.',
    branch: 'Pantallazo azul por una Banda Focus, o depuración de bugs de chill pa curar al equipo.',
    boss: 'Mimiworm, El Error: código espagueti y celo del chino. Guarda las Bolas Sombra para atravesarlo.',
    finished: 'El Error se parchea solo y se une a la fiesta. Ahora toca asaltar el búnker-fortaleza de la Arquitecta.',
    mid: 'Aguanta seis rondas de lagazos y tragaperras para guardar partida. Y no toques el enchufe.',
  },
  13: {
    start: 'El búnker de la Arquitecta: torretas-radar de la DGT que te multan al final de la ronda. Sal de la marca roja.',
    branch: 'Asalto a la muralla por un Casco Dentado, o paseo por el patio con spa gratis.',
    boss: 'Snorworm el Alcaide: dice que es de hueso ancho, duerme junto al spa y su coraza solo cede a Lucha y Roca.',
    finished: 'El Alcaide tira las llaves y pide un buffet libre. El siguiente fragmento se cae a cachos sin ITE.',
    mid: 'El jacuzzi del patio cura a cualquiera que esté dentro. ¡A empujones por la tumbona!',
  },
  14: {
    start: 'Este bloque no pasa la ITE desde 1998 y pierde los bordes cada ronda. Quédate en el centro y no mires abajo.',
    branch: 'Colapso total por unas Botas Pesadas, o refugio a oscuras con velas y cura gratis.',
    boss: 'Cerulworm, La Grieta: puro drama adolescente rajando el mapa. Fríela a Bolas Sombra.',
    finished: 'La Grieta deja el drama y se une al equipo. Solo queda La Arquitecta en su taller del volcán.',
    mid: 'La isla mengua como un zulo de alquiler en Madrid. Quédate el círculo central a toda costa.',
  },
  15: {
    start: 'El taller de la Arquitecta: sobrecostes de obra, torretas y baja gravedad. Vamos a fusilarle los planos.',
    branch: 'Prueba de carga aplastante por Pañuelo Elección, o pasar la ITV de campanas pa curarse antes del final.',
    boss: 'Metaworm, La Arquitecta: Agua y Eléctrico pa oxidarle el andamio y luego todas sus chapuzas a la vez. ¡A por ella!',
    finished: '¡Sin Coleccionista, sin Arquitecta y sin tablero nunca más! Ha sido la hostia jugar contigo, gusano. ¡A Benidorm!',
    mid: 'Cuatro rondas okupando el núcleo del Tablero 2.0 y le paralizamos la obra para siempre.',
  },
  16: {
    start: 'Íbamos rumbo a Benidorm y nos secuestra un concurso de telebasura. Yo comento con cubata y tú llenas el aplausómetro.',
    branch: 'Un jurado enchufao y pasao de café por una Vidasfera, o un ensayo a puerta cerrada pa curarte.',
    boss: 'Alakaworm, El Jurado: inmune hasta 150 de aplausos. Primero reparte estopa a sus becarios.',
    finished: 'El Jurado rompe el botón dorado y se apunta a tu banda. Siguiente locura: el Grand Prix del plató.',
    mid: 'Gala de nominaciones con tongo telefónico: en la ronda 4, guionazo y todos a 40 PV.',
  },
  17: {
    start: '¡Grand Prix sin antidoping ni vaquilla! Puntos de control en orden y relojes que ahogan.',
    branch: 'Pirotecnia ilegal por Botas Pesadas, o vuelta de chill con portales pa curarte.',
    boss: 'Zapworm, La Campeona: 14 bebidas energéticas prohibidas y saltando de isla en isla. Apunta a su marca.',
    finished: 'La Campeona derrapa y se une al equipo. Ahora al plató de duelos clandestinos.',
    mid: 'Relevos: el técnico de luces va fino y mueve la zona cada dos rondas. Corre.',
  },
  18: {
    start: 'Duelos de madrugada: uno contra uno, dos contra dos… sin banquillo que te salve el culo.',
    branch: 'Duelo a ciegas en inferioridad por un Chaleco Asalto, o combate homenaje al abuelo pa curarte.',
    boss: 'Lucaworm, El Duelista: hasta las cejas de suplementos del gym, turnos de 15 s y apagón.',
    finished: 'El Duelista muerde el polvo y ficha por ti. Ahora nos metemos en el prime time de madrugada.',
    mid: 'Todo o nada: todos a 30 PV desde el minuto uno. Como falles haces un Kenny en directo.',
  },
  19: {
    start: 'Prime time a las dos de la mañana: focos nerviosos, sponsors de Caramelos Raros dudosos y cámaras-torreta.',
    branch: 'Directo sin red por un Casco Dentado, o pausa de siete minutos de anuncios pa curarte.',
    boss: 'Jigglyworm, La Estrella: tres días de empalmada en el camerino VIP. Róbale el público (180) antes de pegarle.',
    finished: 'La Estrella suelta el micro y se apunta al reparto. Solo queda La Presentadora en la Gran Final.',
    mid: 'Realización cambia de plano cada tres rondas y os baraja como cartas de mus.',
  },
  20: {
    start: '¡La Gran Final! Primero saca a Ludico y Psydu de las jaulas tras saquear el minibar del camerino.',
    branch: 'Siete rondas de desmontaje por Pañuelo Elección, o parada en el camerino VIP pa curarte antes de salir.',
    boss: 'Sylveworm, La Presentadora: sonrisa falsa de gala, 200 de aplausos para tocarla y final a 50 PV.',
    finished: '¡Programa cancelado en directo y cierre de temporada! Ahora SÍ que nos vamos a Benidorm, cabrones.',
    mid: 'Semifinal tres contra tres bajo un foco que no se está quieto ni dos turnos.',
  },
};


/** Gloomworm's opening line for chapter 1 (its map lines are level by level, see StoryScreen). */
export const CHAPTER_1_START =
  'Bienvenido a mi tablero ilegal, gusanito. Sacúdete la resaca de garrafón y empieza por abrir las jaulas.';

/** Gloomworm's farewell when chapter 1's guardian falls (chapters 2–20 use CHAPTER_LINES[n].finished). */
export const CHAPTER_1_FINISHED =
  'Me habéis reventado la Pradera Kanto y encima os lleváis a Torterworm. Las Islas Espuma os esperan… en cuanto arregle las goteras.';

/** What Gloomworm says when a chapter opens (intro cutscene and the "coming next" teaser). */
export function chapterIntroLine(chapterId: number): string {
  return chapterId === 1 ? CHAPTER_1_START : CHAPTER_LINES[chapterId]?.start ?? '';
}

export interface MajorStoryTwist {
  kicker: string;
  headline: string;
  body: string;
  mechanicHook: string;
  accent: string;
}

/** Memorable plot-twist beats at the four big turning points of Season 1 (Caps. 4, 6, 10 and 15). */
export const MAJOR_TWISTS: Readonly<Record<number, MajorStoryTwist>> = {
  4: {
    kicker: 'SE LE ESCAPA LA VERDAD',
    headline: 'Los guardianes también eran prisioneros',
    body: 'A Gloomworm se le va la lengua con los nervios del apagón: ni Torterworm, ni Gyaraworm ni Gengworm curraban por gusto. Todos firmaron contratos basura tras una noche de Caramelos Raros caducados y garrafón.',
    mechanicHook: 'En Ruinas Viridian ya va a la desesperada: palancas trucadas, robos de armas y tus guardianes luchando a tu lado.',
    accent: '#c084fc',
  },
  6: {
    kicker: 'ACTO II DESBLOQUEADO · EL GRAN GIRO',
    headline: 'Gloomworm era un falso autónomo',
    body: '¡BOMBAZO! Gloomworm nunca fue el capo del tablero: lleva tres años sin vacaciones, sin Seguridad Social y cobrando en fichas del chino para un cabrón mucho más gordo… EL COLECCIONISTA. Harto de explotadores, se pasa a tu bando.',
    mechanicHook: 'Nuevas reglas en el Acto II: gas tóxico que sube, escoltas de testigos, contrabando, volcanes helados y vitrinas PSA 10.',
    accent: '#f59e0b',
  },
  10: {
    kicker: 'ACTO III DESBLOQUEADO · TABLERO ROTO',
    headline: 'El tablero salta en pedazos… y llega La Arquitecta',
    body: 'Has reventado las vitrinas graduadas de Mewtworm y el tablero entero se ha partido en fragmentos flotantes. Cuando ya olías la paella, baja LA ARQUITECTA a recoger los cachos para montar un Tablero 2.0 con un 400 % de sobrecoste.',
    mechanicHook: 'Nuevas reglas en el Acto III: gravedad cero, glitches que os barajan, tragaperras de armas, torretas-radar de la DGT y bordes sin ITE.',
    accent: '#22d3ee',
  },
  15: {
    kicker: 'ACTO IV DESBLOQUEADO · SECUESTRO EN DIRECTO',
    headline: '¡Rumbo a Benidorm… y os caza la telebasura!',
    body: 'Demoliste el taller, firmaste el finiquito y te subiste al bus del IMSERSO… hasta que una furgoneta con cristales tintados os secuestró para EL GRAN PLATÓ. Gloomworm agarra el micro con un cubata y toca sobrevivir al prime time.',
    mechanicHook: 'Nuevas reglas en el Acto IV: aplausómetro en directo, turnos exprés de 15 s, duelos limitados, focos móviles y guionazos a 40 PV.',
    accent: '#ec4899',
  },
};

/** Post-credits Season 2 cliffhanger shown after beating Chapter 20. */
export const SEASON_2_TEASER = {
  kicker: 'ESCENA POST-CRÉDITOS · TEMPORADA 2',
  title: 'LA LIGA CLANDESTINA DE OAK',
  scene: [
    'Playa de Benidorm. 04:30 de la madrugada. Charizorm churrusca sardinas, Blastworm presume de gafas sin ITV y Gloomworm apura un tinto de verano cuando vibra un teléfono desechable enterrado en la arena…',
    'Al otro lado, una silueta con bata blanca y un maletín lleno de Caramelos Raros «Reserva 1996» y polvos brillantes del invernadero secreto suelta una carcajada: «¿De verdad creíais que un gusano con bandana, un clon calvo y una presentadora montaron esto solos? Llevo treinta años cobrando en negro por cada Pokéball… y ahora empieza mi Liga».',
  ],
  gloomReaction:
    '«¡ME CAGO EN LA PUTA, ERA EL PROFESOR OAK TODO ESTE TIEMPO! ¡Y NOS HA ROBADO LAS SÚPER ARMAS DEL CHIRINGUITO! Chaval, vete calentando el bazooka que la Temporada 2 viene con combates a cuatro bandos, fusiones de armas prohibidas, clima extremo encadenado y el juicio final al viejo cabrón en el Congreso de la Liga…»',
  features: [
    'El verdadero capo: Profesor Oak en su chiringuito VIP',
    'Combates a 4 bandos y alianzas traicioneras',
    'Fusiones de Súper Armas prohibidas y clima encadenado',
    'Rescate del Legendario Supremo',
  ],
} as const;
