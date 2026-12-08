import { PokemonSkinId } from './pokemonSkins';
import { ElementType } from './typeChart';

/**
 * Irreverent, agro, South Park-style adult satire with authentic Spanish (Spain)
 * trash-talk & banter, 100% focused on Pokémon + Worms artillery chaos.
 */
export const SPECIES_TURN_QUIPS: Record<PokemonSkinId, readonly string[]> = {
  charizorm: [
    '¡RESPETAD MI AUTORIDAD, que cargo esta franquicia a la espalda, pringaos!',
    '¡30 años currando en negro pa Game Freak y ahora me ponen con estos mancos!',
    '¡Te voy a dejar más churruscao que una paella hecha por un guiri, payaso!',
    '¡Me tiráis una piedrecita y lloro, pero antes os quemo el chiringuito, cabrones!',
    '¡Tres formas especiales y tengo que aguantar a este circo de tolais!',
    '¡Huele a chuletada ilegal en Ruta 1 y tú eres la panceta, flipao!',
    '¡Me la suda no ser Dragón, te parto la crisma igual, chuloplaya!',
  ],
  blastworm: [
    '¡Dos cañones en la chepa sin pasar la ITV y el gobierno ni mu, joder!',
    '¡Te mando al fondo del mar a que te coman los Magikarp, pedazo de paquete!',
    '¡Gafas de sol de macarra y cero remordimientos, a mamarla todos!',
    '¡Chorrazo a presión directo a tu cara de besugo, espabila tronco!',
    '¡A ver si sabes nadar, gilipollas, porque te voy a borrar el suelo!',
    '¡Me crió un niñato de diez años y he salido más pirado que Randy Marsh!',
  ],
  venuworm: [
    '¡Llevo una maceta en el lomo y os creéis que soy hippie, panda de capullos?!',
    '¡Bomba Germen 100% ecológica, vegana y muy hija de puta!',
    '¡Nadie me elegía en 1996, pues hoy os coméis todos un mojón gigante!',
    '¡A tragar polen explosivo y a llorar a la llorería, pringaos!',
    '¡Fotosíntesis hecha: ahora me cago en vuestra estampa a base de cráteres!',
    '¡Me subo con Látigo Cepa y desde arriba os meo encima, payasos!',
  ],
  pikaworm: [
    '¡Pika-QUE OS JODAN, que tengo contrato blindado y vosotros cobráis en B!',
    '¡Como me toques un pelo te meto tres demandas y un rayo por el culo!',
    '¡100.000 voltios directos a tu dignidad, pedazo de alcornoque!',
    '¡Ni de coña entro en esa Pokéball de dos metros: ni que fuera un zulo en Madrid!',
    '¡Pequeño, amarillo y con más mala hostia que un lunes sin café!',
    '¡Me niego a evolucionar y aún así os paso la mano por la cara, mancos!',
  ],
  gengworm: [
    '¡Jejeje... me metí en tu sombra y te choriceé el botiquín, primo!',
    '¡Pa qué coño quieres vivir si en Torre Lavanda el alquiler es gratis!',
    '¡Soy un puto fantasma, me suda los cojones la gravedad y tu estrategia!',
    '¡Te voy a bajar la temperatura y los humos de un hostión, fantasma!',
    '¡Me cambiaron por un cable cutre y salí más tarado que tu cuñado en Nochebuena!',
    '¡Bú! Tranquilo capullo, lo que huele a muerto es tu puntería de mierda!',
  ],
  snorworm: [
    '¡NO ESTOY GORDO, SOY DE HUESO ANCHO Y BLOQUEO DE RUTA CERTIFICADO!',
    '¡Me habéis jodido la siesta de seis meses, hijos de puta, os voy a enterrar!',
    '¡Como no caiga una caja de bayas me cago en el mapa y me voy a mi casa!',
    '¡RESPETAD MI SIESTA, CAPULLOS, que peso más que vuestro ego junto!',
    '¡Me levanto solo pa reventaros la cara y me vuelvo a sobar, pringaos!',
    '¡Dormir 18 horas y mandar gusanos a tomar por culo: puro estilo español!',
  ],
  machworm: [
    '¡Cuatro brazos, esteroides del gimnasio de barrio y CERO autocontrol!',
    '¡El poli me cerró el gym, así que hago pecho con tus costillas, payaso!',
    '¡Pa qué cojones quiero un bazooka si te puedo reventar a guantazos!',
    '¡Toda la vida moviendo piedras de mierda con Fuerza, hoy movéis vosotros los dientes!',
    '¡Te voy a pegar un bateo que vas a llegar nadando a Canarias, bocazas!',
    '¡¿QUIÉN PASA?! ¡¿YA NO SE PUEDE PARTIR CARAS EN KANTO?! ¡CREÍA QUE ESTO ERA LIBRE!',
  ],
  mewtworm: [
    '¡Me clonaron en un sótano húmedo pa acabar aguantando a tanto gilipollas!',
    '¡Tengo poderes psíquicos y ni así entiendo cómo coño eres tan manco!',
    '¡La existencia es una puta basura, pero volarte en pedazos me alegra el día!',
    '¡Tienes menos luces que un barco pirata y menos neuronas que un Magikarp!',
    '¡Monté mi propia isla y vosotros no sabéis ni saltar un bordillo, paquetes!',
    '¡Trágate mi trauma de laboratorio en formato misil, cacho carne con ojos!',
  ],
  tyranworm: [
    '¡Paso por aquí y monto tormenta de arena solo por tocar los cojones!',
    '¡Más duro que el pan de hace una semana y el doble de cabrón!',
    '¡Me desayuné una montaña entera, imagina dónde te voy a meter a ti, pringao!',
    '¡Si me pegas con Lucha me mosqueo; si no me pegas, también te reviento!',
    '¡Piel Dura activada: tus mierdas de cohetes me hacen cosquillas en el escroto!',
    '¡Voy a dejar este mapa como un descampao de polígono, a pastar!',
  ],
  dragoworm: [
    '¡Parezco majete hasta que te meto un Cometa Draco por toda la nuca, capullo!',
    '¡Correos Exprés: paquete de 65 de daño y sin dejarte aviso en el buzón!',
    '¡Te sonrío en la cara mientras te mando la isla a tomar por culo!',
    '¡Dos metros de barriga cervecera y violencia aérea sin papeles!',
    '¡Mira p’arriba, tolai, que hoy llueven meteoritos con recargo de Hacienda!',
    '¡Un dragón bonachón con tres órdenes de alejamiento en Johto!',
  ],
  alakaworm: [
    '¡Tengo 5.000 de IQ y aún así flipo con lo inútil que eres apuntando, tronco!',
    '¡He calculado 14.000 futuros y en todos te comes un mojón en el agua!',
    '¡Me duele la espalda de cargar este cabezón... y de carrear a estos mancos!',
    '¡Si te mando al fondo del mar es por ciencia pura, gilipollas!',
    '¡Tanto estudiar en Ciudad Azafrán pa acabar peleando en un circo de pringaos!',
    '¡Te doblo las cucharas, el viento y el espinazo de una hostia, listo!',
  ],
  amphaworm: [
    '¡Antes curraba en un faro sin contrato y ahora frío gusanos a destajo!',
    '¡Oveja depilada, voltaje a tope y muy mala hostia, cabrones!',
    '¡Te pongo las largas en la cara y te dejo tieso en el sitio, payaso!',
    '¡Mírame la bolita de la cola... sí, gilipollas, es la luz de tu funeral!',
    '¡Me raparon la lana y solo me dejaron rencor y calambrazos de 200 pavos!',
    '¡A 150.000 voltios te dejo el pelo como el de un punki de los 80!',
  ],
  arcaworm: [
    '¡¿Buen chico?! ¡Buen chico tus cojones, que llevo un collar de dinamita!',
    '¡Corro más que tu viento y muerdo más fuerte que la factura de la luz!',
    '¡La Pokédex me llama legendario y me pagan el salario mínimo, qué estafa!',
    '¡Te huelo el canguelo desde aquí... y te voy a volar ese agujero de mierda!',
    '¡Guau guau, pringao, cómete este Lanzallamas a bocajarro!',
    '¡Perro policía jubilado por pasarse tres pueblos con los explosivos!',
  ],
  blaziworm: [
    '¡Pollo asado el que te voy a dejar a ti cuando acabe el turno, capullo!',
    '¡Salto edificios de 30 pisos y me quedo pillao en un píxel, me cago en la leche!',
    '¡Patada en llamas directa a tus piños de entrenador de pacotilla!',
    '¡Artes marciales, plumas ardiendo y deportividad en negativo!',
    '¡Velocidad Impulso: antes de que parpadees ya estás haciendo gluglú, paquete!',
    '¡Soy un gallo de pelea pasao de rosca con licencia de mortero!',
  ],
  celeworm: [
    '¡Vengo del futuro: spoiler, fallas este tiro y quedas como un pringao!',
    '¡Cebolla del tiempo con permiso pa recortarte la esperanza de vida, chaval!',
    '¡Viajé tres siglos atrás solo pa reírme en tu puta cara de ese ángulo!',
    '¡Me curo en el bosque y te entierro en el cráter, pedazo de mendrugo!',
    '¡Guardián del bosque sí, pero el bazooka te lo comes doblao igual!',
    '¡En otra línea temporal ya habías tirao de Alt+F4 por vergüenza!',
  ],
  cerulworm: [
    '¡Dos espadas ardiendo y cero sesiones en la Seguridad Social!',
    '¡Mi armadura está llena de rencor rancio y pólvora de contrabandista!',
    '¡Soy tan dramático que te parto en dos mirando p’al suelo, pringao!',
    '¡Te rajo la plataforma como Hacienda te raja la nómina, colega!',
    '¡NO ES UNA FASE, MAMÁ, SOY FUEGO-FANTASMA Y LOS VOY A REVENTAR!',
    '¡Trágate mi drama de adolescente edgy con 50 de daño en área!',
  ],
  chandelworm: [
    '¡¿Alguien pidió luz ambiental?! ¡Pues quemo tu alma, que está barata!',
    '¡Soy una lámpara de Ikea poseída y con una hostia muy seria!',
    '¡Tu alma miserable no da ni pa cargar un móvil al 5%, pringao!',
    '¡Apago la luz, prendo la mecha y a dormir la mona al fondo del mar!',
    '¡El seguro del Centro Pokémon no te cubre que te reviente un candelabro!',
    '¡Soy literalmente un puto mueble y aún así apunto mil veces mejor que tú!',
  ],
  corvikworm: [
    '¡Taxi aéreo de Galar: bajada directa al fondo del océano, sin taxímetro!',
    '¡Chapa de acero y cara de pájaro al que le han jodido el finde!',
    '¡Me quitaron la licencia de taxi por tirar granadas a los clientes pesados!',
    '¡Tus mierdas de tiros me rebotan en el chasis, flipao!',
    '¡Sube, chaval, que hoy el billete es solo de ida a tomar por culo!',
    '¡Cuervo blindado con alergia severa a los gusanos bocazas!',
  ],
  eeveeworm: [
    '¡Ocho evoluciones posibles y elegí la de terrorista con lanzacohetes, joder!',
    '¡Muy mono y muy cuqui hasta que te saco el Hiperrayo de la mochila, capullo!',
    '¡Costé cuatro duros en el draft y te voy a salir más caro que un divorcio!',
    '¡Todos con el "ay qué mono", hasta que les vuelo la isla entera, pringaos!',
    '¡Ni Piedra Fuego ni leches: pólvora pura y mala leche!',
    '¡La mascota más cabrona de todo el Centro Comercial!',
  ],
  flygaworm: [
    '¡Gafas de aviador de serie y respeto cero por la gravedad y por ti!',
    '¡Me dejaron sin Mega Evolución y lo vais a pagar vosotros, hijos de puta!',
    '¡Arenazo en los ojos y misil por la espalda: juego sucio del bueno!',
    '¡Desde arriba parecéis cucarachas esperando el zapatazo, payasos!',
    '¡El dragón del desierto no pide permiso pa dejarte como un colador!',
    '¡¿Pa qué quiero suelo si vuelo... hasta que un cabrón me tumba?!',
  ],
  gardeworm: [
    '¡Con toda la educación del mundo: vete a tomar por culo, guapo!',
    '¡Te abro un agujero negro y ni se me mueve un pelo del flequillo!',
    '¡Elegancia psíquica, modales finos y masacre sin anestesia!',
    '¡Te he leído la mente: vas a fallar por 30 grados y vas a quedar fatal!',
    '¡No me hagas mancharme el vestido de tus sesos de gusano, pringao!',
    '¡Noto tus emociones y ahora mismo hueles a canguelo puro, cagón!',
  ],
  gompworm: [
    '¡Suena el piano de Cynthia y ya te estás haciendo caquita encima, chaval!',
    '¡Tiburón de tierra a Mach 1 directo a tu escondite de rata cobarde!',
    '¡Tu trauma infantil de Sinnoh ahora lleva lanzagranadas, a correr!',
    '¡A masticar cráteres y equipos enteros de mancos sin manos!',
    '¡Como me saques un tipo Hielo me pongo de muy mala hostia, aviso!',
    '¡Velocidad de caza, boca de excavadora y cero compasión!',
  ],
  greniworm: [
    '¡Rana ninja con bufanda de lengua asquerosa y cero escrúpulos!',
    '¡Salto el doble que tú y aún me sobra fuelle pa reírme en tu cara!',
    '¡Shuriken de agua directo a tu orgullo de paquete profesional!',
    '¡Hago parkour por tus cráteres mientras tú no aciertas ni al suelo!',
    '¡Silencioso como un ninja, escandaloso como una mascletà en tu culo!',
    '¡Si fallo era un clon de agua, el de verdad te borra ahora, tolai!',
  ],
  gyaraworm: [
    '¡¿QUIÉN COJONES SE REÍA DEL MAGIKARP AL NIVEL 19 AHORA, EH, CAPULLOS?!',
    '¡Seis putos años haciendo Salpicadura y por fin tengo un bazooka!',
    '¡Una chispa me fríe, así que os reviento antes de que saquéis el mechero!',
    '¡Furia marina desatada: hoy no dejo ni una piedra sin hundir, cabrones!',
    '¡Mi psicólogo dice que saque la rabia... pues la saco en forma de misil!',
    '¡Os voy a hundir el mapa, la moral y las ganas de jugar, pringaos!',
  ],
  incineworm: [
    '¡Pressing Catch sin árbitro y cinturón lanzallamas ilegal, nene!',
    '¡Intimidación activada: ya te bajó el ataque y se te encogieron los huevos!',
    '¡La grada de Alola me adora y a ti te tiran botellas vacías, paquete!',
    '¡Te meto un suplex desde lo alto que acabas cenando con los peces!',
    '¡El villano más odiado del competitivo ahora en 2D pa amargarte el día!',
    '¡Pose de chulo, sillazo ardiendo y a la puta lona!',
  ],
  jigglyworm: [
    '¡Como te duermas te pinto pollas en la cara y te planto una mina, pringao!',
    '¡Floto como un globo, pero pego como un ladrillo tirao desde un quinto!',
    '¡Micro en una mano y granada sin anilla en la otra, a cantar!',
    '¡Lalaaa... ¡DESPIERTA, GILIPOLLAS, QUE TE CAE EL PEPINAZO!!',
    '¡Todos os reís del globo rosa hasta que os mando al cementerio!',
    '¡Peso pluma, mala leche de categoría peso pesado!',
  ],
  lucaworm: [
    '¡Siento tu aura... apesta a sobaco, miedo y puntería de madera!',
    '¡Cuanta menos vida me quede, más hostias te van a caer, cabrón!',
    '¡Esfera Aural teledirigida: ni el viento te salva, pedazo de fantasma!',
    '¡Mucho honor marcial, sí, pero si te ahogas me descojono vivo igual!',
    '¡He meditado tres horas pa elegir el arma que más te joda la partida!',
    '¡Acero, Lucha y un complejo de protagonista que no me cabe en el mapa!',
  ],
  metaworm: [
    '¡Cuatro cerebros en paralelo calculando cómo dejarte en ridículo!',
    '¡Superordenador de acero y aún así el viento de mierda me trolea!',
    '¡Escaneando tu jugada... diagnóstico: vergüenza ajena terminal!',
    '¡Peso media tonelada, buena suerte moviéndome un píxel, tirillas!',
    '¡Brazos hidráulicos, empatía cero y hostias con precisión láser!',
    '¡Tanque con patas, carrera universitaria y muy pocas ganas de aguantarte!',
  ],
  mimiworm: [
    '¡No mires debajo del trapo o te da un jari en el acto, cotilla de mierda!',
    '¡Mi Disfraz se come tu primer pepinazo y se ríe en tu puta cara!',
    '¡Solo quiero que me quieran... y reventar a ese Pikachu chupacámaras!',
    '¡Me cosí este trapo con odio puro, celo y pegamento de los chinos!',
    '¡Tengo el cuello doblao pero te apunto mejor que tú con dos ojos, manco!',
    '¡Pega primero si tienes huevos, que me entra la risa floja!',
  ],
  onixworm: [
    '¡Ocho metros de pedrusco y menos ataque que un Oddish, pero hoy traigo armas!',
    '¡A ver si tienes huevos y pólvora pa mover esta mole, flacucho!',
    '¡Brock me sacaba al nivel 14 pa que me partieran la cara, hoy cobráis vosotros!',
    '¡Soy una tapia con mala hostia y menos cintura que un armario empotrao!',
    '¡Como me caiga agua me deshago, así que mantén los charcos lejos, cabrón!',
    '¡Granito puro con trauma crónico de tipo Planta y ganas de bulla!',
  ],
  psyduworm: [
    '¡Ayyy mi puta cabeza... QUE OS DEN POR CULO A TODOS DE UNA VEZ!',
    '¡Con esta migraña os vuelo el mapa entero y luego ni me acuerdo!',
    '¡Misty me dejó tirao en la Pokéball sin ventilar y mira qué jaqueca llevo!',
    '¡Psyyy... como me duela un poco más parto el servidor en dos, joder!',
    '¡No tengo ni puta idea de qué arma he cogido, pero alguien palma hoy!',
    '¡Un Enantyum o una bomba nuclear, lo que llegue antes, coño!',
  ],
  rayquaworm: [
    '¡He bajado de la capa de ozono porque dais una pena que no se puede aguantar!',
    '¡A callar, lagartijas de cuarta, que llegó el fichaje caro del draft!',
    '¡El clima me hace caso y vuestros turnos me dan sueño, panda de tolais!',
    '¡Ascenso Draco y a barrer vuestros cachos con escoba y recogedor!',
    '¡Mil años comiendo meteoritos pa acabar viendo esta banda de paquetes!',
    '¡Cuando abro la boca hasta Kyogre y Groudon cierran el pico, pringaos!',
  ],
  sceptiworm: [
    '¡Rápido, verde y más afilado que la lengua de tu vecina del quinto!',
    '¡Te podo la barra de vida antes de que sepas ni de dónde viene la hostia!',
    '¡Palito en la boca, chulería de barrio y bomba en la riñonera!',
    '¡Hoja Aguda al pescuezo y me piro vacilando, pringao!',
    '¡Corre, paquete, que cruzo el mapa en un turno y te pillo igual!',
    '¡El ninja vegetal que nunca pidió permiso y siempre cobra primero!',
  ],
  scizoworm: [
    '¡Pinzas rojas de acero: te voy a hacer un ERE en tu barra de vida!',
    '¡Como me acerques un mechero salgo ardiendo, cabrón, ni se te ocurra!',
    '¡Puño Bala en toda la jeta antes de que puedas ni pestañear!',
    '¡Bicho tuneado con acabado deportivo y cero piedad con los mancos!',
    '¡Te hago la cirugía estética gratis a base de pinzazos, carapán!',
    '¡Brillo más que tus posibilidades de ganar esto, que son cero!',
  ],
  serpeworm: [
    '¡Chusma, apartaos de mi línea de tiro que me ensuciáis la vista!',
    '¡Ni brazos necesito pa daros un repaso histórico, panda de pringaos!',
    '¡Elegancia imperial, desprecio absoluto y pólvora de primera!',
    '¡Qué cutrez de cráter... al menos muere con un poco de dignidad, vulgar!',
    '¡Miraros por encima del hombro es gratis y me encanta!',
    '¡Realeza vegetal rodeada de gusanos de bar de carretera!',
  ],
  sylveworm: [
    '¡Lacitos cuquis, carita dulce y carnicería de dragones flipaos!',
    '¡Los dragones se hacen encima cuando saco las cintas y el bazooka!',
    '¡Me curo cada turno y te borro con purpurina explosiva, capullo!',
    '¡Demasiado mona pa la cárcel, demasiado psicópata pa este mapa!',
    '¡Un abracito con lazos... y 50 de daño en toda la crisma!',
    '¡Hada sí, inofensiva mis cojones!',
  ],
  togeworm: [
    '¡Paz, amor, buen rollo y bombardeo de saturación en tu puta casa!',
    '¡Floto feliz por encima de tus sueños rotos y tus cráteres de mierda!',
    '¡Dicha activada: hoy todos los críticos me caen a mí, a llorar!',
    '¡Sonrisa de anuncio y granada preparada pa volarte los dientes!',
    '¡Traigo bendiciones del cielo... en formato tormenta de hostias!',
    '¡El pájaro de la paz con el arsenal hasta las trancas!',
  ],
  torterworm: [
    '¡Traigo mi propio árbol, mi propia sombra y ya de paso tu tumba, chaval!',
    '¡Llevo un parque entero a cuestas y no me mueve ni un huracán, pringao!',
    '¡Agárrate los machos que meto Terremoto y tiro la isla al agua!',
    '¡Soy un parque público con lanzamisiles y muy pocas pulgas!',
    '¡Pisa mi césped otra vez y te abro un boquete que llegas a China!',
    '¡Tortuga continente con la paciencia en números rojos!',
  ],
  typhworm: [
    '¡Cuello ardiendo, paciencia bajo cero y pólvora seca, a correr cabrones!',
    '¡Estallido volcánico a domicilio, calentito y sin propina!',
    '¡Johto manda y hoy cenamos gusano a la brasa bien hecho!',
    '¡Como me toques las narices convierto esta pradera en Mordor!',
    '¡Un tejón pirómano con acceso libre a armamento pesado, qué puede salir mal!',
    '¡Caliento motores y te derrito el suelo bajo las patas, pringao!',
  ],
  zapworm: [
    '¡Trueno legendario a precio de hora punta, a ver cómo pagas esto!',
    '¡El cielo es mío y tu pararrayos de los chinos no te va a salvar!',
    '¡Pájaro eléctrico con picos, malas pulgas y cero modales!',
    '¡200.000 voltios directos a tu router pa que llores de lag!',
    '¡Soy de los tres legendarios de verdad, arrodíllate, mindundi!',
    '¡Ojo con la lluvia, tolai, que mis rayos no fallan ni aposta!',
  ],
  ludicoworm: [
    '¡Tranquilos troncos, que hay bombardeo y cigarritos de la risa pa todos!',
    '¡Tengo los ojos rojos del polen de Kanto, te lo juro por mi madre!',
    '¡Bailecito con sombrero y granadazo en toda la escuadra, ole ahí!',
    '¡Pa qué correr si este pedazo sombrero me frena hasta los misiles!',
    '¡Hostia tío... ese tiro iba pa ti o pa la máquina de bayas?!',
    '¡Cero estrés, máxima fumada y explosión 100% artesanal!',
  ],
  gloomworm: [
    '¡Eeeeh... ¿ya me toca? Toma bomba y déjame sobar en paz, pesao!',
    '¡Mi tufo espeso coloca más que una Bomba Lodo en un cuarto cerrao!',
    '¡Bandana puesta, baba cayendo y aún así te meto un repaso, pringao!',
    '¡Llevo tres turnos sin parpadear y tengo más puntería que tú, tronco!',
    '¡No es humo de pólvora, colega, es mi ambientador natural de Ruta 5!',
    '¡Qué puta pereza andar... te vuelo la isla desde aquí y listo!',
  ],
};

export const MISSED_SHOT_QUIPS: readonly string[] = [
  '¡JAJAJA, menudo manco de mierda, vete a jugar al Parchís!',
  '¿A quién coño apuntabas, a un Pidgey invisible o a tu dignidad?',
  '¡Has fallao más que una escopeta de feria, pedazo de paquete!',
  '¡Cómprate unas Gafas Elegidas y dos manos nuevas, gilipollas!',
  '¡Hasta mi abuela sin gafas y con Parkinson clava mejor ese ángulo!',
  '¡Turno entero tirao a la basura pa hacerle un agujero a las nubes, genio!',
  '¡Hostia qué dolor... pero de vergüenza ajena, chaval!',
  '¡Buen tiro, máquina... si estuvieras cobrando de nuestro equipo!',
  '¡Tronco, hasta un Magikarp borrachuzo mete ese tiro!',
  '¡El viento se ha reído en tu puta cara y yo me estoy meando!',
  '¡Pero qué cojones estás mirando, el tutorial del Profesor Oak?!',
  '¡Ni con aimbot le das a un Snorlax aparcado en doble fila, paquete!',
  '¡MENUDA CANTADA! ¡A llorar a la llorería, fantasma!',
  '¡Eres más inútil que el cenicero de una moto, tío!',
  '¡Vaya cuadro de disparo, quítate el juego y ponte a ver Sálvame!',
  '¡Ni pagándote aciertas una, pedazo de tolai!',
  '¡Joder, qué puntería: te tiras al suelo y fallas el planeta!',
  '¡Bravo, campeón! Has matado a tres mosquitos y cero enemigos!',
  '¡Pero cómo coño se puede ser tan malo sin hacerlo aposta, tronco?!',
  '¡A ese tiro le pones un marco y lo cuelgas en el Museo del Cringe!',
  '¡Ni tirando piedras a un lago das en el agua, pedazo de besugo!',
  '¡Si jugaras con los pies todavía tendrías excusa, manco de mierda!',
];

export const HURT_QUIPS: readonly string[] = [
  '¡Hijo de puta, eso escuece más que un Veneno Tóxico en las almorranas!',
  '¡Oye, respeta mi espacio vital de 32 píxeles, pedazo de animal!',
  '¡Me cago en tu puta estampa, esto no lo cubre la Seguridad Social!',
  '¡AYYY MIS RIÑONES DE GUSANO, CABRÓN!',
  '¡En mi turno te vas a enterar de lo que vale un peine, malnacido!',
  '¡Llamad a la enfermera Joy, que me han dejao como un colador!',
  '¡Eh, a la cara no, gilipollas, que vivo de mis sprites!',
  '¡Me cago en la madre que parió a tu bazooka y al viento que lo trajo!',
  '¡Me has descuadrao la espalda, ahora voy a cobrar la baja por tu culpa!',
  '¡Ni un Caramelo Raro ni tres ibuprofenos me quitan este hostión!',
  '¡Joder qué viaje me has pegao, me has dejao temblando las piernas!',
  '¡Por Arceus, ¿qué coño le echas a los proyectiles, lejía?!',
  '¡MAMÁAA, ESTE CAPULLO ME ESTÁ HACIENDO FOCUS!',
  '¡Me cago en tus muelas, ahora te voy a perseguir toda la partida!',
  '¡Hostia puta, casi me sacas el alma del cuerpo, psicópata!',
  '¡No he oído la campana, cabrón, ven aquí que te parto los piños!',
  '¡Me cago en tu padre, en tu bazooka y en el viento que te parió!',
  '¡¿Pero qué te he hecho yo, pedazo de malnacido?! ¡Pega a otro!',
  '¡Me has dejao más doblao que la espalda de un currela de la obra!',
  '¡Ojalá se te desconecte el Wi-Fi en el último turno, rata inmunda!',
];

export const FRIENDLY_FIRE_QUIPS: readonly string[] = [
  '¡SOY DE TU EQUIPO, PEDAZO DE GILIPOLLAS!',
  '¡PERO TÚ ERES TONTO DEL CULO O TE PAGA EL EQUIPO RIVAL?!',
  '¡FUEGO AMIGO! ¡Te voy a soltar en Ruta 2 pa que te coman los Pidgey!',
  '¡Aprende a distinguir los colores antes de coger un bazooka, mendrugo!',
  '¡QUE LLEVAMOS LA MISMA CAMISETA, CEGATO DE MIERDA!',
  '¡Pa tener colegas así prefiero que me controle la CPU en modo fácil!',
  '¡Traición nivel Equipo Rocket: en la siguiente te tiro yo al agua, rata!',
  '¡Me cago en la leche, ¿has apuntao con el culo o qué coño te pasa?!',
  '¡En tu puta vida has visto un compañero o qué, pedazo de alcornoque?!',
  '¡Tío, entre los enemigos y tú no sé quién es más cabrón!',
  '¡Te juro por Arceus que como me vuelvas a dar te hago un Cartman!',
  '¡Enhorabuena, fenómeno, MVP del equipo contrario!',
  '¡Te voy a denunciar por accidente laboral, pedazo de zoquete!',
  '¡Que el enemigo está AL OTRO LADO, tonto de los cojones!',
];

export const FLYING_PANIC_QUIPS: readonly string[] = [
  '¡ME CAGO EN TODOOO, QUE NO SÉ NADAAAR, CABRONEEES!',
  '¡NO TENGO MO SURF, HIJOS DE PUTAAA!',
  '¡MI VIDA EN LA POKÉBALL PASA ANTE MIS OJOSSS!',
  '¡WIIII... NO, JODER, PARAAAA QUE ME MATO!',
  '¡VOY A DENUNCIAR A LA GRAVEDAD DE ESTE PUTO MAPA!',
  '¡SOY TIPO TIERRA, EL AGUA ME DESHACE, HOSTIA PUTAAA!',
  '¡QUE ALGUIEN TIRE UNA CUERDA, NO OS QUEDÉIS MIRANDO, CAPULLOS!',
  '¡EL PROFESOR OAK NUNCA ME DIJO QUE HABÍA QUE VOLAR SIN ALAS!',
  '¡EL EQUIPO ROCKET DESPEGA DE NUEVOOO, JODEEER!',
  '¡QUE OS DEN POR CULO, ME PIRO VOLANDO A MI CASAAA!',
  '¡NO ME QUIERO AHOGAR CON ESTOS MANCOOOOS!',
  '¡MADRE MÍA QUÉ HOSTIÓN ME VOY A PEGARRR!',
];

export const LAST_WORDS_QUIPS: readonly string[] = [
  '¡Borrad mi historial del PC antes de que lo vea el Profesor Oak...!',
  '¡Decidle a la enfermera Joy... que me ponga morfina directa!',
  '¡Me voy al cielo de los píxeles, panda de hijos de puta!',
  '¡Al menos no me muero fallando a quemarropa como tú, paquete!',
  '¡Mi lápida os va a caer en toda la cabeza, acordaos, cabrones!',
  '¡Nos vemos en Torre Lavanda, os voy a tirar de los pies por la noche!',
  '¡Me cago en todo... un niñato de diez años me mandó a palmar por una chapa!',
  '¡Que os jodan... me voy a mi casa...!',
  '¡Malditos bastardos, os habéis cargao al único que sabía jugar!',
  '¡Dile a mi entrenador... que es un puto explotador sin alma...!',
  '¡Ni un mísero Revivir lleváis, ratas de alcantarilla...!',
  '¡Palmo como Kenny, todos los putos turnos igual...!',
  '¡Que conste en acta que he muerto rodeado de completos inútiles...!',
  '¡Me llevo vuestro karma a la tumba, banda de sinvergüenzas...!',
];

export const VICTORY_TAUNT_QUIPS: readonly string[] = [
  '¡EZ, tutorial de Ruta 1 ventilao! ¡A llorar a la llorería, paquetes!',
  '¡A MAMARLA TODOS! ¡Os hemos pasao por encima sin sudar!',
  '¡Llamad a una ambulancia del Centro Pokémon... pero pa vosotros, mancos!',
  '¡Vuestros entrenadores os van a cambiar por un Bidoof en el PC!',
  '¡Menuda paliza de bar de carretera, recoged los dientes del suelo!',
  '¡Ni la Liga Pokémon regala victorias tan baratas, panda de tolais!',
  '¡Con esa puntería de madera no pasáis ni de Brock, payasos!',
  '¡A pastar al campo, chavales! ¡RESPETAD NUESTRA AUTORIDAD!',
  '¡Qué baño os habéis llevao, ni pagando jugáis peor!',
  '¡Venga, desinstalad y a jugar al Candy Crush, fantasmas!',
];

export const AIM_PANIC_QUIPS: readonly string[] = [
  '¡Eh, apunta a tu puta madre, psicópata!',
  '¡A MÍ NO, CABRÓN, QUE TODAVÍA NO HE EVOLUCIONAO!',
  '¡Tranquilo tronco, que te invito a unas cañas si disparas a otro!',
  '¡Quita ese cañón de mi jeta, pedazo de animal!',
  '¡Eh hijo de puta, que estoy al borde del agua, no seas cerdo!',
  '¡Llevo Banda Focus... hostia no, me la dejé en el pantalón de ayer!',
  '¡Cagón, pega a uno de tu tamaño y deja de hacerme focus!',
  '¡Por tu madre, que el viento te va a trolear, dispara al otro!',
];

export const FIRE_REACTION_QUIPS: readonly string[] = [
  '¡ME HAS QUEMAO EL CÉSPED, PIRÓMANO DE MIERDA!',
  '¡Que alguien tire agua, hostia, que me aso vivo!',
  '¡Huele a ensalada a la brasa y me cago en tus muelas!',
  '¡Me arde el culo más que después de un kebab a las cuatro de la mañana!',
  '¡Tío, que soy tipo Planta, deja el puto mechero quieto, cabrón!',
  '¡Como prenda mi hoja te arranco la cabeza, malnacido!',
];

export const GRUDGE_TRIGGER_QUIPS: readonly string[] = [
  '¡Dos veces seguidas, cabrón! ¡AHORA ES PERSONAL, TE ENTERRARÉ!',
  '¡Te acabo de apuntar en mi lista negra, hijo de puta, vas a cobrar doble!',
  '¡MODO CARTMAN ACTIVADO! ¡Te voy a meter en un chile con carne!',
  '¡Dos hostias seguidas: ya me da igual ganar, solo quiero hundirte a ti!',
  '¡RENCOR AL 200%! ¡Prepárate que vas a tragar agua hasta por las orejas!',
  '¡Me has tocao los cojones de más, pringao, ahora voy a por ti sin frenos!',
];

export const TEAMMATE_KO_QUIPS: readonly string[] = [
  '¡OH DIOS MÍO, HAN MATADO A {ally}! ¡HIJOS DE PUTA!',
  '¡Esto va por {ally}, panda de cabrones sin corazón!',
  '¡Joder, {ally} me debía 20 pavos de la cena, ahora quién me paga?!',
  '¡Pobre {ally}... bueno, al menos me quedo sus Restos y su silla!',
  '¡Habéis mandado a {ally} al hoyo! ¡Ahora os vais a cagar por la pata abajo!',
  '¡Nooo, {ally}! ¡Era el único del equipo que no era un manco de mierda!',
  '¡Ya han vuelto a matar a {ally}, joder, si es que no dura ni un asalto!',
  '¡Por {ally} os juro que hoy no sale nadie seco de este mapa, ratas!',
];

/**
 * 34 elemental type matchups across all 10 game ElementTypes for sharp Pokémon-flavored trash talk.
 */
export const TYPE_RIVALRY_QUIPS: Partial<Record<`${ElementType}_vs_${ElementType}`, readonly string[]>> = {
  fire_vs_grass: [
    '¡Fuego contra Planta: barbacoa vegana gratis, pringao!',
    '¡Tus hojas secas están pidiendo un buen mecherazo a gritos!',
    '¡Tabla de tipos ×2, a llorar al invernadero, lechuga!',
  ],
  fire_vs_water: [
    '¡Me suda los cojones que seas Agua, te quemo igual por chulo!',
    '¡A ver si te evaporas antes que mi paciencia, pescadito!',
  ],
  fire_vs_rock: [
    '¡Ya sé que resistes el Fuego, tolai, pero te mando la piedra al mar!',
    '¡Te voy a hornear hasta que parezcas un botijo de pueblo!',
  ],
  fire_vs_dragon: [
    '¡Fuego contra Dragón: a ver quién escupe más mala hostia!',
    '¡Mucho dragón legendario y te vas al cráter como un pringao!',
  ],
  fire_vs_ghost: [
    '¡Fuego contra fantasma: te exorcizo a lo bestia, pesao!',
    '¡A ver si ardes aunque ya estés criando malvas, capullo!',
  ],
  water_vs_fire: [
    '¡Te voy a apagar el mechero de un manguerazo, fantasma!',
    '¡Chorrazo a presión directo a tu ego de chuloplaya!',
    '¡Fuego contra Agua: hoy te vas remojao y calentito, pringao!',
  ],
  water_vs_rock: [
    '¡Dos gotas de agua y tus pedruscos se vuelven barro de obra!',
    '¡Erosión ×2 en toda la jeta, pedazo de escombro!',
  ],
  water_vs_grass: [
    '¡Ya sé que bebes agua, maceta, pero a ver si tragas este bazookazo!',
    '¡Te voy a ahogar por exceso de riego, planta de mierda!',
  ],
  water_vs_electric: [
    '¡Antes de que me frías te mando de cabeza al fondo, rata eléctrica!',
    '¡Agua contra Eléctrico: el que dispare antes manda al otro a pastar!',
  ],
  grass_vs_water: [
    '¡A chupar barro, pescadito de mierda!',
    '¡Gracias por regarme, primo, ahora cómete esta Bomba Germen!',
    '¡Te voy a plantar un huerto entero encima de la crisma!',
  ],
  grass_vs_rock: [
    '¡Mis raíces parten tus piedras como galletas María, pringao!',
    '¡Roca contra Planta: hoy toca jardinería agresiva ×2!',
  ],
  grass_vs_fire: [
    '¡Planta contra Fuego: o clavo este tiro o me dejo hecho carbón!',
    '¡El viento va a mi favor, pirómano de mierda, a correr!',
  ],
  electric_vs_water: [
    '¡Tostadora en la bañera: clásico español de la tabla de tipos!',
    '¡Sardina frita a 100.000 voltios, pedazo de cabrón!',
    '¡Empapao y delante de un Eléctrico: tienes menos luces que una cueva!',
  ],
  electric_vs_rock: [
    '¡Ni tu armadura de piedra te libra de irte por el agujero al mar!',
    '¡Si no te fríe el rayo, te tiro el suelo y a nadar, besugo!',
  ],
  electric_vs_dragon: [
    '¡Resistes los rayos, flipao, pero no resistes el fondo del océano!',
    '¡Calambrazo directo a esas escamas de diva trasnochada!',
  ],
  electric_vs_normal: [
    '¡Un calambrazo en el culo pa despertarte del tutorial, paquete!',
    '¡Te voy a dejar los pelos como escarpias, tipo Normal aburrido!',
  ],
  ghost_vs_psychic: [
    '¡Tanto cabezón de 5.000 de IQ y te cagas patas abajo con un fantasma!',
    '¡Bú, listillo! ¡A ver si tus cucharas frenan este pepinazo ×2!',
  ],
  ghost_vs_ghost: [
    '¡Dos fantasmas dándose hostias: ya estamos muertos, a ver quién duele más!',
    '¡En Torre Lavanda solo cabe uno y tú te vas a la calle, primo!',
  ],
  ghost_vs_normal: [
    '¡Tus golpes normales me atraviesan, pringao, date la vuelta!',
    '¡Inmune a tus mierdas aburridas, experto en darte un infarto!',
  ],
  ghost_vs_fighting: [
    '¡Pega puñetazos al aire todo lo que quieras, ciclao de gimnasio!',
    '¡Tanto batido de proteína y tus puños me pasan de largo, payaso!',
  ],
  psychic_vs_fighting: [
    '¡Mucho bíceps de playa y ni dos neuronas pa esquivar un tiro!',
    '¡Te levanto con la mente antes de que saques el puño, bruto!',
  ],
  psychic_vs_ghost: [
    '¡Me das mal rollo, pero hoy te exorcizo a base de artillería pesada!',
    '¡Ciencia psíquica contra espectro de mercadillo de domingo!',
  ],
  psychic_vs_rock: [
    '¡Muevo montañas con la mente, imagina dónde te tiro a ti, pedrusco!',
    '¡Tanto peso pa que te mande al agua con dos deditos!',
  ],
  fighting_vs_rock: [
    '¡Te voy a hacer gravilla a hostia limpia, pedazo de piedra!',
    '¡Roca mis huevos, cómete este guantazo ×2!',
  ],
  fighting_vs_normal: [
    '¡Tipo Normal delante de un Lucha: hoy cobras doble, chaval!',
    '¡A repartir sopapos reglamentarios ×2 en toda la boca!',
  ],
  fighting_vs_psychic: [
    '¡A ver si tu telequinesis frena un bateo en los dientes, listillo!',
    '¡Mucho cerebro de empollón y cero aguante a las hostias!',
  ],
  rock_vs_fire: [
    '¡Una piedrecita y se acaba tu circo de Fuego, fantasma!',
    '¡Avalancha ×2 directa al mechero, a llorar!',
  ],
  rock_vs_dragon: [
    '¡Pedrusco del bueno contra escamas de niño mimado!',
    '¡A ver cómo vuelas con una pedrada en el ala, chulo!',
  ],
  rock_vs_normal: [
    '¡Tus golpes de chiste me rebotan en el granito, pringao!',
    '¡Pared de piedra contra tipo Normal: te vas a romper los nudillos!',
  ],
  dragon_vs_dragon: [
    '¡En este mapa solo cabe un lagarto con esteroides, largo!',
    '¡Duelo de dragones ×2: el que palme es un Charizard sin papeles!',
  ],
  dragon_vs_fire: [
    '¡Soy Dragón de verdad, no como cierto lagarto enchufao de portada!',
    '¡Tu fuego me calienta la espalda, ahora trágate esto, capullo!',
  ],
  dragon_vs_water: [
    '¡Resisto tu agüita de grifo y te devuelvo meteoritos, besugo!',
    '¡El dragón manda aquí, a nadar con los boquerones!',
  ],
  normal_vs_normal: [
    '¡Pelea de tipos Normales: aquí gana el que tenga más mala hostia!',
    '¡Sin ventajas de tipo, solo pólvora y huevos!',
  ],
  normal_vs_dragon: [
    '¡Soy un tipo Normal con bazooka, me paso tu leyenda por el forro!',
    '¡Sin poderes mágicos y aún así te voy a hundir, flipao!',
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
      lineA: '¡Todo Dios me eligió en la portada, tortuga envidiosa!',
      lineB: '¡Y por eso te borro de un Hidrobomba en el turno 1, lagarto enchufao!',
    },
    {
      lineA: '¡Cuidado con mis alas que queman, chaval!',
      lineB: '¡Cuidado con mis cañones, que te apago la cola a presión, flipao!',
    },
  ],
  blastworm_vs_charizorm: [
    {
      lineA: '¡¿Cuánto te untan por salir en cada juego, lagarto sobrevalorao?!',
      lineB: '¡Más de lo que te va a pagar el seguro tras este pepinazo, capullo!',
    },
  ],
  charizorm_vs_venuworm: [
    {
      lineA: '¡Nadie eligió a Bulbasaur en 1996, asúmelo ya, maceta!',
      lineB: '¡Y aún así aguanto más turnos vivo que tú, mechero con alas!',
    },
  ],
  pikaworm_vs_mimiworm: [
    {
      lineA: '¡Quítate ese disfraz roñoso de los chinos, imitador de mierda!',
      lineB: '¡Al menos mi trapo aguanta una hostia sin llorar a los abogados!',
    },
  ],
  mimiworm_vs_pikaworm: [
    {
      lineA: '¡Mírame, rata vendida de marketing, soy tú pero con trauma real!',
      lineB: '¡Mis abogados de Nintendo van pa allá... junto con este rayo!',
    },
  ],
  pikaworm_vs_mewtworm: [
    {
      lineA: '¡Vaya careto de experimento mal hecho, cabezón sin pelo!',
      lineB: '¡Habla la rata explotada que lleva 30 años currando sin vacaciones!',
    },
  ],
  mewtworm_vs_pikaworm: [
    {
      lineA: '¡Soy el ser más poderoso creado en laboratorio!',
      lineB: '¡Y aún así vendo 50 veces más peluches que tú, calvo amargao!',
    },
  ],
  gyaraworm_vs_pikaworm: [
    {
      lineA: '¡Como me mires con esas mejillas te arranco la cabeza, rata!',
      lineB: '¡×4 Eléctrico, boquerón! ¡Ponme cara de sushi frito!',
    },
  ],
  pikaworm_vs_gyaraworm: [
    {
      lineA: '¡Gyarados delante de mí: pescadito frito del menú del día!',
      lineB: '¡Como falles ese tiro te mastico entero con ketchup, cabrón!',
    },
  ],
  snorworm_vs_machworm: [
    {
      lineA: '¡Deja de sacar bola, ciclao, que me jodes la siesta!',
      lineB: '¡Levántate del suelo, saco de patatas de 460 kilos!',
    },
  ],
  gengworm_vs_alakaworm: [
    {
      lineA: '¡Dos cucharas de comedor escolar y cero reflejos contra un Fantasma!',
      lineB: '¡Con una cuchara me sobra pa doblarte la jeta, payaso!',
    },
  ],
  sylveworm_vs_dragoworm: [
    {
      lineA: '¡Ayyy qué dragón tan grandote y qué inútil contra Hada, pobrecito!',
      lineB: '¡Sonrío por fuera pero por dentro me cago en todos tus lazos!',
    },
  ],
  sylveworm_vs_gompworm: [
    {
      lineA: '¡Uy qué miedo el tiburón de Cynthia... ah no, que soy Hada, pringao!',
      lineB: '¡Quítame esa purpurina de delante o me como el mapa entero!',
    },
  ],
  rayquaworm_vs_dragoworm: [
    {
      lineA: '¡Apártate, cartero fondón, que el cielo tiene dueño!',
      lineB: '¡Al menos yo como caliente y no a dieta de ozono, culebra flipada!',
    },
  ],
  onixworm_vs_blastworm: [
    {
      lineA: '¡Mis rocas no las parte ni Dios!',
      lineB: '¡Te escupo medio vaso de agua y te deshaces como un azucarillo!',
    },
  ],
  psyduworm_vs_alakaworm: [
    {
      lineA: '¡Me va a explotar la cabeza del dolor, joder!',
      lineB: '¡Normal, chaval, con las dos neuronas que tienes dándose cabezazos!',
    },
  ],
  lucaworm_vs_incineworm: [
    {
      lineA: '¡Combate honorable, de guerrero a guerrero!',
      lineB: '¡Honor mis cojones, cómete esta silla plegable en llamas!',
    },
  ],
  scizoworm_vs_charizorm: [
    {
      lineA: '¡No me acerques esa cola ardiendo o te corto en juliana, cabrón!',
      lineB: '¡×4 de Fuego: solo tengo que estornudarte y sales chasqueando!',
    },
  ],
  eeveeworm_vs_mewtworm: [
    {
      lineA: '¡¿Y tú en qué coño evolucionas, calvo psíquico?!',
      lineB: '¡En el motivo por el que hoy vas a cenar en el Centro Pokémon!',
    },
  ],
  ludicoworm_vs_gloomworm: [
    {
      lineA: '¡Eh tronco, ¿tú también vienes del invernadero "especial" de Ruta 5?!',
      lineB: '¡Sí colega... espera, ¿por qué coño nos estamos tirando misiles?!',
    },
  ],
  gloomworm_vs_ludicoworm: [
    {
      lineA: '¡Vaya sombrero más guapo llevas, hermano, pásate algo!',
      lineB: '¡Claro bro, ahí te mando una Bomba Germen cargadita con cariño!',
    },
  ],
  charizorm_vs_pikaworm: [
    {
      lineA: '¡Quítate de en medio, rata enchufada, que aquí mando yo!',
      lineB: '¡Tú eres el segundón desde 1996, lagarto, a mamarla!',
    },
  ],
  snorworm_vs_pikaworm: [
    {
      lineA: '¡Cállate con el Pika-Pika, que me tienes la cabeza como un bombo!',
      lineB: '¡Muévete del camino, gordo de mierda, que tapas media pantalla!',
    },
  ],
  gengworm_vs_mewtworm: [
    {
      lineA: '¡Tanto laboratorio pa que un fantasma te cague encima, calvo!',
      lineB: '¡Cállate, globo morado, que te mando al limbo de un pestañeo!',
    },
  ],
  gyaraworm_vs_charizorm: [
    {
      lineA: '¡¿Cómo coño eres tipo Fuego y no te derrites de vergüenza?!',
      lineB: '¡Dice el gusano de agua que palma con una pila de mando, payaso!',
    },
  ],
  tyranworm_vs_machworm: [
    {
      lineA: '¡Ni se te ocurra acercar esos cuatro brazos de ciclao, cabrón!',
      lineB: '¡×4 de Lucha, pedrusco! ¡Te voy a dejar hecho arena de gato!',
    },
  ],
  metaworm_vs_charizorm: [
    {
      lineA: '¡Mis cuatro cerebros predicen que vas a fallar este tiro, lagarto!',
      lineB: '¡Pues a ver si predicen cómo te derrito esa chapa, tostadora!',
    },
  ],
  blaziworm_vs_blastworm: [
    {
      lineA: '¡A ver si esa concha aguanta una patada de pollo cabreado!',
      lineB: '¡Un chorrazo y te mando directo al menú del KFC, plumífero!',
    },
  ],
  gardeworm_vs_gengworm: [
    {
      lineA: '¡Quítame esa sonrisa de psicópata de delante, bicho asqueroso!',
      lineB: '¡Bú, princesita! ¡A ver si el agujero negro frena mi Bola Sombra!',
    },
  ],
};

/**
 * Type-based 2-worm back-and-forth exchanges across the 10 ElementTypes.
 */
const TYPE_CONVERSATIONS: Partial<Record<`${ElementType}_vs_${ElementType}`, readonly BanterExchange[]>> = {
  fire_vs_grass: [
    {
      lineA: '¡Oye lechuga, ¿te gusta el punto medio o carbonizao del todo?!',
      lineB: '¡Cierra el pico, mechero con patas, que el viento te viene en contra!',
    },
  ],
  water_vs_fire: [
    {
      lineA: '¡A ver cuánto te dura la llamita bajo este manguerazo, chulo!',
      lineB: '¡Como me mojes el culo te juro que reviento tu puta isla!',
    },
  ],
  grass_vs_water: [
    {
      lineA: '¡Gracias por el riego, boquerón, ahora cobra!',
      lineB: '¡No me llames pescado que te hundo la maceta, hippie!',
    },
  ],
  electric_vs_water: [
    {
      lineA: '¡Agua + electricidad: clase de física gratis pa tolais!',
      lineB: '¡Te juro que como me paralices estampo el mando contra la pared!',
    },
  ],
  ghost_vs_psychic: [
    {
      lineA: '¡Adivina qué estoy pensando, cerebrito de mierda!',
      lineB: '¡Que eres un puto pesado y ojalá te trague un cráter!',
    },
  ],
  psychic_vs_fighting: [
    {
      lineA: '¡Mucho gimnasio de barrio y cero neuronas en el coco!',
      lineB: '¡Pues a ver si tu mente frena una hostia a mano abierta!',
    },
  ],
  fighting_vs_rock: [
    {
      lineA: '¡Te voy a dejar hecho grava pa tapar baches!',
      lineB: '¡Pruébalo y te partes los nudillos, flipao de gimnasio!',
    },
  ],
  fighting_vs_normal: [
    {
      lineA: '¡Un tipo Normal delante de mí: menú del día baratito!',
      lineB: '¡Al menos yo no vivo a base de pollo seco y creatina, tarado!',
    },
  ],
  rock_vs_fire: [
    {
      lineA: '¡Una pedrada y se te acaba el espectáculo de fuego, payaso!',
      lineB: '¡No te acerques, montaña con patas, que te fundo!',
    },
  ],
  dragon_vs_dragon: [
    {
      lineA: '¡En este mapa solo cabe un dragón alfa, mindundi!',
      lineB: '¡Pues vete recogiendo tus alas porque el alfa soy yo, fantasma!',
    },
  ],
  water_vs_rock: [
    {
      lineA: '¡Un vasito de agua y te derrites entero, piedrecita!',
      lineB: '¡Acércate a probarlo antes de que te aplaste un pedrusco, capullo!',
    },
  ],
  ghost_vs_normal: [
    {
      lineA: '¡Tus mierdas de ataques normales me atraviesan, pringao!',
      lineB: '¡A ver si también te atraviesa el fondo del mar cuando te tire!',
    },
  ],
};

/**
 * General Pokémon × Worms 2-worm conversations between rivals (attacker -> rival).
 */
export const GENERAL_RIVAL_CONVERSATIONS: readonly BanterExchange[] = [
  {
    lineA: '¿Te das cuenta de que nos manda a matarnos un crío de diez años sin contrato?',
    lineB: '¡Y encima sin cotizar a la Seguridad Social! ¡Cállate y dispara, coño!',
  },
  {
    lineA: '¡Oye, en el Centro Pokémon hay cuatro horas de cola en urgencias!',
    lineB: '¡Pues ve pidiendo vez, gilipollas, que te mando pa allá de una hostia!',
  },
  {
    lineA: '¡Tu Pokéball huele a humedad, a sobaco y a derrota!',
    lineB: '¡Al menos no me dejaron pudriéndome en la Caja 14 del PC, pringao!',
  },
  {
    lineA: '¡Mira qué viento más rico, imposible fallar este pepinazo!',
    lineB: '¡Famosas últimas palabras antes de volarte los huevos tú solo!',
  },
  {
    lineA: '¿En serio llevas tres turnos escondido en ese agujero de rata?',
    lineB: '¡Se llama táctica defensiva, pedazo de psicópata!',
  },
  {
    lineA: '¡Como me tires al agua me chivo al Profesor Oak!',
    lineB: '¡Oak ni se acuerda del nombre de su nieto, chivato de mierda!',
  },
  {
    lineA: '¡Me he metido tres Caramelos Raros caducados y veo doble, tronco!',
    lineB: '¡De puta madre, dispara al otro que yo estoy aquí tan a gusto!',
  },
  {
    lineA: '¿Pa esto aprendimos 4 ataques? ¿Pa acabar liándonos a bazookazos?',
    lineB: '¡La MO09 "Hostia con Pólvora" es la mejor del juego, espabila!',
  },
  {
    lineA: '¡Tienes pinta de que te pillaron con una Pokéball del Mercadona!',
    lineB: '¡Mejor eso que ser esclavo de MO Corte toda tu puta vida!',
  },
  {
    lineA: '¡Quieto parao, que estoy midiendo el ángulo con regla y cartabón!',
    lineB: '¡Tómate tu tiempo, crack, que te quedan 4 segundos en el reloj!',
  },
  {
    lineA: '¡Me vendieron combates por turnos elegantes, no esta puta jungla!',
    lineB: '¡Bienvenido a PokéWorms, chaval: aquí el suelo es de alquiler!',
  },
  {
    lineA: '¡A ti te subieron de nivel a base de Repartir Experiencia, vago!',
    lineB: '¡Y aún así apunto mil veces mejor que toda tu banda de paquetes!',
  },
  {
    lineA: '¡Oye, eso que brilla ahí abajo es un botiquín o una mina?!',
    lineB: '¡Acércate a olerlo, hazme ese favor, tolai!',
  },
  {
    lineA: '¡Ni las carreteras de mi pueblo tienen tantos socavones como este mapa!',
    lineB: '¡Espera a que salgan las Súper Armas y verás qué obra te monto!',
  },
  {
    lineA: '¡Te queda menos vida que batería a un móvil del 2012!',
    lineB: '¡Con 1 HP me sobra pa mandarte a hacer gárgaras al agua, bocazas!',
  },
  {
    lineA: '¡¿Cuánto llevas campeando detrás de esa piedra, pedazo de cagón?!',
    lineB: '¡Hasta que te quedes sin turno o aprendas a disparar, manco!',
  },
  {
    lineA: '¡¿QUÉ PASA?! ¡¿YA NO SE PUEDE BOMBARDEAR TRANQUILO EN ESTE PAÍS?!',
    lineB: '¡Cállate ya, borracho, que llevas dos turnos fallando a bocajarro!',
  },
  {
    lineA: '¡Como me toques me pillo un cabreo y me voy a mi casa, aviso!',
    lineB: '¡Pues lárgate ya y ahórranos ver tus cantadas, llorón!',
  },
  {
    lineA: '¡Oye, tu equipo parece una excursión del IMSERSO con granadas!',
    lineB: '¡Pues los abuelos te estamos dando un repaso que flipas, chaval!',
  },
  {
    lineA: '¡Tu entrenador tiene cara de pagar el alquiler con tarjetas de Pokémon!',
    lineB: '¡Y el tuyo de perder contra el primer cazabichos de Ruta 2, payaso!',
  },
  {
    lineA: '¡Tío, como falles este disparo te echo del grupo de WhatsApp!',
    lineB: '¡Cierra la boca, bocazas, que ahora te tragas el misil entero!',
  },
  {
    lineA: '¡Oye, ¿sabes que tu cara da más pena que un lunes lloviendo?!',
    lineB: '¡Y tu puntería más pena que el Wi-Fi de Renfe, gilipollas!',
  },
  {
    lineA: '¡Me das tanto asco que ni con una Master Ball te tocaba!',
    lineB: '¡Pues prepárate que te voy a tocar la cara con un bazooka!',
  },
  {
    lineA: '¡Eh tronco, ¿tú naciste así de manco o fuiste a cursillos?!',
    lineB: '¡Voy a hacer un cursillo de hundirte en el mar ahora mismo, pringao!',
  },
];

/**
 * Ally-to-ally 2-worm banter (active worm -> alive teammate).
 */
export const ALLY_BANTER_CONVERSATIONS: readonly BanterExchange[] = [
  {
    lineA: '¡Oye compi, quítate de en medio que hoy el viento viene borrachuzo!',
    lineB: '¡Como me des fuego amigo te libero en Ruta 2 y me quedo tu cama!',
  },
  {
    lineA: '¡Cúbreme tronco, que me voy a marcar la jugada del siglo!',
    lineB: '¡Eso mismo dijiste antes de volarnos el puente, pedazo de animal!',
  },
  {
    lineA: '¿Te importa si trinco ese botiquín antes que tú, colega?',
    lineB: '¡Si no la cagas en este turno es tuyo, egoísta de mierda!',
  },
  {
    lineA: '¡Fíate de mí, tengo el viento calculadísimo!',
    lineB: '¡Por tu madre, no vuelvas a darle a la puta piedra de delante!',
  },
  {
    lineA: '¡Al próximo que se ría de mi puntería lo mando al agua!',
    lineB: '¡Empieza por darle a los otros y deja de darnos a nosotros, crack!',
  },
  {
    lineA: '¡Si ganamos nos pagan en Caramelos Raros, ¿no?!',
    lineB: '¡Nos pagan con no palmar hoy, que ya es bastante con lo manco que eres!',
  },
  {
    lineA: '¡Tío, me da que el de enfrente me tiene manía!',
    lineB: '¡Normal, si no paras de insultarle y luego fallas el tiro, bocazas!',
  },
  {
    lineA: '¡Oye, si muero en este turno, dime que me vengarás!',
    lineB: '¡Depende de si me dejas tus bayas en herencia, pringao!',
  },
  {
    lineA: '¡Colega, creo que los de enfrente están tilteadísimos!',
    lineB: '¡De puta madre, remátalos ahora que están temblando, máquina!',
  },
  {
    lineA: '¡Oye, ¿tú también cobras en negro del Profesor Oak?!',
    lineB: '¡Shhh, cállate que como se entere Hacienda nos embarga el mapa!',
  },
];

/**
 * 2-worm retort after a missed shot (mocking rival -> embarrassed shooter).
 */
export const MISS_RETORT_REPLIES: readonly string[] = [
  '¡Cierra el buzón, que ha sido el puto viento traicionero!',
  '¡Era un tiro de aviso pa acojonarte, pringao!',
  '¡Se me ha resbalado el dedo en la barra, me cago en la leche!',
  '¡Estaba midiendo la física del cráter, listillo de mierda!',
  '¡Ríete ahora, que en el próximo turno te borro la sonrisa a hostias!',
  '¡Ha habido lag en el mando, eso no cuenta, gilipollas!',
  '¡Que te den por culo, que me ha entrao el sol en la pantalla!',
  '¡He fallao aposta pa darte ventaja, que das demasiada pena!',
  '¡El teclado está sucio, cabrón, ya verás la siguiente!',
  '¡A callar, fantasma, que el tuyo de antes fue aún peor!',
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
  '¡MEGA EVOLUCIÓN! ¡Ahora sí que estáis jodidos, panda de pringaos!',
  '¡Se acabó el cachondeo: modo jefe cabreao activao!',
  '¡Subidón al nivel 100 de golpe, a correr que os parto la cara!',
  '¡Brillo dorado, +100% de mala hostia y cero piedad!',
  '¡RESPETAD MI AUTORIDAD EVOLUCIONADA, CAPULLOS!',
];

export const COMBO_QUIPS: readonly string[] = [
  '¡COMBO ELEMENTAL! ¡Toma clase de química en toda la jeta!',
  '¡Reacción en cadena de manual, a llorar a casa!',
  '¡Eso no sale ni en la Pokédex del chocho de Oak!',
  '¡Dos elementos y cero dignidad en el equipo rival!',
  '¡MENUDO HOSTIÓN ELEMENTAL, RECOGED LOS CACHOS!',
];

export const CRATE_PICKUP_QUIPS: Record<'medkit' | 'ammo' | 'berry', readonly string[]> = {
  medkit: [
    '¡BOTIQUÍN PA LA SACA! ¡A llorar a la Seguridad Social, pringaos!',
    '¡Chute de morfina Pokémon, ya estoy como un toro, cabrones!',
    '¡El que se fue a Sevilla perdió su botiquín, panda de tolais!',
    '¡Curadito y con ganas de partir caras, os jodéis!',
    '¡Me acabo de ahorrar cuatro horas de cola con la enfermera Joy!',
  ],
  ammo: [
    '¡ARMA NUEVA! ¡Id preparando el culo que viene curva, chavales!',
    '¡Menudo pepino me acaba de caer del cielo, a correr cabrones!',
    '¡Pólvora gratis sin pasar por Hacienda, hoy cobráis doble!',
    '¡Hostia qué juguetito! ¡RESPETAD MI AUTORIDAD ARMADA!',
    '¡Papá Noel me ha traído destrucción masiva pa vuestras jetas!',
  ],
  berry: [
    '¡Bayas de estraperlo, ya estoy fino filipino, payasos!',
    '¡Mío, muertos de hambre! ¡Ni las migas os dejo!',
    '¡A comer fruta y a reventar gusanos, dieta mediterránea!',
    '¡Quita de ahí, gorrón, que estas bayas tienen mi nombre!',
  ],
};

export const LOW_HP_TURN_QUIPS: readonly string[] = [
  '¡NO HE OÍDO LA CAMPANA, CABRONES, SIGO EN PIE!',
  '¡Estoy a un estornudo de palmar, pero a uno me llevo por delante!',
  '¡Me queda menos vida que ganas de currar un lunes, joder!',
  '¡Un soplido más y acabo como Kenny, así que voy a lo loco!',
  '¡Con esta mierda de HP todavía os meto un susto, fantasmas!',
  '¡Estoy tieso, cojo y cabreado: la peor combinación pa vosotros!',
  '¡Ni la enfermera Joy me coge el teléfono ya, a morir matando!',
];

export const STATUS_AILMENT_QUIPS: Record<'burn' | 'poison' | 'paralyze', readonly string[]> = {
  burn: [
    '¡QUE ME ARDE EL CULO, HOSTIA PUTA, TIRAD AGUA!',
    '¡Estoy más quemao que la moto de un hippie, cabrones!',
    '¡Me estoy haciendo a la plancha, hijo de puta, apágame!',
    '¡Huelo a torreznos y no me hace ni puta gracia!',
    '¡Fuego en el ojete y cero extintores, vaya mierda de mapa!',
  ],
  poison: [
    '¡Joder qué veneno, ni el garrafón de las fiestas de mi pueblo!',
    '¡Esto pica más que un kebab de 3 pavos a las cinco de la mañana!',
    '¡Voy a potar encima de todo tu equipo, cerdo de mierda!',
    '¡Me habéis envenenao, ratas de alcantarilla sin honor!',
  ],
  paralyze: [
    '¡NO SIENTO LAS PIERNAS, JODER, QUÉ CALAMBRAZO!',
    '¡Estoy más tieso que una mojama, puto calambre de mierda!',
    '¡Me tiembla hasta el alma, cabrones, no puedo ni andar!',
    '¡Puto tipo Eléctrico, me has dejao bailando la Macarena!',
  ],
};

export const SUDDEN_DEATH_QUIPS: readonly string[] = [
  '¡MUERTE SÚBITA! ¡SE ACABÓ EL CACHONDEO, A CORRER TODOS!',
  '¡QUE SUBE EL AGUA, CABRONES, SÁLVESE QUIEN PUEDA!',
  '¡ME CAGO EN TODO, QUE NOS AHOGAMOS COMO RATAS!',
  '¡Ahora sí que va a arder Troya, panda de cagones!',
  '¡El último que llegue arriba es un Magikarp sin derechos!',
  '¡Pánico total: ni el Titanic se hundía tan rápido, joder!',
];

export const TICKER_FRIENDLY_TEMPLATES: readonly string[] = [
  '💀 ¡FUEGO AMIGO! {attacker} acaba de reventar a su propio colega {victim} por tolai.',
  '🤦 {attacker} le metió un pepinazo en la cara a su compi {victim}. ¡Menudo cuadro!',
  '🚨 {attacker} reportado por traicionar a {victim} teniendo el mismo color, vaya paquete.',
  '🤡 {attacker} disparó a {victim} como si le pagara el equipo rival.',
];

export const TICKER_SUPER_EFFECTIVE_TEMPLATES: readonly string[] = [
  '⚡ ¡SÚPER EFICAZ! {attacker} le arrancó {dmg} HP a {victim} de una hostia limpia.',
  '💥 {attacker} le dio a {victim} donde más jode (-{dmg} HP). ¡A llorar!',
  '🔥 ¡MENUDO VIAJE! {victim} se comió -{dmg} HP de {attacker} sin anestesia.',
  '💣 {attacker} mandó a {victim} a urgencias del Centro Pokémon (-{dmg} HP).',
];

export const TICKER_DROWN_TEMPLATES: readonly string[] = [
  '🌊 ¡{name} se fue a dormir con los Magikarp! A mamarla.',
  '🏊 {name} descubrió tarde que no tiene MO Surf y se tragó medio océano.',
  '💦 ¡Splash! {name} ahora paga alquiler en el fondo del mapa.',
  '🐟 ¡Gluglú! {name} se ha convertido en merienda pa los Gyarados.',
];

export const TICKER_KO_TEMPLATES: readonly string[] = [
  '☠️ ¡Oh Dios mío, han matado a {name}! ¡Hijos de puta!',
  '💥 ¡KO! {name} voló en mil píxeles y dejó el suelo perdido.',
  '🪦 ¡{name} directo al Centro Pokémon en bolsa de plástico!',
  '💀 ¡{name} ha palmado! Ni la enfermera Joy arregla ese destrozo.',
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
  if (list.length === 0) return '¡A por ellos, cabrones!';
  return pickFrom(list, rand);
}
