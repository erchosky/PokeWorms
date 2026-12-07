import { PokemonSkinId } from './pokemonSkins';
import { ElementType } from './typeChart';

/**
 * Irreverent, cynical, fast-paced comedy inspired by adult animated satire,
 * 100% focused on the absurdities of Pokémon + Worms artillery warfare.
 */
export const SPECIES_TURN_QUIPS: Record<PokemonSkinId, readonly string[]> = {
  charizorm: [
    '¡Soy el favorito del estudio y ni siquiera soy Dragón!',
    '¡Llevo 30 años cargando esta franquicia y me ponen con gusanos!',
    '¡Te voy a dejar más tostado que la tarjeta del Profesor Oak!',
    '¡Si me tiras una piedrecita lloro, pero antes te calcino!',
    '¡Tres formas especiales y aún tengo que usar bazooka!',
    '¡Huele a barbacoa ilegal en Ruta 1!',
  ],
  blastworm: [
    '¡Dos cañones en la espalda y el gobierno de Kanto no dice nada!',
    '¡Te mando al agua más rápido que un Magikarp a nivel 1!',
    '¡Gafas de sol puestas y cero remordimientos!',
    '¡Hidro-chorrazo a presión directo a tu barra de vida!',
    '¡A ver si aprendes a nadar, porque el suelo va a desaparecer!',
    '¡Me entrenó un chaval de diez años y mira qué psicópata salí!',
  ],
  venuworm: [
    '¡Una flor gigante en la espalda y os creéis que soy pacifista!',
    '¡Bomba Germen orgánica, ecológica y muy cabrona!',
    '¡Nadie me elige primero, así que hoy os exploto a todos!',
    '¡A comer polen explosivo y a callar!',
    '¡Fotosíntesis terminada: ahora toca demolición!',
    '¡Látigo Cepa para subir, cráter gigante para bajaros los humos!',
  ],
  pikaworm: [
    '¡Pika-JÓDETE, que tengo contrato vitalicio de mascota!',
    '¡Si me derrotas te caen tres demandas de derechos de autor!',
    '¡Chispazo de 100.000 voltios directo a tu dignidad!',
    '¡Ni en broma entro en esa Pokéball de dos metros cuadrados!',
    '¡Pequeño, amarillo y con cero control de la ira!',
    '¡Me niego a evolucionar y aún así os paso por encima!',
  ],
  gengworm: [
    '¡Jejeje... me escondí en tu sombra y te robé el botiquín!',
    '¡Para qué quieres vivir si en Torre Lavanda hay sitio!',
    '¡Soy un fantasma, me la suda la gravedad y tu estrategia!',
    '¡Te voy a bajar la temperatura y la autoestima!',
    '¡Me intercambiaron por un cable y salí así de tarado!',
    '¡Bú! Tranquilo, lo que huele mal es tu puntería!',
  ],
  snorworm: [
    '¡NO ESTOY GORDO, SOY UN BLOQUEO DE RUTA CERTIFICADO!',
    '¡Necesitáis una Pokéflauta para despertarme y un misil para moverme!',
    '¡Me habéis jodido la siesta de seis meses, cabrones!',
    '¡Como no caiga una caja de bayas reviento el mapa entero!',
    '¡Peso más que toda tu estrategia junta!',
    '¡Dormir 18 horas y reventar gusanos: el sueño de Kanto!',
  ],
  machworm: [
    '¡Cuatro brazos, un cinturón de pega y CERO autocontrol!',
    '¡El gimnasio estaba cerrado, así que entreno con tu cara!',
    '¡No necesito bazooka cuando tengo cuatro puños ilegales!',
    '¡Me hicieron mover rocas con Fuerza toda mi vida, ahora os toca!',
    '¡Bateo de Cola Férrea directo al fondo del océano!',
    '¡¿Quién pidió un ajuste quiropráctico a hostias?!',
  ],
  mewtworm: [
    '¡Me clonaron en un sótano para aguantar a tanto manco!',
    '¡Tengo poderes psíquicos y aún así no entiendo por qué apuntas al suelo!',
    '¡La existencia es absurda, pero volarte por los aires entretiene!',
    '¡Tu cerebro ocupa menos que una Pokéball vacía!',
    '¡Creé mi propia isla y vosotros no sabéis ni saltar un cráter!',
    '¡Siente el trauma de laboratorio hecho proyectil!',
  ],
  tyranworm: [
    '¡Paso por aquí y se levanta tormenta de arena por puro ego!',
    '¡Más duro que un cráter de piedra y el doble de rencoroso!',
    '¡Me tragué una montaña para desayunar, imagina qué haré contigo!',
    '¡Si me pegas con Lucha me enfado; si no, también!',
    '¡Piel Dura activada: tus explosiones me hacen cosquillas!',
    '¡Voy a dejar este mapa como un parking sin asfaltar!',
  ],
  dragoworm: [
    '¡Parece que soy majo hasta que te cae un Cometa Draco en la nuca!',
    '¡Cartero exprés: paquete de 65 de daño sin acuse de recibo!',
    '¡Sonrío mientras borro tu isla del mapa!',
    '¡Dos metros de barriga y pura violencia aérea!',
    '¡Cuidado arriba, que hoy reparto meteoritos con IVA!',
    '¡Un dragón adorable con antecedentes penales en Johto!',
  ],
  alakaworm: [
    '¡Tengo 5.000 de IQ y las dos cucharas listas para cenarte!',
    '¡He calculado 14.000 trayectorias y en todas acabas ahogado!',
    '¡Me duele la espalda de cargar este cerebro... y esta partida!',
    '¡Si te teletransporto al agua es por pura ciencia!',
    '¡Tanto estudiar en Ciudad Azafrán para pelear contra gusanos!',
    '¡Te doblo la cuchara, el viento y las costillas!',
  ],
  amphaworm: [
    '¡Antes iluminaba un faro y ahora frío gusanos por horas!',
    '¡Oveja depilada, voltaje al máximo y mala leche!',
    '¡Enciendo las luces largas y te borro la barra de vida!',
    '¡Mírame a la cola... sí, esa bolita roja es tu funeral!',
    '¡Me quitaron la lana y me dejaron solo rencor eléctrico!',
    '¡A 150.000 voltios hasta el barro conduce!',
  ],
  arcaworm: [
    '¡¿Buen chico?! ¡El único collar que llevo es de pólvora!',
    '¡Corro más que tu viento a favor y muerdo el doble!',
    '¡Dicen que soy legendario en la Pokédex y cobro salario mínimo!',
    '¡Voy a olfatear dónde te escondes... y a volar ese túnel!',
    '¡Guau guau, pringado, toma Lanzallamas a bocajarro!',
    '¡Perro policía retirado por exceso de explosivos!',
  ],
  blaziworm: [
    '¡Pollo asado el que te voy a dejar a ti en este turno!',
    '¡Salto edificios de 30 pisos y me atasco en un bordillo de 9 px!',
    '¡Patada ígnea directa a tu orgullo de entrenador!',
    '¡Artes marciales, plumas en llamas y cero deportividad!',
    '¡Velocidad Impulso: antes de que pestañees ya estás en el agua!',
    '¡Soy un gallo de pelea con licencia de artillería!',
  ],
  celeworm: [
    '¡Vengo del futuro: spoiler, pierdes por fallo de viento!',
    '¡Cebolla del tiempo con licencia para alterar tu esperanza de vida!',
    '¡Viajé tres siglos atrás solo para ver ese tiro horrible!',
    '¡Me curo en el bosque y te reciclo en el cráter!',
    '¡Guardián del bosque sí, pero los explosivos son biodegradables!',
    '¡En otra línea temporal ya te habías rendido!',
  ],
  cerulworm: [
    '¡Dos espadas en llamas y cero sesiones de terapia!',
    '¡Mi armadura está llena de rencor antiguo y pólvora fresca!',
    '¡Soy tan dramático que apunto mirando al suelo!',
    '¡Te parto la plataforma en dos como la factura de la luz!',
    '¡No es una fase, mamá, soy Fuego-Fantasma!',
    '¡Siente el filo del drama adolescente con daño de área!',
  ],
  chandelworm: [
    '¡Alguien pidió iluminación ambiental... a base de quemar almas!',
    '¡Candelabro de mansión encantada con muy malas pulgas!',
    '¡Tu alma da para tres horas de luz de bajo consumo!',
    '¡Apago la luz, enciendo la mecha y a dormir!',
    '¡El seguro del Centro Pokémon no cubre posesión de lámpara!',
    '¡Soy literalmente un mueble y aún así apunto mejor que tú!',
  ],
  corvikworm: [
    '¡Taxi aéreo de Galar: parada final en el fondo del mar!',
    '¡Blindaje de acero puro y mirada de pájaro cabreado!',
    '¡Me retiraron del servicio de taxi por lanzar bombas a los clientes!',
    '¡Tus proyectiles me rebotan en el chasis!',
    '¡Sube a bordo, que hoy el billete es solo de ida!',
    '¡Cuervo metálico con alergia a los gusanos blandos!',
  ],
  eeveeworm: [
    '¡Ocho evoluciones posibles y elegí la de terrorista con bazooka!',
    '¡Soy adorable hasta que saco el Hiperrayo del bolsillo!',
    '¡Me costaste pocos puntos en el draft y te voy a salir carísimo!',
    '¡Todos me quieren por mono, nadie espera el bombardeo!',
    '¡Sin piedra evolutiva, pero con mucha pólvora!',
    '¡La mascota más peligrosa de todo el Centro Comercial!',
  ],
  flygaworm: [
    '¡Gafas de aviador integradas y cero respeto por la gravedad!',
    '¡Me dejaron sin Mega Evolución y lo pago con vosotros!',
    '¡Tormenta de arena en la cara y misil por la espalda!',
    '¡Desde el aire todos parecéis hormigas a punto de caer!',
    '¡El dragón del desierto no pide permiso para bombardear!',
    '¡¿Quien necesita suelo cuando puede volar... hasta que le dan?!',
  ],
  gardeworm: [
    '¡Con toda la educación del mundo: vete a la mierda!',
    '¡Creo un mini agujero negro y ni se me despeina el flequillo!',
    '¡Elegancia psíquica, buenos modales y destrucción masiva!',
    '¡He leído tu mente: vas a fallar este ángulo por 20 grados!',
    '¡No me obligues a mancharme el vestido de pólvora!',
    '¡Siento emociones ajenas y la tuya ahora mismo es pánico!',
  ],
  gompworm: [
    '¡Suena el piano de Cynthia y ya te tiemblan las rodillas!',
    '¡Tiburón de tierra a Mach 1 directo a tu escondite!',
    '¡Tu peor pesadilla de Sinnoh ahora lleva lanzacohetes!',
    '¡A masticar cráteres y equipos enteros!',
    '¡Si me sacas un tipo Hielo me pongo nervioso, aviso!',
    '¡Velocidad de caza, mordisco de excavadora!',
  ],
  greniworm: [
    '¡Ninja rana con bufanda de lengua y cero escrúpulos!',
    '¡Salto el doble que tú y aún así me sobra estamina!',
    '¡Shuriken de agua directo a tu barra de orgullo!',
    '¡Hago parkour por tus cráteres mientras recargas!',
    '¡Silencioso como una sombra, ruidoso como una granada!',
    '¡Si fallo fue un clon de agua, el bueno viene ahora!',
  ],
  gyaraworm: [
    '¡¿Quién se reía del Magikarp a nivel 19 ahora, eh?!',
    '¡Seis años haciendo Salpicadura y por fin tengo bazooka!',
    '¡Una chispa me mata, así que os reviento antes de que carguéis!',
    '¡Furia marina desatada: hoy no queda isla en pie!',
    '¡Mi psicólogo dice que canalice la ira... en explosivos!',
    '¡Os voy a hundir el mapa y la moral a la vez!',
  ],
  incineworm: [
    '¡Lucha libre sin árbitro y cinturón lanzallamas!',
    '¡Intimidación activada: ya te bajó el ataque y la autoestima!',
    '¡El público de Alola me adora y a ti te tiran sillas!',
    '¡Te voy a hacer un suplex desde la cima hasta el agua!',
    '¡El villano favorito del competitivo ahora en 2D!',
    '¡Pose dramática, fuego ilegal y a la lona!',
  ],
  jigglyworm: [
    '¡Si te duermes con mi canto te pinto bigotes y te pongo una mina!',
    '¡Floto como un globo, pego como un ladrillo rosa!',
    '¡Micrófono en mano y granada en la otra!',
    '¡Lalaaa... ¡DESPIERTA QUE VIENE EL MISIL!!',
    '¡Nadie respeta al globo rosa hasta que vuela medio mapa!',
    '¡Peso pluma, rencor peso pesado!',
  ],
  lucaworm: [
    '¡Siento tu aura... huele a miedo y a mala puntería!',
    '¡Cuanta menos vida me quede, más fuerte te reviento!',
    '¡Esfera Aural sin necesidad de mirar el viento!',
    '¡Honor marcial sí, pero si caes al agua me río igual!',
    '¡He meditado tres horas para decidir qué arma duele más!',
    '¡Acero, Lucha y complejo de protagonista de película!',
  ],
  metaworm: [
    '¡Cuatro cerebros en paralelo calculando tu funeral exacto!',
    '¡Superordenador de acero y aún así el viento me trolea!',
    '¡Analizando tu jugada... resultado: vergüenza ajena!',
    '¡Peso media tonelada, buena suerte moviéndome un píxel!',
    '¡Brazos hidráulicos, cero empatía y precisión quirúrgica!',
    '¡Soy un tanque con patas y título universitario!',
  ],
  mimiworm: [
    '¡No mires debajo del trapo o te da un infarto fulminante!',
    '¡Mi Disfraz aguanta el primer pepinazo, pringado!',
    '¡Solo quiero ser querido... y reventar a ese Pikachu!',
    '¡Me cosí este disfraz con odio y pegamento de barra!',
    '¡Se me torció el cuello, pero la puntería va fina!',
    '¡Pega primero si te atreves, que me da la risa!',
  ],
  onixworm: [
    '¡Ocho metros de piedra y menos ataque que un Oddish, pero hoy llevo armas!',
    '¡Mueve esta mole si tienes huevos y suficiente pólvora!',
    '¡Brock me sacaba al nivel 14 y mirad dónde acabé!',
    '¡Soy una pared con mala hostia y cero cintura!',
    '¡Si me mojan me deshago, así que mantén el agua lejos!',
    '¡Granito puro con trauma de tipo Planta!',
  ],
  psyduworm: [
    '¡Ayyy mi cabeza... QUE OS JODAN A TODOS DE UNA VEZ!',
    '¡Con esta migraña os vuelo el mapa sin querer!',
    '¡Misty me dejó olvidado en la Pokéball y mirad qué jaqueca!',
    '¡Psyyy... si me duele un poco más rompo el escenario!',
    '¡No sé ni qué arma elegí, pero algo va a explotar!',
    '¡Un ibuprofeno o una explosión nuclear, lo que llegue antes!',
  ],
  rayquaworm: [
    '¡Bajé de la capa de ozono porque dais vergüenza ajena!',
    '¡Silencio, lagartijas, llegó el alquiler más caro del draft!',
    '¡El clima me obedece y vuestros turnos me aburren!',
    '¡Ascenso Draco y a recoger los pedazos del mapa!',
    '¡Llevo mil años comiendo meteoritos para aguantar esto!',
    '¡Cuando hablo yo, hasta Kyogre y Groudon se callan!',
  ],
  sceptiworm: [
    '¡Rápido, verde y con más filo que una factura del dentista!',
    '¡Te podo la barra de vida antes de que acabe el reloj!',
    '¡Palito en la boca, pose chula y bomba en la mochila!',
    '¡Hoja Aguda al cuello y retirada con estilo!',
    '¡A correr, que llego al otro lado del mapa en un turno!',
    '¡El ninja vegetal que nunca pidió permiso!',
  ],
  scizoworm: [
    '¡Pinzas rojas de acero: recorte de presupuesto en tu HP!',
    '¡Ni se te ocurra acercarme un mechero, que salgo ardiendo!',
    '¡Puño Bala directo al orgullo antes de que te muevas!',
    '¡Bicho metálico con acabado deportivo y cero piedad!',
    '¡Te dejo tieso con cirugía estética de pinza!',
    '¡Brillo más que tus posibilidades de remontar!',
  ],
  serpeworm: [
    '¡Plebeyos, apartaos de mi línea de tiro!',
    '¡Ni brazos necesito para humillaros en este mapa!',
    '¡Elegancia imperial, desprecio absoluto y pólvora fina!',
    '¡Qué vulgaridad de cráter... al menos muere con clase!',
    '¡Mirar por encima del hombro es mi pasiva secreta!',
    '¡Soy realeza vegetal rodeada de gusanos de barrio!',
  ],
  sylveworm: [
    '¡Lazos cuquis, sonrisa dulce y masacre de dragones!',
    '¡Los dragones tiemblan cuando saco las cintas y el bazooka!',
    '¡Me curo cada turno y te borro con purpurina explosiva!',
    '¡Demasiado mono para la cárcel, demasiado bestia para el mapa!',
    '¡Un abrazo con lazos... y 50 de daño en área!',
    '¡Hada sí, inofensiva ni de coña!',
  ],
  togeworm: [
    '¡Paz, amor, felicidad y bombardeo de saturación!',
    '¡Floto feliz sobre los cráteres de tus sueños rotos!',
    '¡Dicha activada: hoy todos los críticos me salen a mí!',
    '¡Una sonrisa angelical y una granada sin anilla!',
    '¡Traigo bendiciones... en forma de lluvia de rayos!',
    '¡El pájaro de la paz con el arsenal hasta arriba!',
  ],
  torterworm: [
    '¡Traigo mi propio árbol, mi propia sombra y tu tumba!',
    '¡Un ecosistema entero encima y no me mueve ni un huracán!',
    '¡Cuidado con el Terremoto, que tiro la isla entera!',
    '¡Soy literalmente un parque público con lanzamisiles!',
    '¡Pisa mi césped otra vez y verás qué cráter te abro!',
    '¡Tortuga continente con paciencia agotada!',
  ],
  typhworm: [
    '¡Cuello en llamas, paciencia a cero y pólvora seca!',
    '¡Estallido volcánico a domicilio sin gastos de envío!',
    '¡Johto manda y hoy cenamos ceniza de rival!',
    '¡Cuando me enfado el mapa pasa de pradera a volcán!',
    '¡Un tejón pirómano con acceso libre a armas pesadas!',
    '¡Caliento motores y derrito tu plataforma!',
  ],
  zapworm: [
    '¡Trueno legendario con recargo por hora punta!',
    '¡El cielo es mío y tu pararrayos no funciona!',
    '¡Pájaro eléctrico con picos y cero modales!',
    '¡200.000 voltios directos a tu conexión Wi-Fi!',
    '¡Soy de los tres legendarios originales, muéstrate digno!',
    '¡Ojo con la lluvia, que mis rayos no fallan ni queriendo!',
  ],
  ludicoworm: [
    '¡Tranquilos todos, que hay bombardeo y buen rollo para repartir!',
    '¡Tengo los ojos rojos del viento de Kanto, te lo juro!',
    '¡Bailecito de sombrero y granada al rincón!',
    '¡Para qué correr si mi sombrero ya frena las esquirlas!',
    '¡Oye... ¿ese proyectil iba para ti o para el menú de bayas?!',
    '¡Cero estrés, máxima explosión orgánica!',
  ],
  gloomworm: [
    '¡Eeeeh... ¿ya me toca? Toma bomba y déjame en paz!',
    '¡Mi aroma espeso marea más que una Bomba Lodo!',
    '¡Bandana puesta, baba cayendo y puntería milagrosa!',
    '¡Llevo tres turnos sin pestañear y aún así te doy!',
    '¡No es humo de explosión, es mi ambientador natural!',
    '¡Qué pereza caminar... mejor te vuelo la isla desde aquí!',
  ],
};

export const MISSED_SHOT_QUIPS: readonly string[] = [
  '¡Jajaja, menudo manco de mierda!',
  '¿Apuntabas a un Pidgey invisible o qué?',
  '¡Fallaste más que un Ataque Furia con precisión bajada!',
  '¡Cómprate unas Gafas Elegidas y dos manos nuevas!',
  '¡Hasta un Zubat ciego en Cueva Celeste apunta mejor!',
  '¡Has gastado un turno entero para decorar el cielo, genio!',
  '¡Eso ha dolido... pero de vergüenza ajena!',
  '¡Buen tiro... si jugaras para nuestro equipo!',
  '¡Bro, hasta un Magikarp con resaca clava ese ángulo!',
  '¡El viento te ha troleado y yo me estoy partiendo!',
  '¡Pero qué cojones estás mirando, el tutorial de Oak?!',
  '¡Ni con Fijar Blanco le das a un Snorlax parado!',
];

export const HURT_QUIPS: readonly string[] = [
  '¡Hijo de puta, eso pica más que un Veneno Tóxico!',
  '¡Oye, respeta mi espacio personal de 32 píxeles!',
  '¡Esto en el Centro Pokémon no entra por la Seguridad Social!',
  '¡Ayyy mis riñones de gusano!',
  '¡Te vas a enterar cuando sea mi turno, cabrón!',
  '¡Llamad a la enfermera Joy, que hoy hay cola!',
  '¡Eh, a la cara no, que vivo de mis sprites!',
  '¡Me cago en la madre que parió a tu bazooka!',
  '¡Ese cráter me ha descuadrado la columna vertebral!',
  '¡Ni un Caramelo Raro me quita este hostión!',
  '¡Me has dejado a un suspiro de la Pokéball rota!',
  '¡Por Arceus, ¿qué coño le metes a esos proyectiles?!',
];

export const FRIENDLY_FIRE_QUIPS: readonly string[] = [
  '¡SOY DE TU EQUIPO, SUBNORMAL!',
  '¡Traición nivel Equipo Rocket!',
  '¡Aprende a leer el color de la barra antes de disparar!',
  '¡Fuego amigo! ¡Te voy a cambiar en el PC por un Rattata!',
  '¡Genio, que llevamos el mismo color de etiqueta!',
  '¡Para aliados así prefiero que me controle la CPU!',
  '¡¿Eres daltónico o te paga el equipo rival?!',
  '¡Te juro por Arceus que en la siguiente te mando al agua!',
  '¡En el gimnasio no te enseñaron lo que es un compañero?!',
];

export const FLYING_PANIC_QUIPS: readonly string[] = [
  '¡ME CAGO EN TODOOO, QUE NO SÉ NADAAAR!',
  '¡NO TENGO MO SURF, CABRONEEES!',
  '¡MI VIDA DE POKÉBALL PASA ANTE MIS OJOS!',
  '¡WIIII... NO, JODER, PARAAAA!',
  '¡VOY A DEMANDAR A LA GRAVEDAD DE ESTE MAPA!',
  '¡SOY TIPO TIERRA, EL AGUA ME MATA, HOSTIAAA!',
  '¡QUE ALGUIEN USE LÁTIGO CEPA O UNA CUERDA!',
  '¡EL PROFESOR OAK NUNCA ME AVISÓ DE ESTOOO!',
  '¡EL EQUIPO ROCKET DESPEGA DE NUEVOOO!',
];

export const LAST_WORDS_QUIPS: readonly string[] = [
  '¡Borrad mis IVs del PC antes de que los vea nadie...!',
  '¡Decidle a la enfermera Joy... que guarde camilla!',
  '¡Me voy al cielo de los píxeles, cabrones!',
  '¡Al menos no muero fallando a quemarropa!',
  '¡Mi lápida os va a caer en la cabeza, acordaos!',
  '¡Nos vemos en Torre Lavanda, hijos de puta!',
  '¡Esto en la Liga Kanto es tarjeta roja directa!',
  '¡Me niego a desmayarme... bueno, un poquito sí!',
  '¡Un chaval de diez años me mandó a morir por una medalla...!',
  '¡Malditos bastardos, os llevasteis a un shiny por dentro!',
];

export const VICTORY_TAUNT_QUIPS: readonly string[] = [
  '¡EZ, tutorial de Ruta 1 completado, siguiente!',
  '¡A llorar a la guardería Pokémon de Ciudad Celeste!',
  '¡Llamad a la ambulancia del Centro Pokémon... para ellos!',
  '¡Vuestros entrenadores deberían devolveros al PC!',
  '¡Medalla de artillería conseguida sin despeinarse!',
  '¡Ni la Liga Pokémon regala palizas tan baratas!',
  '¡A mamarla todos, somos los campeones del cráter!',
  '¡Con esta puntería no pasáis ni del primer gimnasio!',
];

export const AIM_PANIC_QUIPS: readonly string[] = [
  '¡Eh, apunta a otro lado, psicópata!',
  '¡NO ME APUNTES A MÍ, QUE AÚN NO EVOLUCIONÉ!',
  '¡Tranquilo, podemos arreglarlo con un intercambio!',
  '¡Ay ay ay, quita ese cañón de mi cara!',
  '¡Eh cabrón, que estoy al borde del agua!',
  '¡Tengo Banda Focus... bueno, creo que me la dejé en el PC!',
];

export const FIRE_REACTION_QUIPS: readonly string[] = [
  '¡ME HAS QUEMADO EL CÉSPED, PIRÓMANO!',
  '¡Que alguien use Pistola Agua, hostia!',
  '¡Huele a ensalada a la brasa y no me hace gracia!',
  '¡Me arde el culo más que el Volcán Canela!',
];

export const GRUDGE_TRIGGER_QUIPS: readonly string[] = [
  '¡Ya van dos veces! ¡AHORA ES PERSONAL!',
  '¡Te tengo apuntado en la Pokédex negra, cabrón!',
  '¡RENCOR ACTIVADO! ¡Prepárate que vas a cobrar doble!',
  '¡Dos golpes seguidos: ahora te persigo hasta el agua!',
];

export const TEAMMATE_KO_QUIPS: readonly string[] = [
  '¡Han reventado a {ally}! ¡Hijos de puta, os vais a enterar!',
  '¡Esto va por {ally}, cabrones sin corazón!',
  '¡Joder, {ally} me debía 500 Pokécuartos!',
  '¡Pobre {ally}... al menos ahora me quedo sus Restos!',
  '¡Habéis mandado a {ally} al Centro Pokémon! ¡Ahora voy sin frenos!',
  '¡Nooo, {ally}! ¡Era el único del equipo que sabía apuntar!',
];

/**
 * 34 elemental type matchups across all 10 game ElementTypes for sharp Pokémon-flavored trash talk.
 */
export const TYPE_RIVALRY_QUIPS: Partial<Record<`${ElementType}_vs_${ElementType}`, readonly string[]>> = {
  fire_vs_grass: [
    '¡Fuego contra Planta: barbacoa vegana gratis!',
    '¡Tus hojas secas piden cerilla a gritos!',
    '¡Tabla de tipos ×2, a llorar al invernadero!',
  ],
  fire_vs_water: [
    '¡Me suda el tipo Agua, te quemo igual por chulo!',
    '¡A ver si te evaporas antes que mi paciencia!',
  ],
  fire_vs_rock: [
    '¡Ya sé que resistes el Fuego, pero te tiro la piedra al mar!',
    '¡Te voy a hornear hasta que parezcas cerámica!',
  ],
  fire_vs_dragon: [
    '¡Fuego contra Dragón: a ver quién escupe más fuerte!',
    '¡Mucho dragón y aún así te vas al cráter!',
  ],
  fire_vs_ghost: [
    '¡Fuego fatuo contra fantasma: te exorcizo a lo bruto!',
    '¡A ver si ardes aunque ya estés muerto!',
  ],
  water_vs_fire: [
    '¡Te voy a apagar el mechero de un manguerazo, pringado!',
    '¡Chorro a presión directo a tu ego en llamas!',
    '¡Fuego contra Agua: hoy te vas remojado!',
  ],
  water_vs_rock: [
    '¡Un poco de agua y tus piedras se vuelven barro!',
    '¡Erosión acelerada ×2 en toda la cara!',
  ],
  water_vs_grass: [
    '¡Ya sé que bebes agua, pero a ver si tragas este bazookazo!',
    '¡Te voy a ahogar en exceso de riego, planta!',
  ],
  water_vs_electric: [
    '¡Antes de que me frías te mando de cabeza al océano!',
    '¡Agua contra Eléctrico: quién dispare primero gana!',
  ],
  grass_vs_water: [
    '¡A chupar agua, pescadito de mierda!',
    '¡Gracias por el riego, ahora toma Bomba Germen!',
    '¡Te voy a plantar un huerto encima de la cara!',
  ],
  grass_vs_rock: [
    '¡Mis raíces parten tus piedras como galletas!',
    '¡Roca contra Planta: hoy toca jardinería agresiva!',
  ],
  grass_vs_fire: [
    '¡Planta contra Fuego: o me salvo por ángulo o huelo a ceniza!',
    '¡El viento va a mi favor, pirómano!',
  ],
  electric_vs_water: [
    '¡Tostadora en la bañera, clásico de la tabla de tipos!',
    '¡Sardina frita a 100.000 voltios, cabrón!',
    '¡Mojado y delante de un Eléctrico: brillante idea!',
  ],
  electric_vs_rock: [
    '¡Ni tu armadura de piedra te libra de un cráter en los pies!',
    '¡Si no te fríe el rayo, te tira el agujero al agua!',
  ],
  electric_vs_dragon: [
    '¡Resistes los rayos, pero no resistes el fondo del mar!',
    '¡Alto voltaje directo a esas escamas de diva!',
  ],
  electric_vs_normal: [
    '¡Un calambrazo para despertarte del tutorial!',
    '¡Te voy a dejar los pelos de punta, tipo Normal!',
  ],
  ghost_vs_psychic: [
    '¡Tanto cerebro y te cagas con un fantasma!',
    '¡Bú, listillo! ¡Tu IQ de 5.000 no te salva de esta!',
  ],
  ghost_vs_ghost: [
    '¡Dos fantasmas dándose hostias: ya estamos muertos igual!',
    '¡En Torre Lavanda solo cabe uno de los dos!',
  ],
  ghost_vs_normal: [
    '¡Ni tus golpes normales me tocan, pringado!',
    '¡Inmune a lo aburrido, experto en sustos!',
  ],
  ghost_vs_fighting: [
    '¡Pega puñetazos al aire todo lo que quieras, fantasma aquí!',
    '¡Tanto gimnasio y tus puños me atraviesan!',
  ],
  psychic_vs_fighting: [
    '¡Mucho músculo y ni dos neuronas para esquivar!',
    '¡Te levanto con la mente antes de que alces el puño!',
  ],
  psychic_vs_ghost: [
    '¡Me das yuyu, pero hoy te exorcizo con artillería!',
    '¡Ciencia psíquica contra espectro de mercadillo!',
  ],
  psychic_vs_rock: [
    '¡Muevo montañas con la mente, imagina qué te hago a ti!',
    '¡Tanto peso y te levanto con dos dedos!',
  ],
  fighting_vs_rock: [
    '¡Te voy a partir las piedras a hostia limpia!',
    '¡Roca mis cojones, toma puñetazo ×2!',
  ],
  fighting_vs_normal: [
    '¡Tipo Normal delante de un Lucha: mala suerte, chaval!',
    '¡A repartir sopapos reglamentarios ×2!',
  ],
  fighting_vs_psychic: [
    '¡A ver si tu telequinesis frena un bateo a quemarropa!',
    '¡Mucho cerebro y cero aguante físico!',
  ],
  rock_vs_fire: [
    '¡Una piedrecita y se apaga tu drama de Fuego!',
    '¡Avalancha ×2 directa al mechero!',
  ],
  rock_vs_dragon: [
    '¡Roca sólida contra escamas de lujo!',
    '¡A ver si un dragón vuela con una pedrada en el ala!',
  ],
  rock_vs_normal: [
    '¡Tus golpes rebotan en mi granito!',
    '¡Pared de piedra contra tipo Normal: mala idea!',
  ],
  dragon_vs_dragon: [
    '¡Aquí solo cabe un lagarto con esteroides!',
    '¡Duelo de dragones ×2: el que pierda es un Charizard sin tipo!',
  ],
  dragon_vs_fire: [
    '¡Soy Dragón de verdad, no como cierto lagarto de portada!',
    '¡Tu fuego me calienta la espalda, ahora mira esto!',
  ],
  dragon_vs_water: [
    '¡Resisto tu agua y te devuelvo meteoritos!',
    '¡El dragón manda sobre el mar!',
  ],
  normal_vs_normal: [
    '¡Pelea de tipos Normales: aquí gana el que tenga mejor bazooka!',
    '¡Sin ventajas de tipo, solo mala hostia pura!',
  ],
  normal_vs_dragon: [
    '¡Soy un tipo Normal con bazooka, a ver qué dice tu leyenda!',
    '¡Sin poderes mágicos y aún así te voy a hundir!',
  ],
};

export interface BanterExchange {
  lineA: string;
  lineB: string;
}

/**
 * Bespoke 2-worm back-and-forth conversations between iconic Poké-Worm rivals!
 */
const SPECIES_CONVERSATIONS: Partial<Record<`${PokemonSkinId}_vs_${PokemonSkinId}`, readonly BanterExchange[]>> = {
  charizorm_vs_blastworm: [
    {
      lineA: '¡Todo el mundo me eligió en la portada, tortuga!',
      lineB: '¡Y por eso te borro de un Hidrobomba en el turno 1!',
    },
    {
      lineA: '¡Cuidado con mis alas que queman!',
      lineB: '¡Cuidado con mis cañones, lagarto sobrevalorado!',
    },
  ],
  blastworm_vs_charizorm: [
    {
      lineA: '¡¿Cuánto te pagan por salir en cada juego, lagarto?!',
      lineB: '¡Más de lo que te va a pagar el seguro tras este misil!',
    },
  ],
  charizorm_vs_venuworm: [
    {
      lineA: '¡Nadie eligió a Bulbasaur en 1996, asúmelo!',
      lineB: '¡Y aún así aguanto más turnos vivo que tú!',
    },
  ],
  pikaworm_vs_mimiworm: [
    {
      lineA: '¡Quítate ese disfraz cutre de los chinos, imitador!',
      lineB: '¡Al menos mi disfraz aguanta un bazookazo sin llorar!',
    },
  ],
  mimiworm_vs_pikaworm: [
    {
      lineA: '¡Mírame, rata de marketing, soy tú pero con trauma!',
      lineB: '¡Mis abogados van en camino... junto con este rayo!',
    },
  ],
  pikaworm_vs_mewtworm: [
    {
      lineA: '¡Vaya careto de experimento fallido, cabezón!',
      lineB: '¡Habla la mascota que vive explotada desde los 90!',
    },
  ],
  mewtworm_vs_pikaworm: [
    {
      lineA: '¡Soy el ser más poderoso creado jamás!',
      lineB: '¡Y aún así vendo 50 veces más peluches que tú!',
    },
  ],
  gyaraworm_vs_pikaworm: [
    {
      lineA: '¡Ni se te ocurra mirarme con esas mejillas, rata!',
      lineB: '¡×4 Eléctrico, pescadito! ¡Hazme una sonrisa!',
    },
  ],
  pikaworm_vs_gyaraworm: [
    {
      lineA: '¡Gyarados delante de mí: menú de sushi frito!',
      lineB: '¡Como falles ese ángulo te mastico entero!',
    },
  ],
  snorworm_vs_machworm: [
    {
      lineA: '¡Deja de flexionar músculos, que me quitas el sueño!',
      lineB: '¡Levántate del suelo, saco de patatas de 460 kilos!',
    },
  ],
  gengworm_vs_alakaworm: [
    {
      lineA: '¡Dos cucharas y cero reflejos contra un Fantasma!',
      lineB: '¡Una cuchara me sobra para doblarte el ego!',
    },
  ],
  sylveworm_vs_dragoworm: [
    {
      lineA: '¡Ayyy qué dragón tan grandote y tan inútil contra Hada!',
      lineB: '¡Sonrío por fuera pero por dentro me cago en tus lazos!',
    },
  ],
  sylveworm_vs_gompworm: [
    {
      lineA: '¡Qué miedo el tiburón de Cynthia... ah no, soy Hada!',
      lineB: '¡Quítame esa purpurina de delante o muerdo el mapa!',
    },
  ],
  rayquaworm_vs_dragoworm: [
    {
      lineA: '¡Quítate, cartero gordito, el cielo es mío!',
      lineB: '¡Al menos yo no vivo a dieta de ozono, culebra!',
    },
  ],
  onixworm_vs_blastworm: [
    {
      lineA: '¡Mis rocas son indestructibles!',
      lineB: '¡Te escupo un vaso de agua y te deshaces entero!',
    },
  ],
  psyduworm_vs_alakaworm: [
    {
      lineA: '¡Tengo un dolor de cabeza que flipas!',
      lineB: '¡Normal, con dos neuronas chocando todo el día!',
    },
  ],
  lucaworm_vs_incineworm: [
    {
      lineA: '¡Lucha honorable, de guerrero a guerrero!',
      lineB: '¡Honor mis huevos, toma silla plegable en llamas!',
    },
  ],
  scizoworm_vs_charizorm: [
    {
      lineA: '¡No me mires con esa cola encendida, cabrón!',
      lineB: '¡×4 de Fuego: solo tengo que estornudarte encima!',
    },
  ],
  eeveeworm_vs_mewtworm: [
    {
      lineA: '¡¿Y tú en qué evolucionas, calvo psíquico?!',
      lineB: '¡En el motivo por el que vas a necesitar un Revivir!',
    },
  ],
  ludicoworm_vs_gloomworm: [
    {
      lineA: '¡Eh colega, ¿tú también vienes del invernadero de Ruta 5?!',
      lineB: '¡Sí tío... espera, ¿por qué nos estamos tirando misiles?!',
    },
  ],
  gloomworm_vs_ludicoworm: [
    {
      lineA: '¡Vaya sombrero más guapo te gastas, hermano!',
      lineB: '¡Gracias bro, te mando una Bomba Germen con cariño!',
    },
  ],
};

/**
 * Type-based 2-worm back-and-forth exchanges across the 10 ElementTypes.
 */
const TYPE_CONVERSATIONS: Partial<Record<`${ElementType}_vs_${ElementType}`, readonly BanterExchange[]>> = {
  fire_vs_grass: [
    {
      lineA: '¡Oye lechuga, ¿te gusta el punto medio o muy hecho?!',
      lineB: '¡Cállate, mechero con patas, que el viento viene en contra!',
    },
  ],
  water_vs_fire: [
    {
      lineA: '¡A ver cuánto te dura la llamita bajo este chorro!',
      lineB: '¡Como me mojes la cola te juro que reviento tu isla!',
    },
  ],
  grass_vs_water: [
    {
      lineA: '¡Gracias por el riego, pescadito, ahora cobra!',
      lineB: '¡No me llames pescado que te hundo la maceta!',
    },
  ],
  electric_vs_water: [
    {
      lineA: '¡Agua + electricidad: clase de física gratis!',
      lineB: '¡Te juro que si me paralizas rompo el teclado!',
    },
  ],
  ghost_vs_psychic: [
    {
      lineA: '¡Adivina qué estoy pensando, cerebrito!',
      lineB: '¡Que eres un pesado y que ojalá te caiga un cráter!',
    },
  ],
  psychic_vs_fighting: [
    {
      lineA: '¡Mucho gimnasio y cero defensa mental!',
      lineB: '¡Pues a ver qué dice tu mente contra una Cola Férrea!',
    },
  ],
  fighting_vs_rock: [
    {
      lineA: '¡Te voy a convertir en grava para caminos!',
      lineB: '¡Pruébalo y te rompes los nudillos, flipado!',
    },
  ],
  fighting_vs_normal: [
    {
      lineA: '¡Un tipo Normal delante de mí: menú del día!',
      lineB: '¡Al menos yo no vivo a base de batidos de proteína!',
    },
  ],
  rock_vs_fire: [
    {
      lineA: '¡Una piedrecita y se acaba tu espectáculo de fuego!',
      lineB: '¡No te acerques, montaña con patas!',
    },
  ],
  dragon_vs_dragon: [
    {
      lineA: '¡En este mapa solo cabe un dragón alfa!',
      lineB: '¡Pues vete recogiendo tus alas porque me quedo yo!',
    },
  ],
  water_vs_rock: [
    {
      lineA: '¡Un vasito de agua y te derrites, piedrecita!',
      lineB: '¡Pruébalo antes de que te aplaste un derrumbe!',
    },
  ],
  ghost_vs_normal: [
    {
      lineA: '¡Tus ataques normales me atraviesan, pringado!',
      lineB: '¡A ver si también te atraviesa el fondo del mar!',
    },
  ],
};

/**
 * General Pokémon × Worms 2-worm conversations between rivals (attacker -> rival).
 */
export const GENERAL_RIVAL_CONVERSATIONS: readonly BanterExchange[] = [
  {
    lineA: '¿Te das cuenta de que nos manda a pelear un niño de diez años?',
    lineB: '¡Y encima sin seguro dental! ¡Cállate y dispara!',
  },
  {
    lineA: '¡Oye, en el Centro Pokémon hay tres horas de lista de espera!',
    lineB: '¡Pues vete cogiendo número porque te mando para allá!',
  },
  {
    lineA: '¡Tu Pokéball huele a humedad y a derrota!',
    lineB: '¡Al menos no me dejaron olvidado en la Caja 14 del PC!',
  },
  {
    lineA: '¡Mira el viento que hace, imposible fallar este tiro!',
    lineB: '¡Famosas últimas palabras antes de reventarte a ti mismo!',
  },
  {
    lineA: '¿En serio te escondes en ese túnel de mierda?',
    lineB: '¡Se llama estrategia defensiva, psicópata!',
  },
  {
    lineA: '¡Si me tiras al agua me chivo al Profesor Oak!',
    lineB: '¡Oak ni se acuerda del nombre de su nieto, pringado!',
  },
  {
    lineA: '¡He desayunado tres Caramelos Raros caducados y veo doble!',
    lineB: '¡Perfecto, dispara al otro que estoy aquí tranquilo!',
  },
  {
    lineA: '¿Para esto aprendimos 4 movimientos? ¿Para usar un bazooka?',
    lineB: '¡La MO09 "Artillería Pesada" es la mejor del juego!',
  },
  {
    lineA: '¡Qué pinta de haberte capturado con una Pokéball barata!',
    lineB: '¡Mejor eso que ser esclavo de MO Corte toda tu vida!',
  },
  {
    lineA: '¡No te muevas, que estoy midiendo el ángulo con la escuadra!',
    lineB: '¡Tómate tu tiempo, campeón, que el reloj está en 5 segundos!',
  },
  {
    lineA: '¡Me prometieron combates por turnos elegantes, no esto!',
    lineB: '¡Bienvenido a PokéWorms: aquí el suelo es opcional!',
  },
  {
    lineA: '¡Tu entrenador te subió el nivel solo con Repartir Experiencia!',
    lineB: '¡Y aún así tengo más puntería que toda tu banda!',
  },
  {
    lineA: '¡Oye, ¿eso que brilla ahí abajo es un botiquín o una mina?!',
    lineB: '¡Acércate a mirarlo, hazme ese favor!',
  },
  {
    lineA: '¡Ni la Liga Pokémon tiene tantos cráteres como este mapa!',
    lineB: '¡Espera a que desbloqueemos las Súper Armas, flipao!',
  },
  {
    lineA: '¡Te queda menos vida que batería a una Game Boy sin pilas!',
    lineB: '¡Con 1 HP me sobra para mandarte al agua!',
  },
  {
    lineA: '¡¿Cuánto llevas campeando detrás de esa piedra?!',
    lineB: '¡Hasta que se acabe tu turno o suba el agua, listo!',
  },
];

/**
 * Ally-to-ally 2-worm banter (active worm -> alive teammate).
 */
export const ALLY_BANTER_CONVERSATIONS: readonly BanterExchange[] = [
  {
    lineA: '¡Oye compi, apártate que hoy el viento viene loco!',
    lineB: '¡Como me des fuego amigo te libero en Ruta 2!',
  },
  {
    lineA: '¡Cúbreme que voy a hacer la jugada del siglo!',
    lineB: '¡Eso dijiste antes de volarnos el puente hace dos turnos!',
  },
  {
    lineA: '¿Te importa si cojo ese botiquín antes que tú?',
    lineB: '¡Si sobrevives a este turno, todo tuyo, egoísta!',
  },
  {
    lineA: '¡Confía en mí, tengo el cálculo del viento controlado!',
    lineB: '¡Por Arceus, no vuelvas a darle a la piedra de delante!',
  },
  {
    lineA: '¡Al próximo que se ría de mi puntería lo mando al agua!',
    lineB: '¡Empieza por darle a los rojos y luego hablamos!',
  },
  {
    lineA: '¡Si ganamos nos pagan en Caramelos Raros, ¿no?!',
    lineB: '¡Nos pagan con seguir vivos y sin pasar por la Enfermera Joy!',
  },
];

/**
 * 2-worm retort after a missed shot (mocking rival -> embarrassed shooter).
 */
export const MISS_RETORT_REPLIES: readonly string[] = [
  '¡Cállate, que ha sido el viento traicionero!',
  '¡Era un disparo de advertencia, pringado!',
  '¡Se me ha resbalado la barra de potencia, joder!',
  '¡Estaba probando la física del cráter, listo!',
  '¡Ríete ahora, en el próximo turno te borro!',
  '¡Ha habido lag mental, eso no cuenta!',
];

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

export function pickBanterConversation(
  speakerSkin: PokemonSkinId,
  speakerType: ElementType,
  targetSkin: PokemonSkinId,
  targetType: ElementType,
  isAlly: boolean,
  rand: () => number,
): BanterExchange {
  if (isAlly) {
    return pickFrom(ALLY_BANTER_CONVERSATIONS, rand);
  }
  const speciesKey = `${speakerSkin}_vs_${targetSkin}` as `${PokemonSkinId}_vs_${PokemonSkinId}`;
  const speciesList = SPECIES_CONVERSATIONS[speciesKey];
  if (speciesList && speciesList.length > 0 && rand() < 0.72) {
    return pickFrom(speciesList, rand);
  }
  const typeKey = `${speakerType}_vs_${targetType}` as `${ElementType}_vs_${ElementType}`;
  const typeList = TYPE_CONVERSATIONS[typeKey];
  if (typeList && typeList.length > 0 && rand() < 0.5) {
    return pickFrom(typeList, rand);
  }
  return pickFrom(GENERAL_RIVAL_CONVERSATIONS, rand);
}

export const EVOLUTION_QUIPS: readonly string[] = [
  '¡MEGA EVOLUCIÓN! ¡Ahora sí que estáis jodidos!',
  '¡Se acabaron las bromas: modo jefe de gimnasio!',
  '¡He subido al nivel 100 de golpe, a correr!',
  '¡Brillo dorado y +100% de mala hostia!',
];

export const COMBO_QUIPS: readonly string[] = [
  '¡COMBO ELEMENTAL! ¡Toma clase de química Pokémon!',
  '¡Reacción en cadena de manual!',
  '¡Eso no sale en la Pokédex de Oak!',
  '¡Dos elementos y cero supervivientes!',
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
  '🏊 {name} descubrió demasiado tarde que no tiene MO Surf.',
  '💦 ¡Splash! {name} ahora vive en el fondo del mapa.',
];

export const TICKER_KO_TEMPLATES: readonly string[] = [
  '☠️ ¡{name} ha pasado a mejor vida (y dejó lápida)!',
  '💥 ¡KO! {name} voló en mil píxeles de gloria.',
  '🪦 ¡{name} ha sido enviado directo al Centro Pokémon!',
];

export function formatTemplate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

function pickFrom<T>(list: readonly T[], rand: () => number): T {
  return list[Math.floor(rand() * list.length) % list.length];
}

export function pickQuip(list: readonly string[], rand: () => number): string {
  if (list.length === 0) return '¡Al ataque!';
  return pickFrom(list, rand);
}
