import type { NarratorCueId } from '../audio/narratorCues';

/**
 * Gloomworm, the Game Master: every narrator intervention is a line from him, a sinister host who
 * set up the whole tournament as one of his "games" (think a horror-movie puppet master, but a
 * smelly grass worm with a red bandana). Spanish first; English mirrors the tone.
 */
export const GAMEMASTER_NAME = 'Gloomworm';
export const GAMEMASTER_SKIN = 'gloomworm' as const;

type Lines = { es: readonly string[]; en: readonly string[] };

export const GAMEMASTER_LINES: Record<NarratorCueId, Lines> = {
  battle_start: {
    es: [
      'Hola, gusanos. Habéis despertado en mi tablero. Las reglas son sencillas: el último que respire, gana.',
      'Bienvenidos a mi juego. Ninguno tiene brazos, todos tienen bazookas. Veamos qué hacéis con eso.',
      'Juguemos. Cada cráter que hagáis será una decisión. Cada decisión, una cicatriz.',
    ],
    en: [
      'Hello, worms. You woke up on my board. The rules are simple: the last one breathing wins.',
      'Welcome to my game. None of you has arms, all of you have bazookas. Let us see what you do with that.',
      'Let us play. Every crater you make is a choice. Every choice, a scar.',
    ],
  },
  victory: {
    es: [
      'Enhorabuena. Has sobrevivido a mi juego… esta vez. Aprecia la vida, gusano.',
      'Vives. Pocos lo consiguen. Disfruta del aire limpio mientras dure.',
    ],
    en: ['Congratulations. You survived my game… this time. Cherish your life, worm.', 'You live. Few do. Enjoy the clean air while it lasts.'],
  },
  defeat: {
    es: [
      'Fin del juego. Tuviste todas las armas y elegiste mal. Así funciona esto.',
      'Has perdido. No llores: el pantano siempre necesita abono.',
    ],
    en: ['Game over. You had every weapon and chose poorly. That is how this works.', 'You lost. Do not cry: the swamp always needs fertiliser.'],
  },
  draw: {
    es: ['Nadie gana. Nadie pierde. Qué decepción… repetiremos el juego.', 'Empate. Mi favorito: todos sufrís por igual.'],
    en: ['Nobody wins. Nobody loses. How disappointing… we will play again.', 'A draw. My favourite: everyone suffers equally.'],
  },
  your_turn: {
    es: ['Tu turno. El reloj corre, y yo huelo tu miedo.', 'Te toca. Elige bien: no habrá segunda oportunidad.', 'Adelante. Te estoy observando… desde muy cerca.'],
    en: ['Your turn. The clock is ticking, and I can smell your fear.', 'Your move. Choose well: there is no second chance.', 'Go ahead. I am watching you… very closely.'],
  },
  enemy_turn: {
    es: ['Ahora juega tu rival. Quédate quieto y reza a Arceus.', 'Turno ajeno. A veces sobrevivir es solo cuestión de suerte.'],
    en: ['Now your rival plays. Stay still and pray to Arceus.', 'Their turn. Sometimes survival is just luck.'],
  },
  countdown: {
    es: ['Cinco segundos. Tic, tac, gusano.', 'Se acaba el tiempo. Como tu paciencia, como tu vida.'],
    en: ['Five seconds. Tick, tock, worm.', 'Time is running out. Like your patience, like your life.'],
  },
  time_up: {
    es: ['Se acabó el tiempo. Dudar también es una forma de morir.', 'Demasiado lento. Las reglas no esperan.'],
    en: ['Time is up. Hesitating is also a way to die.', 'Too slow. The rules do not wait.'],
  },
  super_effective: {
    es: ['Súper eficaz. Has encontrado su punto débil. Todos tenemos uno.', 'Eso le ha dolido de verdad. Bien. Muy bien.'],
    en: ['Super effective. You found its weakness. We all have one.', 'That really hurt. Good. Very good.'],
  },
  not_effective: {
    es: ['Poco eficaz. Conocer a tu enemigo era parte del juego. Suspendido.', 'Ni le has despeinado. Estudia la tabla de tipos, gusano.'],
    en: ['Not very effective. Knowing your enemy was part of the game. You failed.', 'Not even a scratch. Study the type chart, worm.'],
  },
  critical: {
    es: ['Golpe crítico. A veces el destino también juega.', 'Crítico. Eso dejará marca.'],
    en: ['Critical hit. Sometimes fate plays too.', 'Critical. That will leave a mark.'],
  },
  combo: {
    es: ['Un combo elemental. Me encanta cuando mezcláis los ingredientes.', 'Química pura. Y algo huele peor que yo.'],
    en: ['An elemental combo. I love it when you mix the ingredients.', 'Pure chemistry. And something smells worse than me.'],
  },
  miss: {
    es: ['Fallaste. El aire no tenía la culpa.', 'Ni cerca. ¿De verdad querías sobrevivir?'],
    en: ['You missed. The air was innocent.', 'Not even close. Did you really want to survive?'],
  },
  near_miss: {
    es: ['Por un pelo. Y eso que no tenéis pelo.', 'Casi. "Casi" no salva a nadie en mi juego.'],
    en: ['By a hair. And you do not even have hair.', 'Almost. "Almost" saves nobody in my game.'],
  },
  first_blood: {
    es: ['Primera sangre. Ya no hay vuelta atrás.', 'Ha caído el primero. Que empiece de verdad el juego.'],
    en: ['First blood. There is no turning back now.', 'The first one falls. Now the game truly begins.'],
  },
  double_ko: {
    es: ['Dos de un solo golpe. Eficiente. Me gusta la eficiencia.', 'Doble KO. Dos lápidas, una decisión.'],
    en: ['Two with one blow. Efficient. I like efficiency.', 'Double KO. Two tombstones, one decision.'],
  },
  triple_ko: {
    es: ['Tres. ¡Tres! Hasta yo estoy impresionado.', 'Triple KO. El cementerio de Lavanda se queda pequeño.'],
    en: ['Three. Three! Even I am impressed.', 'Triple KO. Lavender cemetery is running out of room.'],
  },
  ko_streak: {
    es: ['Una racha. Cuidado: los que más ganan son los que más tienen que perder.', 'Sigues matando. Me recuerdas a mí de joven.'],
    en: ['A streak. Careful: those who win most have the most to lose.', 'Still killing. You remind me of my younger self.'],
  },
  comeback: {
    es: ['Estabas muerto y sigues aquí. El juego aún no ha terminado contigo.', 'Remontada. La esperanza es la trampa más bonita.'],
    en: ['You were dead and you are still here. The game is not done with you yet.', 'A comeback. Hope is the prettiest trap.'],
  },
  team_eliminated: {
    es: ['Un equipo entero eliminado. Sus lápidas ya están grabadas.', 'Fuera. Nadie se acordará de sus nombres.'],
    en: ['A whole team eliminated. Their tombstones are already carved.', 'Out. Nobody will remember their names.'],
  },
  last_worm: {
    es: ['Solo queda uno. Ahora sabrás lo que es estar solo de verdad.', 'El último de su equipo. Todos le miran.'],
    en: ['Only one left. Now you will learn what being truly alone means.', 'The last of its team. Everyone is watching.'],
  },
  friendly_fire: {
    es: ['Has disparado a tu propio compañero. Interesante… muy interesante.', 'Fuego amigo. En mi juego, la confianza es un lujo.'],
    en: ['You shot your own teammate. Interesting… very interesting.', 'Friendly fire. In my game, trust is a luxury.'],
  },
  drown: {
    es: ['Al agua. Los Magikarp le esperaban.', 'Se hunde. Nadie te enseñó a nadar, ¿verdad?'],
    en: ['Into the water. The Magikarp were waiting.', 'Sinking. Nobody taught you to swim, did they?'],
  },
  lava: {
    es: ['A la lava. Rápido y caliente. Casi compasivo.', 'Fundido. Ni la lápida va a sobrevivir.'],
    en: ['Into the lava. Quick and hot. Almost merciful.', 'Melted. Not even the tombstone will survive.'],
  },
  low_health: {
    es: ['Te queda poca vida. Piensa bien cómo quieres gastarla.', 'Estás al borde. Me encanta esta parte.'],
    en: ['You have little life left. Think carefully about how to spend it.', 'You are on the edge. I love this part.'],
  },
  crate: {
    es: ['Un regalo del cielo. ¿O es una trampa? Ábrelo y lo sabrás.', 'He dejado una caja. Considéralo… un incentivo.'],
    en: ['A gift from the sky. Or a trap? Open it and find out.', 'I left a crate. Consider it… an incentive.'],
  },
  capture: {
    es: ['Capturado. Ahora es tuyo… igual que tú eres mío.', 'Otro gusano para tu colección. Y para la mía.'],
    en: ['Captured. Now it is yours… just as you are mine.', 'Another worm for your collection. And for mine.'],
  },
  evolution: {
    es: ['Evoluciona. El dolor nos cambia a todos.', 'Mega evolución. Ha aprendido algo. Por fin.'],
    en: ['It evolves. Pain changes us all.', 'Mega evolution. It has learned something. Finally.'],
  },
  legendary: {
    es: ['Un legendario. Hasta los dioses quieren jugar a mi juego.', 'Ha llegado un legendario. Esto se pone interesante.'],
    en: ['A legendary. Even the gods want to play my game.', 'A legendary has arrived. This is getting interesting.'],
  },
  sudden_death: {
    es: ['Muerte súbita. Se acabaron las segundas oportunidades.', 'Ha subido el agua. Mi juego ya no tiene paciencia.'],
    en: ['Sudden death. No more second chances.', 'The water is rising. My game has run out of patience.'],
  },
  weather_clear: {
    es: ['El cielo se despeja. Ya no hay excusas.', 'Cielo limpio. Lo único que apesta aquí soy yo.'],
    en: ['The sky clears. No more excuses.', 'Clear skies. The only thing that stinks here is me.'],
  },
  weather_rain: {
    es: ['Lluvia. Lavará la sangre… pero no los errores.', 'Llueve. Los de Fuego ya pueden ir rezando.'],
    en: ['Rain. It will wash away the blood… but not the mistakes.', 'It is raining. Fire types can start praying.'],
  },
  weather_sun: {
    es: ['Sol abrasador. Que se cuezan los que se quedan quietos.', 'Día soleado. El fuego tiene hambre.'],
    en: ['Scorching sun. Let those who stand still bake.', 'Sunny day. The fire is hungry.'],
  },
  weather_hail: {
    es: ['Granizo. Hasta el cielo quiere haceros daño.', 'Cae granizo. Cubríos… si podéis.'],
    en: ['Hail. Even the sky wants to hurt you.', 'Hail is falling. Take cover… if you can.'],
  },
  weather_sand: {
    es: ['Tormenta de arena. Ahora apuntaréis a ciegas.', 'Arena en los ojos. Igual que en la vida.'],
    en: ['Sandstorm. Now you aim blind.', 'Sand in your eyes. Just like in life.'],
  },
  weather_fog: {
    es: ['Niebla. No veréis venir el golpe. Ni yo os avisaré.', 'Llega la niebla. Mi tiempo favorito.'],
    en: ['Fog. You will not see the hit coming. Nor will I warn you.', 'The fog rolls in. My favourite weather.'],
  },
  weather_gale: {
    es: ['Vendaval. El viento ha decidido jugar contra ti.', 'Viento fuerte. Calcula bien… o vuela.'],
    en: ['Gale. The wind has decided to play against you.', 'Strong wind. Calculate well… or fly.'],
  },
  match_found: {
    es: ['Rival encontrado. Otro jugador ha caído en mi trampa.', 'Tenemos contrincante. Que pase al tablero.'],
    en: ['Opponent found. Another player has fallen into my trap.', 'We have a challenger. Let them step onto the board.'],
  },
  all_ready: {
    es: ['Todos listos. Ya no podéis echaros atrás.', 'Estáis todos. Cerrad la puerta al salir… si salís.'],
    en: ['Everyone is ready. You cannot back out now.', 'You are all here. Close the door on your way out… if you get out.'],
  },
  achievement: {
    es: ['Un logro. Te estás ganando mi respeto.', 'Lo he apuntado en mi libreta. Bien hecho.'],
    en: ['An achievement. You are earning my respect.', 'I wrote it down in my notebook. Well done.'],
  },
  level_up: {
    es: ['Subes de nivel. Más fuerte… y más interesante para mí.', 'Nuevo nivel. El juego se adapta a ti.'],
    en: ['You level up. Stronger… and more interesting to me.', 'New level. The game adapts to you.'],
  },
  new_creature: {
    es: ['Un nuevo gusano se une. Otro alma para mi tablero.', 'Nuevo Poké-Worm. Trátalo bien: lo vas a necesitar.'],
    en: ['A new worm joins. Another soul for my board.', 'New Poké-Worm. Treat it well: you will need it.'],
  },
  daily_done: {
    es: ['Reto diario superado. Mañana tendré otro preparado.', 'Has pasado la prueba de hoy. Descansa. Mañana, más.'],
    en: ['Daily challenge beaten. Tomorrow I will have another ready.', 'You passed today’s test. Rest. Tomorrow, more.'],
  },
  rank_up: {
    es: ['Subes de rango. Cuanto más alto, más dura la caída.', 'Ascenso. Los de arriba ya saben tu nombre.'],
    en: ['You rank up. The higher you go, the harder the fall.', 'Promotion. Those at the top now know your name.'],
  },
  rank_down: {
    es: ['Bajas de rango. Caer también enseña.', 'Descenso. El juego te ha medido y te ha encontrado escaso.'],
    en: ['You rank down. Falling also teaches.', 'Demotion. The game has measured you and found you wanting.'],
  },
};

const lastPicked = new Map<NarratorCueId, number>();

/**
 * Deterministic random source from values every player of a match shares (match seed, turn, cue):
 * online, each client picks Gloomworm's line locally, so a plain Math.random gave every player a
 * different line for the same miss. FNV-1a hash + mulberry32.
 */
export function sharedLineRng(...parts: readonly (string | number)[]): () => number {
  let h = 0x811c9dc5;
  const text = parts.join('|');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A line for this cue, never the same one twice in a row. */
export function pickGamemasterLine(
  cue: NarratorCueId,
  language: 'es' | 'en' = 'es',
  rand: () => number = Math.random,
): string {
  const pool = GAMEMASTER_LINES[cue]?.[language] ?? GAMEMASTER_LINES[cue]?.es ?? [];
  if (pool.length === 0) return '';
  let idx = Math.floor(rand() * pool.length) % pool.length;
  if (pool.length > 1 && idx === lastPicked.get(cue)) idx = (idx + 1) % pool.length;
  lastPicked.set(cue, idx);
  return pool[idx];
}
