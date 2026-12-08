import { PokemonSkinId } from './pokemonSkins';

type Bilingual = { es: string; en: string };

/** Comic Pokédex card for each Poké-Worm: the "official" entry plus what it loves and hates. */
export interface PokedexEntry {
  entry: Bilingual;
  likes: Bilingual;
  hates: Bilingual;
}

export const POKEDEX_ENTRIES: Record<PokemonSkinId, PokedexEntry> = {
  charizorm: {
    entry: {
      es: 'Escupe fuego desde que nació, pero sigue sin poder sujetar un mechero: es un gusano. Exige que le llamen dragón y se ofende si alguien menciona que no es tipo Dragón.',
      en: 'Has breathed fire since birth yet still cannot hold a lighter: it is a worm. Demands to be called a dragon and sulks when reminded it is not Dragon type.',
    },
    likes: { es: 'Barbacoas, portadas de caja, que le teman', en: 'Barbecues, box art, being feared' },
    hates: { es: 'La lluvia, los charcos, la palabra "lagartija"', en: 'Rain, puddles, the word "lizard"' },
  },
  blastworm: {
    entry: {
      es: 'Lleva dos cañones a la espalda y ningún brazo para apuntarlos, así que dispara con el cuello. Sus gafas de sol no son por el sol: es para que no le veas llorar por el retroceso.',
      en: 'Carries two back cannons and no arms to aim them, so it fires with its neck. The sunglasses are not for the sun: they hide the tears from the recoil.',
    },
    likes: { es: 'Empujar gente al agua, chiringuitos', en: 'Shoving people into water, beach bars' },
    hates: { es: 'Los Pikaworm, la sequía, devolver las gafas', en: 'Pikaworms, droughts, returning sunglasses' },
  },
  venuworm: {
    entry: {
      es: 'La flor de su espalda huele tan fuerte que los entrenadores la confunden con un invernadero ilegal. Jura que todo es orgánico, incluidas las granadas.',
      en: 'The flower on its back smells so strong trainers mistake it for an illegal greenhouse. Swears everything is organic, grenades included.',
    },
    likes: { es: 'Fotosíntesis, siestas al sol, el compost', en: 'Photosynthesis, sunny naps, compost' },
    hates: { es: 'Los Charizorm, el césped cortado, los herbicidas', en: 'Charizorms, mowed lawns, weedkiller' },
  },
  pikaworm: {
    entry: {
      es: 'Firmó un contrato de mascota oficial y desde entonces no evoluciona por cláusula. Cobra royalties cada vez que alguien dice "pika" en voz alta.',
      en: 'Signed an official mascot contract and has not evolved since, by clause. Collects royalties every time someone says "pika" out loud.',
    },
    likes: { es: 'Ketchup, los focos, enchufes ajenos', en: 'Ketchup, spotlights, other people\'s sockets' },
    hates: { es: 'Las Pokéballs, los Roca, los Raichu', en: 'Pokéballs, Rock types, Raichus' },
  },
  gengworm: {
    entry: {
      es: 'Se esconde en la sombra de su víctima y le roba los calcetines durante el turno rival. Nadie sabe qué hace con ellos y nadie quiere saberlo.',
      en: 'Hides in its victim\'s shadow and steals their socks during the enemy turn. Nobody knows what it does with them and nobody wants to.',
    },
    likes: { es: 'Bromas pesadas, apagones, lamer caras', en: 'Pranks, blackouts, licking faces' },
    hates: { es: 'Las linternas, la Lucha (no le toca), el ajo', en: 'Flashlights, Fighting moves (they miss), garlic' },
  },
  snorworm: {
    entry: {
      es: 'Duerme 23 horas al día y la hora restante la pasa comiendo. Ha bloqueado más carreteras que todas las obras de Kanto juntas.',
      en: 'Sleeps 23 hours a day and spends the remaining hour eating. Has blocked more roads than every roadwork in Kanto combined.',
    },
    likes: { es: 'Bayas, buffets libres, cinco minutos más', en: 'Berries, all-you-can-eat buffets, five more minutes' },
    hates: { es: 'Las flautas, los despertadores, las dietas', en: 'Flutes, alarm clocks, diets' },
  },
  machworm: {
    entry: {
      es: 'Tiene cuatro brazos y es un gusano, cosa que la ciencia todavía no explica. Los usa todos a la vez para pegarte y ninguno para pedirte perdón.',
      en: 'Has four arms and is a worm, which science still cannot explain. Uses all of them to hit you and none to apologise.',
    },
    likes: { es: 'Gimnasios, mudanzas, pesas de 500 kg', en: 'Gyms, moving house, 500 kg weights' },
    hates: { es: 'Los fantasmas (los atraviesa), el día de piernas', en: 'Ghosts (it whiffs), leg day' },
  },
  mewtworm: {
    entry: {
      es: 'Clonado en un laboratorio para ser el más fuerte, salió gusano. Desde entonces está muy enfadado con la ciencia y con todos los que la estudian.',
      en: 'Cloned in a lab to be the strongest, it came out a worm. It has been furious at science, and everyone who studies it, ever since.',
    },
    likes: { es: 'Filosofía, levitar, mirar por encima del hombro', en: 'Philosophy, levitating, looking down on you' },
    hates: { es: 'Los científicos, los Fantasma, que le llamen "copia"', en: 'Scientists, Ghost types, being called "a copy"' },
  },
  tyranworm: {
    entry: {
      es: 'Su piel es tan dura que las montañas se apartan cuando pasa. Tarda tres turnos en darse la vuelta, pero cuando lo hace, alguien sale volando.',
      en: 'Its hide is so tough that mountains step aside. Takes three turns to turn around, but when it does, somebody goes flying.',
    },
    likes: { es: 'Tormentas de arena, derribar casas, la grava', en: 'Sandstorms, knocking down houses, gravel' },
    hates: { es: 'Los Lucha, el agua, las escaleras', en: 'Fighting types, water, stairs' },
  },
  dragoworm: {
    entry: {
      es: 'Reparte el correo por todo Kanto volando, aunque las cartas siempre llegan chamuscadas. Es tan amable que se disculpa después de cada explosión.',
      en: 'Delivers mail across Kanto by air, though letters always arrive scorched. So polite it apologises after every explosion.',
    },
    likes: { es: 'Abrazos, faros, repartir paquetes', en: 'Hugs, lighthouses, delivering parcels' },
    hates: { es: 'El frío, que le llamen gordo, los Dragón rivales', en: 'The cold, being called chubby, rival Dragons' },
  },
  alakaworm: {
    entry: {
      es: 'Su cerebro no deja de crecer y ya no le cabe en la cabeza, por eso dobla cucharas: para desahogarse. Calcula tu trayectoria antes de que tú sepas que vas a disparar.',
      en: 'Its brain never stops growing and no longer fits in its head, so it bends spoons to vent. Calculates your trajectory before you know you are going to shoot.',
    },
    likes: { es: 'Ajedrez, cucharas, corregir a los demás', en: 'Chess, spoons, correcting people' },
    hates: { es: 'Los Fantasma, las preguntas tontas, los tenedores', en: 'Ghost types, dumb questions, forks' },
  },
  amphaworm: {
    entry: {
      es: 'La bola roja de su cola alumbra a 10 kilómetros, lo que le ha costado ser contratado como faro. Duerme mal porque su propia luz no le deja.',
      en: 'The red orb on its tail lights up 10 kilometres, which got it hired as a lighthouse. Sleeps badly because its own glow keeps it up.',
    },
    likes: { es: 'Barcos, verbenas, la lana', en: 'Ships, street parties, wool' },
    hates: { es: 'Los Planta, los apagones, que le esquilen', en: 'Grass types, blackouts, being sheared' },
  },
  arcaworm: {
    entry: {
      es: 'Corre a 10.000 km por hora, lo cual es absurdo para alguien sin patas. La melena es natural y la cepilla cien veces antes de cada combate.',
      en: 'Runs at 10,000 km/h, which is absurd for something with no legs. The mane is natural and it brushes it a hundred times before every fight.',
    },
    likes: { es: 'Perseguir proyectiles, pelotas, que le rasquen', en: 'Chasing projectiles, balls, belly rubs' },
    hates: { es: 'Los baños, el agua, los carteros', en: 'Baths, water, mailmen' },
  },
  blaziworm: {
    entry: {
      es: 'Patea con tanta fuerza que es un misterio que no tenga piernas. Cada vez que gana se le prende la cresta y tiene que salir corriendo a por un extintor.',
      en: 'Kicks so hard it is a mystery it has no legs. Every time it wins its crest catches fire and it has to run for an extinguisher.',
    },
    likes: { es: 'Artes marciales, gritar "¡HA!", los huevos fritos', en: 'Martial arts, yelling "HA!", fried eggs' },
    hates: { es: 'Los Psíquico, el agua, que le llamen pollo', en: 'Psychic types, water, being called a chicken' },
  },
  celeworm: {
    entry: {
      es: 'Viaja en el tiempo, pero siempre se equivoca de fecha y llega a la partida del martes pasado. Las plantas florecen donde pisa, lo cual es raro porque se arrastra.',
      en: 'Travels through time but always gets the date wrong and shows up to last Tuesday\'s match. Plants bloom where it steps, which is odd since it crawls.',
    },
    likes: { es: 'Los bosques, los relojes, los spoilers', en: 'Forests, clocks, spoilers' },
    hates: { es: 'Los Fuego, las paradojas, los calendarios', en: 'Fire types, paradoxes, calendars' },
  },
  cerulworm: {
    entry: {
      es: 'Una armadura encantada poseída por un fantasma con aspiraciones de caballero. Lleva dos espadas de fuego y ninguna mano: el fantasma ha preferido no hacer preguntas.',
      en: 'Enchanted armour possessed by a ghost with knightly ambitions. Wields two fire swords and no hands: the ghost decided not to ask questions.',
    },
    likes: { es: 'Los duelos, el honor, las velas', en: 'Duels, honour, candles' },
    hates: { es: 'El óxido, los Psíquico, el agua', en: 'Rust, Psychic types, water' },
  },
  chandelworm: {
    entry: {
      es: 'Una lámpara de araña que absorbe almas para encender sus llamas. Los decoradores de interiores la adoran hasta que se dan cuenta de lo de las almas.',
      en: 'A chandelier that absorbs souls to fuel its flames. Interior designers love it until they find out about the souls.',
    },
    likes: { es: 'Mansiones, cenas a la luz de las velas, almas', en: 'Mansions, candlelit dinners, souls' },
    hates: { es: 'Las bombillas LED, el agua, los Roca', en: 'LED bulbs, water, Rock types' },
  },
  corvikworm: {
    entry: {
      es: 'Hace de taxi aéreo en su región, pero sin brazos no puede coger tu maleta. Su plumaje de acero suena como una cubertería cada vez que aterriza.',
      en: 'Works as an air taxi back home, but without arms it cannot take your luggage. Its steel plumage rattles like cutlery every time it lands.',
    },
    likes: { es: 'Las alturas, las propinas, el brillo', en: 'Heights, tips, shiny things' },
    hates: { es: 'Los Lucha, los imanes, los pasajeros mareados', en: 'Fighting types, magnets, airsick passengers' },
  },
  eeveeworm: {
    entry: {
      es: 'Puede evolucionar en ocho cosas distintas y no se decide por ninguna. Su entrenador lleva tres años esperando y ya ha gastado una fortuna en piedras.',
      en: 'Can evolve into eight different things and cannot pick one. Its trainer has been waiting three years and spent a fortune on stones.',
    },
    likes: { es: 'Mimos, opciones, posponer decisiones', en: 'Cuddles, options, putting off decisions' },
    hates: { es: 'Los Lucha, la presión, que le metan prisa', en: 'Fighting types, pressure, being rushed' },
  },
  flygaworm: {
    entry: {
      es: 'Vive en el desierto y crea tormentas de arena batiendo las alas para que nadie le vea las gafas rojas. Asegura que las lleva por la arena, no por estilo.',
      en: 'Lives in the desert and whips up sandstorms so nobody sees its red goggles. Insists it wears them for the sand, not for style.',
    },
    likes: { es: 'Dunas, canciones de viento, gafas', en: 'Dunes, wind songs, goggles' },
    hates: { es: 'Los Dragón rivales, la lluvia, la humedad', en: 'Rival Dragons, rain, humidity' },
  },
  gardeworm: {
    entry: {
      es: 'Protegería a su entrenador con su vida, aunque el entrenador sea un desastre. Baila ballet entre explosiones porque considera que la elegancia no es opcional.',
      en: 'Would protect its trainer with its life, even when the trainer is a disaster. Dances ballet between explosions because elegance is not optional.',
    },
    likes: { es: 'El ballet, la lealtad, los vestidos', en: 'Ballet, loyalty, gowns' },
    hates: { es: 'Los Fantasma, los gritos, la mala educación', en: 'Ghosts, shouting, rudeness' },
  },
  gompworm: {
    entry: {
      es: 'Mitad tiburón, mitad dragón, mitad gusano. Sí, son tres mitades: nadie se ha atrevido a decírselo a la cara.',
      en: 'Half shark, half dragon, half worm. Yes, that is three halves: nobody has dared tell it to its face.',
    },
    likes: { es: 'Cavar, la velocidad, los torneos', en: 'Digging, speed, tournaments' },
    hates: { es: 'Los Dragón rivales, el frío, los nerfs', en: 'Rival Dragons, the cold, nerfs' },
  },
  greniworm: {
    entry: {
      es: 'Un ninja tan sigiloso que ni su entrenador sabe dónde está. Usa la lengua de bufanda, lo cual es asqueroso, pero muy práctico en invierno.',
      en: 'A ninja so stealthy even its trainer cannot find it. Wears its tongue as a scarf, which is gross but very practical in winter.',
    },
    likes: { es: 'Las sombras, las estrellas ninja, los tejados', en: 'Shadows, throwing stars, rooftops' },
    hates: { es: 'Los Planta, los Eléctrico, que le pisen la lengua', en: 'Grass types, Electric types, tongue stomping' },
  },
  gyaraworm: {
    entry: {
      es: 'Fue un Magikarp inútil durante años y ahora se venga de todo el que se rio de él. Tiene una lista y tú estás en ella.',
      en: 'Spent years as a useless Magikarp and now takes revenge on everyone who laughed. It has a list and you are on it.',
    },
    likes: { es: 'Tormentas, la venganza, hundir barcos', en: 'Storms, revenge, sinking boats' },
    hates: { es: 'Los Eléctrico, los pescadores, las cañas', en: 'Electric types, fishermen, fishing rods' },
  },
  incineworm: {
    entry: {
      es: 'Luchador profesional que entra al combate con música propia y cinturón de campeón. El cinturón se lo dio él mismo, pero eso no lo sabe el público.',
      en: 'Pro wrestler that enters with its own theme music and a champion belt. It gave itself the belt, but the crowd does not know that.',
    },
    likes: { es: 'Los focos, las sillas plegables, el público', en: 'Spotlights, folding chairs, the crowd' },
    hates: { es: 'El agua, los Lucha rivales, los árbitros', en: 'Water, rival Fighters, referees' },
  },
  jigglyworm: {
    entry: {
      es: 'Canta una nana preciosa y cuando todos se duermen les pinta la cara con rotulador. Se ofende muchísimo si alguien se duerme durante su concierto.',
      en: 'Sings a beautiful lullaby and then draws on everyone\'s faces with a marker. Gets deeply offended if anyone falls asleep at its concert.',
    },
    likes: { es: 'Los micrófonos, el karaoke, los rotuladores', en: 'Microphones, karaoke, markers' },
    hates: { es: 'Los Lucha, el público dormido, los tapones', en: 'Fighting types, sleeping crowds, earplugs' },
  },
  lucaworm: {
    entry: {
      es: 'Lee el aura de sus rivales y por eso siempre sabe quién va a fallar. Medita antes de cada turno y a veces se le pasa el turno meditando.',
      en: 'Reads its rivals\' aura, so it always knows who is about to miss. Meditates before every turn and sometimes the turn ends mid-meditation.',
    },
    likes: { es: 'La meditación, el honor, los dojos', en: 'Meditation, honour, dojos' },
    hates: { es: 'Los Fantasma, los Psíquico, el ruido', en: 'Ghost types, Psychic types, noise' },
  },
  metaworm: {
    entry: {
      es: 'Tiene cuatro cerebros conectados como un superordenador y aun así no entiende por qué la gente se ríe de que sea un gusano. Pesa más que un camión.',
      en: 'Has four brains wired like a supercomputer and still cannot work out why people laugh that it is a worm. Weighs more than a truck.',
    },
    likes: { es: 'Las matemáticas, los imanes, el orden', en: 'Maths, magnets, tidiness' },
    hates: { es: 'Los Fantasma, los Fuego, los errores de redondeo', en: 'Ghost types, Fire types, rounding errors' },
  },
  mimiworm: {
    entry: {
      es: 'Se pone un disfraz casero de Pikaworm porque quiere que la quieran. Quien mira debajo del disfraz no vuelve a hablar del tema (ni de ningún otro).',
      en: 'Wears a homemade Pikaworm costume because it wants to be loved. Whoever looks under the costume never talks about it again (or anything else).',
    },
    likes: { es: 'Los abrazos, los disfraces, la oscuridad', en: 'Hugs, costumes, darkness' },
    hates: { es: 'El Pikaworm de verdad, la luz, los curiosos', en: 'The real Pikaworm, light, nosy people' },
  },
  onixworm: {
    entry: {
      es: 'Una serpiente de rocas que excava túneles a 80 km/h. Es el único gusano del juego que de verdad parece un gusano, y está harto de que se lo digan.',
      en: 'A rock serpent that digs tunnels at 80 km/h. The only worm in the game that actually looks like a worm, and it is sick of hearing it.',
    },
    likes: { es: 'Las cuevas, el granito, los túneles', en: 'Caves, granite, tunnels' },
    hates: { es: 'El agua, los Planta, los dentistas', en: 'Water, Grass types, dentists' },
  },
  psyduworm: {
    entry: {
      es: 'Tiene una migraña crónica que solo se le pasa cuando destruye algo. Nadie sabe si es tipo Agua o simplemente le duele la cabeza en el agua.',
      en: 'Has a chronic migraine that only fades when it destroys something. Nobody knows if it is Water type or just has headaches in water.',
    },
    likes: { es: 'El ibuprofeno, el silencio, flotar', en: 'Ibuprofen, silence, floating' },
    hates: { es: 'Los ruidos, las preguntas, pensar', en: 'Noise, questions, thinking' },
  },
  rayquaworm: {
    entry: {
      es: 'Vive en la capa de ozono y baja a la tierra solo para separar a dos legendarios que se pelean. Últimamente baja para tus partidas, lo cual es preocupante.',
      en: 'Lives in the ozone layer and only comes down to break up fighting legendaries. Lately it comes down for your matches, which is worrying.',
    },
    likes: { es: 'El cielo, el silencio, los meteoritos', en: 'The sky, silence, meteors' },
    hates: { es: 'Los Dragón rivales, el frío, que le despierten', en: 'Rival Dragons, the cold, being woken up' },
  },
  sceptiworm: {
    entry: {
      es: 'Las hojas de sus brazos cortan árboles de un tajo, cosa que hace sin brazos. Vive en la selva y va mordiendo una ramita para parecer duro.',
      en: 'The leaf blades on its arms slice trees in one cut, which it does without arms. Lives in the jungle and chews a twig to look tough.',
    },
    likes: { es: 'Los árboles altos, la velocidad, las ramitas', en: 'Tall trees, speed, twigs' },
    hates: { es: 'Los Fuego, las termitas, los leñadores', en: 'Fire types, termites, lumberjacks' },
  },
  scizoworm: {
    entry: {
      es: 'Sus pinzas tienen ojos pintados para asustar a los rivales. Funciona fatal porque todo el mundo sabe que son pintados, pero él sigue repasándolos cada mañana.',
      en: 'Its pincers have painted eyes to scare rivals. It works terribly since everyone knows they are painted, but it touches them up every morning.',
    },
    likes: { es: 'El metal pulido, la velocidad, las tijeras', en: 'Polished metal, speed, scissors' },
    hates: { es: 'Los Psíquico, el óxido, los mecheros', en: 'Psychic types, rust, lighters' },
  },
  serpeworm: {
    entry: {
      es: 'Se considera de la realeza y mira a todos por encima del hombro, aunque no tenga hombros. Solo pelea en serio contra quien considera digno, es decir, nadie.',
      en: 'Considers itself royalty and looks down on everyone over its shoulder, despite having no shoulders. Only fights seriously against the worthy, meaning nobody.',
    },
    likes: { es: 'Las coronas, el té, que le hagan reverencias', en: 'Crowns, tea, being bowed to' },
    hates: { es: 'Los Fuego, los plebeyos, el barro', en: 'Fire types, commoners, mud' },
  },
  sylveworm: {
    entry: {
      es: 'Sus lazos calman a cualquiera que los toque, justo antes de que reciba una explosión. Es la criatura más mona del juego y lo sabe.',
      en: 'Its ribbons calm anyone they touch, right before the explosion lands. The cutest creature in the game, and it knows it.',
    },
    likes: { es: 'Los lazos, los selfies, el rosa', en: 'Ribbons, selfies, pink' },
    hates: { es: 'Los Fantasma, el barro, las fotos sin filtro', en: 'Ghost types, mud, unfiltered photos' },
  },
  togeworm: {
    entry: {
      es: 'Trae buena suerte a quien la trata bien, y mala a quien le dispara. Vuela repartiendo alegría, aunque últimamente reparte sobre todo cráteres.',
      en: 'Brings good luck to those who treat it well, bad luck to those who shoot it. Flies around spreading joy, though lately mostly craters.',
    },
    likes: { es: 'La paz, los arcoíris, los cumpleaños', en: 'Peace, rainbows, birthdays' },
    hates: { es: 'Las peleas (irónicamente), los Lucha, el mal tiempo', en: 'Fighting (ironically), Fighting types, bad weather' },
  },
  torterworm: {
    entry: {
      es: 'Lleva un pequeño bosque en el caparazón y varios Pokémon diminutos viven en él sin pagar alquiler. Se mueve tan despacio que cuenta como paisaje.',
      en: 'Carries a small forest on its shell, and several tiny Pokémon live there rent-free. Moves so slowly it counts as scenery.',
    },
    likes: { es: 'La jardinería, los inquilinos, la calma', en: 'Gardening, tenants, calm' },
    hates: { es: 'Los Fuego, los incendios, las prisas', en: 'Fire types, wildfires, hurrying' },
  },
  typhworm: {
    entry: {
      es: 'Cuando se enfada, el collar de llamas de su cuello explota. Es tímido y se enfada a menudo, así que es un peligro andante en las fiestas.',
      en: 'When it gets angry, the flame collar on its neck erupts. It is shy and gets angry often, which makes it a walking hazard at parties.',
    },
    likes: { es: 'Las mantas, la soledad, los volcanes', en: 'Blankets, solitude, volcanoes' },
    hates: { es: 'El agua, los Roca, que le hablen por la mañana', en: 'Water, Rock types, morning small talk' },
  },
  zapworm: {
    entry: {
      es: 'Un pájaro legendario que vive dentro de nubes de tormenta y cobra en rayos. Se cree un dios del trueno, pero sigue siendo un gusano con plumas.',
      en: 'A legendary bird that lives inside thunderclouds and gets paid in lightning. Thinks it is a thunder god, but it is still a worm with feathers.',
    },
    likes: { es: 'Las tormentas, los pararrayos, la gloria', en: 'Thunderstorms, lightning rods, glory' },
    hates: { es: 'Los Roca, los pararrayos ajenos, los días soleados', en: 'Rock types, other people\'s lightning rods, sunny days' },
  },
  ludicoworm: {
    entry: {
      es: 'Baila salsa en mitad del bombardeo porque dice que el estrés envejece. Su sombrero de nenúfar es la única cosa del mapa que nunca ha recibido un impacto.',
      en: 'Dances salsa in the middle of a bombardment because stress causes wrinkles. Its lily-pad hat is the only thing on the map that has never been hit.',
    },
    likes: { es: 'La salsa, las maracas, los charcos', en: 'Salsa, maracas, puddles' },
    hates: { es: 'Los Fuego, las prisas, el silencio', en: 'Fire types, hurrying, silence' },
  },
  gloomworm: {
    entry: {
      es: 'El Maestro del Juego: organizó este torneo y comenta cada muerte desde las sombras. Huele tan mal que los rivales fallan por taparse la nariz, y eso que no tienen manos.',
      en: 'The Game Master: it set up this tournament and comments on every death from the shadows. Smells so bad rivals miss while holding their noses, despite having no hands.',
    },
    likes: { es: 'Los olores fuertes, la puntería, las bandanas', en: 'Strong smells, aiming, bandanas' },
    hates: { es: 'Los Fuego, los ambientadores, los abrazos', en: 'Fire types, air fresheners, hugs' },
  },
};
