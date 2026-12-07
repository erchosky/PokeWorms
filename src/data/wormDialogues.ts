import { PokemonSkinId } from './pokemonSkins';
import { ElementType } from './typeChart';

export const SPECIES_TURN_QUIPS: Record<PokemonSkinId, readonly string[]> = {
  charizorm: [
    '¡RESPETAD MI AUTORIDAD!',
    '¡Te voy a asar como a los padres de Scott Tenorman!',
    '¡Huelo a churrasco y a lágrimas de niño rata!',
    '¡Esto es Kanto libre, puedo quemarte si quiero!',
    '¡A la brasa y sin vaselina!',
  ],
  blastworm: [
    '¡Cañones listos, pringados!',
    '¡Te mando al agua más rápido que un meme viejo!',
    '¡Que os den, yo tengo gafas de sol!',
    "¡Hidro-chorrazo en toda la jeta, m'kay!",
    '¡Ponte flotador, campeón!',
  ],
  venuworm: [
    '¡Granja Tegridad presenta: Bomba Germen!',
    '¿Alguien quiere una toalla... o un pepinazo?',
    '¡Esto tiene 100% Tegridad y 0% piedad!',
    '¡A comer lechuga explosiva, hippies!',
    '¡Hierba buena, explosión mejor!',
  ],
  pikaworm: [
    '¡Pika-JÓDETE!',
    '¡Más rápido que tu ex bloqueándote!',
    '¡Chispazo directo a la dignidad!',
    '¡Calma, chaval, que solo son 100.000 voltios!',
    '¡Soy el favorito de Nintendo, respétame!',
  ],
  gengworm: [
    '¡Jejeje... me voy a cagar en tu turno!',
    '¡Saluda a las sombras, gilipollas!',
    '¡Que te folle un Haunter, colega!',
    '¡Te robé el alma y la dignidad!',
    '¡Boo! ¿Te has manchado los calzoncillos?',
  ],
  snorworm: [
    '¡NO ESTOY GORDO, SOY DE HUESOS ANCHOS!',
    '¡Me habéis jodido la siesta, cabrones!',
    '¡Que os den, yo me voy a mi casa... tras disparar!',
    '¡Traedme Cheesy Poofs o reviento el mapa!',
    '¡Mi culo tiene más gravedad que tu futuro!',
  ],
  machworm: [
    '¡Cuatro puños y CERO autocontrol!',
    '¡Creía que esto era un país libre, ¿no?!',
    '¡Ven aquí que te arreglo la cara a hostias!',
    '¡Modo Randy Marsh sin camiseta ACTIVADO!',
    '¡Toma bateo en los huevos!',
  ],
  mewtworm: [
    '¡Patéticos mortales con IQ de piedra!',
    '¡Os voy a borrar hasta el historial del navegador!',
    '¡Clonado para aguantar a tanto manco...!',
    '¡Siente la presión fiscal y psíquica!',
    '¡Qué panda de inútiles, de verdad!',
  ],
  tyranworm: [
    '¡Aplastamiento total, niñatos!',
    '¡Más duro que el pan de anteayer!',
    '¡Me la suda tu explosión, tengo Piel Dura!',
    '¡Voy a dejar esto peor que el baño de un festival!',
    '¡Quítate o te hago tortilla!',
  ],
  dragoworm: [
    '¡Con cariño dracónico y mala hostia!',
    '¡Lluvia de meteoros para toda la familia!',
    '¡Pareces majo, qué pena que vayas a explotar!',
    '¡Correo exprés: un pepinazo en tu cara!',
    '¡Cuidado arriba, que hoy no perdono!',
  ],
  alakaworm: [
    '¡He calculado 14.000 futuros y en todos pringas!',
    '¡Te doblo la cuchara y las costillas!',
    '¡Mi IQ supera el de toda tu sala junta!',
  ],
  amphaworm: [
    '¡Enciendo las largas y te frío el cerebro!',
    '¡Oveja eléctrica, hostia galáctica!',
    '¡Mírame a la cola... BOOM!',
  ],
  arcaworm: [
    '¡Buen chico mis cojones, toma fuego!',
    '¡Te alcanzo antes de que llores!',
    '¡Guau guau, cabrón!',
  ],
  blaziworm: [
    '¡Pollo asado el que te voy a dejar a ti!',
    '¡Patada llameante directo a los dientes!',
    '¡Artes marciales y mala leche!',
  ],
  celeworm: [
    '¡Vengo del futuro: spoiler, pierdes!',
    '¡Cebolla mágica con licencia para matar!',
    '¡A reciclar... tus restos!',
  ],
  cerulworm: [
    '¡Espadas en llamas y cero terapia!',
    '¡Vengo muy edgy y muy armado!',
    '¡Te parto en dos como la factura de la luz!',
  ],
  chandelworm: [
    '¡Alguien pidió iluminación... mortal!',
    '¡Quemo almas y cobro IVA!',
    '¡Apaga la luz que te duermo!',
  ],
  corvikworm: [
    '¡Uber aéreo con servicio de bombardeo!',
    '¡Blindaje de acero y corazón de piedra!',
    '¡Sube que te llevo... al fondo del mar!',
  ],
  eeveeworm: [
    '¡Soy mono hasta que saco el bazooka!',
    '¡Barato en puntos, caro en traumas!',
    '¡Puedo evolucionar en tu peor pesadilla!',
  ],
  flygaworm: [
    '¡Gafas molonas y cero respeto por el suelo!',
    '¡Desde el aire se apunta mejor a los mancos!',
    '¡Tormenta de arena y a volar!',
  ],
  gardeworm: [
    '¡Con toda educación: vete a tomar por saco!',
    '¡Un agujero negro de cortesía para ti!',
    '¡Elegancia psíquica y violencia gratuita!',
  ],
  gompworm: [
    '¡Música de piano de Cynthia activada!',
    '¡Tiburón terrestre en dirección a tu cara!',
    '¡A masticar cráteres!',
  ],
  greniworm: [
    '¡Ninja de agua, puñalada trapera!',
    '¡Salto el doble que tú y fallo la mitad!',
    '¡Shuriken de agua directo al orgullo!',
  ],
  gyaraworm: [
    '¿Quién se reía del Magikarp ahora, eh?!',
    '¡Furia marina desatada, pringados!',
    '¡Os voy a hundir el mapa entero!',
  ],
  incineworm: [
    '¡Lucha libre ilegal y fuego en el cinturón!',
    '¡Te hago un suplex hasta el agua!',
    '¡El público me adora y a ti te abuchea!',
  ],
  jigglyworm: [
    '¡Si fallas te pinto bigotes en la cara!',
    '¡Floto como un globo, pego como un ladrillo!',
    '¡Lalaaa... BOOM!',
  ],
  lucaworm: [
    '¡Siento tu aura... hueles a miedo!',
    '¡Esfera Aural directa a la autoestima!',
    '¡Cuanto menos HP, más te reviento!',
  ],
  metaworm: [
    '¡Superordenador calculando tu funeral!',
    '¡Cuatro cerebros y cero piedad!',
    '¡Acero puro contra tu cara blanda!',
  ],
  mimiworm: [
    '¡No mires debajo del disfraz, cotilla!',
    '¡El primer golpe me la suda!',
    '¡Solo quiero amigos... muertos!',
  ],
  onixworm: [
    '¡Mueve esto si tienes huevos!',
    '¡Puro granito y cero cintura!',
    '¡Soy una pared con mala hostia!',
  ],
  psyduworm: [
    '¡Ayyy mi cabeza... QUE OS JODAN A TODOS!',
    '¡Con esta migraña os vuelo el mapa!',
    '¡Psyyy... qué dolor de cráneo, joder!',
  ],
  rayquaworm: [
    '¡Silencio, lagartijas, llegó el jefe!',
    '¡Bajé del cielo porque dais vergüenza!',
    '¡Ascenso Draco y a dormir!',
  ],
  sceptiworm: [
    '¡Rápido, verde y con más filo que tu cuñado!',
    '¡Te podo la barra de vida en un segundo!',
    '¡A correr, que llego antes que tú!',
  ],
  scizoworm: [
    '¡Pinzas rojas, recorte de presupuesto!',
    '¡Acero quirúrgico en tu gepeto!',
    '¡Te dejo tieso de un puño bala!',
  ],
  serpeworm: [
    '¡Plebeyos, apartaos de mi vista!',
    '¡Elegancia vegetal y desprecio absoluto!',
    '¡Ni brazos necesito para humillarte!',
  ],
  sylveworm: [
    '¡Lazos cuquis, paliza brutal!',
    '¡Los dragones me tienen pánico!',
    '¡Me curo y te reviento con una sonrisa!',
  ],
  togeworm: [
    '¡Paz, amor y artillería pesada!',
    '¡Floto feliz sobre tus lágrimas!',
    '¡Toma bendición explosiva!',
  ],
  torterworm: [
    '¡Traigo mi propio parque y tu tumba!',
    '¡No me mueve ni un huracán!',
    '¡Terremoto con sombra incluida!',
  ],
  typhworm: [
    '¡Cuello en llamas, paciencia agotada!',
    '¡Estallido volcánico a domicilio!',
    '¡Hoy cenamos ceniza!',
  ],
  zapworm: [
    '¡Trueno legendario con recargo!',
    '¡El cielo es mío, pringados!',
    '¡A ver si con 200.000 voltios espabilas!',
  ],
};

export const MISSED_SHOT_QUIPS: readonly string[] = [
  '¡Jajaja, menudo manco de mierda!',
  '¿Apuntabas a tu dignidad? ¡Porque tampoco está!',
  '¡Fallaste más que una escopeta de feria!',
  '¡Cómprate unas gafas y dos manos nuevas!',
  "¡M'kay, disparar al aire es malo, m'kay!",
  '¡Joder, ni mi abuela ciega falla eso!',
  '¡Eso ha dolido... pero de vergüenza ajena!',
  '¡Buen tiro... si jugaras para nuestro equipo!',
  '¡Bro, hasta un Magikarp con resaca apunta mejor!',
  '¡Has gastado un turno entero para decorar el cielo, genio!',
  '¡Pero qué cojones estás mirando, el tutorial?!',
];

export const HURT_QUIPS: readonly string[] = [
  '¡Hijo de puta, eso pica!',
  '¡Oye, respeta mi espacio personal!',
  '¡Me cago en tu árbol genealógico!',
  '¡Ayyy mis riñones de gusano!',
  '¡Te vas a enterar cuando sea mi turno, cabrón!',
  '¡Llamad a mi abogado, esto es abuso!',
  '¡Chúpame las bolas, qué dolor!',
  '¡Eh, a la cara no, que vivo de esto!',
  '¡Esto en el Centro Pokémon no entra por la Seguridad Social!',
  '¡Me cago en la madre que parió a tu bazooka!',
  '¡Ayyy! ¡Alguien que llame a la enfermera Joy, joder!',
];

export const FRIENDLY_FIRE_QUIPS: readonly string[] = [
  '¡SOY DE TU EQUIPO, SUBNORMAL!',
  '¡Traición nivel Cartman!',
  '¡Aprende a apuntar antes de tocar el teclado!',
  '¡Fuego amigo! ¡Te voy a reportar por tolai!',
  '¡Genio, que llevamos el mismo color!',
  '¡Para amigos así, prefiero jugar con bots!',
  '¡Me cago en tu estampa, ¿eres daltónico o solo gilipollas?!',
  '¡Te juro por Arceus que en la siguiente te tiro al agua!',
];

export const FLYING_PANIC_QUIPS: readonly string[] = [
  '¡ME CAGO EN TODOOO!',
  '¡QUE NO SÉ NADAAAR, CABRONES!',
  '¡MAMÁÁÁ, DILE A TIMMY QUE ME RECOJA!',
  '¡MI VIDA PASA ANTE MIS OJOS... QUÉ TRISTE!',
  '¡WIIII... NO, JODER, PARAAAA!',
  '¡VOY A DEMANDAR A LA GRAVEDAD!',
  '¡SOY UN POKÉMON DE TIERRA, NO UN PUTO PATO!',
  '¡QUE ALGUIEN USE LÁTIGO CEPA, HOSTIAAA!',
];

export const LAST_WORDS_QUIPS: readonly string[] = [
  '¡Oh Dios mío... soy el Kenny de esta partida!',
  '¡Borrad mi historial del navegador...!',
  '¡Que os den a todos, yo me voy a mi casa!',
  '¡Decidle a mi madre... que los otros hacían trampa!',
  '¡Me voy al cielo de los píxeles, cabrones!',
  '¡Esto en mi pueblo es tarjeta roja!',
  '¡Malditos bastardos, matasteis a un icono!',
  '¡Al menos no muero siendo manco!',
  '¡Mi lápida os va a caer en la puta cabeza, recordadlo!',
  '¡Nos vemos en Torre Lavanda, hijos de puta!',
];

export const VICTORY_TAUNT_QUIPS: readonly string[] = [
  '¡RESPETAD MI AUTORIDAD, PRINGADOS!',
  '¡EZ, tutorial completado, siguiente!',
  '¡A llorar a la guardería Pokémon!',
  '¡100% Tegridad, 0% rival!',
  '¡A mamarla todos, somos los campeones!',
  '¡Llamad a la ambulancia... pero no para mí!',
  '¡Vuestros padres deberían quitaros la Pokédex!',
  '¡Vaya paliza, ni en South Park hay tanta crueldad!',
];

export const AIM_PANIC_QUIPS: readonly string[] = [
  '¡Eh, apunta a otro lado, psicópata!',
  '¡NO ME APUNTES A MÍ, QUE TENGO FAMILIA!',
  '¡Tranquilo, podemos hablarlo como adultos!',
  '¡Ay ay ay, que me la va a liar!',
  '¡Eh cabrón, que solo tengo 12 años Pokémon!',
];

export const FIRE_REACTION_QUIPS: readonly string[] = [
  '¡ME HAS QUEMADO EL BOSQUE, PIRÓMANO!',
  '¡Que alguien llame a los bomberos, hostia!',
  '¡Huele a churrasco y no me gusta!',
  '¡Me arde el culo más que un kebab a las 4 de la mañana!',
];

export const GRUDGE_TRIGGER_QUIPS: readonly string[] = [
  '¡Ya van dos veces! ¡AHORA ES PERSONAL!',
  '¡Te tengo en mi lista negra, cabrón!',
  '¡RENCOR ACTIVADO! ¡Prepárate que vas a cobrar!',
  '¡Te voy a hacer un chili con tus amigos, estilo Cartman!',
];

export const TEAMMATE_KO_QUIPS: readonly string[] = [
  '¡Oh Dios mío, han matado a {ally}! ¡Hijos de puta!',
  '¡Esto va por {ally}, cabrones sin alma!',
  '¡Me cago en todo, {ally} me debía 20 pavos!',
  '¡Pobre {ally}... al menos ahora me quedo su botiquín!',
  '¡Han reventado a {ally}! ¡Ahora voy sin frenos, hostia!',
];

export const TYPE_RIVALRY_QUIPS: Partial<Record<`${ElementType}_vs_${ElementType}`, readonly string[]>> = {
  fire_vs_grass: [
    '¡A fumar lechuga, hippie de mierda!',
    '¡Fuego contra Planta: barbacoa vegana gratis!',
  ],
  water_vs_fire: [
    '¡Te voy a apagar el mechero de un manguerazo, pringado!',
    '¡Chorro de agua directo a tu ego en llamas!',
  ],
  grass_vs_water: [
    '¡A chupar agua, pescadito de mierda!',
    '¡Te voy a plantar un huerto encima de la cara!',
  ],
  electric_vs_water: [
    '¡Tostadora en la bañera, clásico de South Park!',
    '¡Sardina frita a 100.000 voltios, cabrón!',
  ],
  ghost_vs_psychic: [
    '¡Tanto cerebro y te cagas con un fantasma!',
    '¡Bú, listillo! ¡Tu IQ no te salva de esta!',
  ],
  dragon_vs_dragon: [
    '¡Aquí solo cabe un lagarto con esteroides!',
    '¡Duelo de dragones: el que pierda es un Charizard sin alas!',
  ],
  fighting_vs_rock: [
    '¡Te voy a partir las piedras a hostia limpia!',
    '¡Roca mis cojones, toma puñetazo!',
  ],
  fire_vs_water: [
    '¡Me suda el tipo Agua, te quemo igual por chulo!',
  ],
};

export function pickRivalryQuip(
  attackerType: ElementType,
  targetType: ElementType,
  rand: () => number,
): string | null {
  const key = `${attackerType}_vs_${targetType}` as `${ElementType}_vs_${ElementType}`;
  const list = TYPE_RIVALRY_QUIPS[key];
  if (!list || list.length === 0) return null;
  return pickQuip(list, rand);
}

const FAMILY_REPLACEMENTS: readonly [RegExp, string][] = [
  [/\bhijos? de puta\b/gi, 'caracoles'],
  [/\bme cago en\b/gi, 'rayos y centellas con'],
  [/\bcabrones?\b/gi, 'tunantes'],
  [/\bcabrón\b/gi, 'tunante'],
  [/\bgilipollas\b/gi, 'tontolaba'],
  [/\bsubnormal\b/gi, 'despistado'],
  [/\bque te folle\b/gi, 'que te persiga'],
  [/\bchúpame las bolas\b/gi, 'qué faena'],
  [/\bmierda\b/gi, 'porras'],
  [/\bjoder\b/gi, 'caramba'],
  [/\bjódete\b/gi, 'fastídiate'],
  [/\bjodidos?\b/gi, 'liados'],
  [/\bjodido\b/gi, 'estropeado'],
  [/\bjodan\b/gi, 'fastidien'],
  [/\bput[ao]s?\b/gi, 'dichoso'],
  [/\bhostias?\b/gi, 'tortazos'],
  [/\bcojones\b/gi, 'narices'],
  [/\bhuevos\b/gi, 'agallas'],
  [/\bculo\b/gi, 'trasero'],
  [/\bperras\b/gi, 'colegas'],
  [/\bmamarla\b/gi, 'dormir'],
  [/\bbastardos?\b/gi, 'bribones'],
  [/\bsuda\b/gi, 'da igual'],
];

/**
 * Applies optional family-friendly language filter to dialogues when enabled in Settings.
 */
export function filterDialogueText(text: string, familyFilterEnabled: boolean): string {
  if (!familyFilterEnabled) return text;
  let out = text;
  for (let i = 0; i < FAMILY_REPLACEMENTS.length; i++) {
    const [re, rep] = FAMILY_REPLACEMENTS[i];
    out = out.replace(re, rep);
  }
  return out;
}

export const EVOLUTION_QUIPS: readonly string[] = [
  '¡MEGA EVOLUCIÓN! ¡Ahora sí que estáis jodidos!',
  '¡Este ni siquiera es mi poder final, pringados!',
  '¡MODO DIOS ACTIVADO! ¡A correr!',
];

export const COMBO_QUIPS: readonly string[] = [
  '¡COMBO ELEMENTAL! ¡Ciencia, perras!',
  '¡Reacción en cadena de manual!',
  '¡Eso no sale en la Pokédex!',
];

export const TICKER_FRIENDLY_TEMPLATES: readonly string[] = [
  '💀 ¡FUEGO AMIGO! {attacker} acaba de traicionar a {victim} sin despeinarse.',
  '🤦 {attacker} le metió un pepinazo a su propio compi {victim}.',
  '🚨 {attacker} reportado por disparar a {victim} con el mismo color.',
];

export const TICKER_SUPER_EFFECTIVE_TEMPLATES: readonly string[] = [
  '⚡ ¡SÚPER EFICAZ! {attacker} borró {dmg} HP a {victim} de un viaje.',
  '💥 {attacker} le dio donde más duele a {victim} (-{dmg} HP).',
  '🔥 ¡CRÍTICO ELEMENTAL! {victim} se comió -{dmg} HP de {attacker}.',
];

export const TICKER_DROWN_TEMPLATES: readonly string[] = [
  '🌊 ¡{name} se fue a nadar con los Magikarp!',
  '🏊 {name} descubrió demasiado tarde que no sabe nadar.',
  '💦 ¡Splash! {name} ahora vive en el fondo del mapa.',
];

export const TICKER_KO_TEMPLATES: readonly string[] = [
  '☠️ ¡{name} ha pasado a mejor vida (y dejó lápida)!',
  '💥 ¡KO! {name} voló en mil píxeles de gloria.',
  '🪦 ¡Han matado a {name}! ¡Hijos de puta!',
];

export function formatTemplate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

export function pickQuip(list: readonly string[], rand: () => number): string {
  if (list.length === 0) return '¡Al ataque!';
  return list[Math.floor(rand() * list.length) % list.length];
}
