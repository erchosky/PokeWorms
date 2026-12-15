/**
 * What freed captives and story bosses shout during a level. Text only: StoryRuntime decides when
 * each line plays. Keyed by skin id; skins without an entry use the runtime's generic line.
 */
export const CAPTIVE_FREE_LINES: Record<string, string> = {
  blastworm: '¡POR FIN! ¡Sin pasar la ITV y encerrado con este tufo! ¡A repartir manguerazos!',
  venuworm: '¡Me cago en Gloomworm! ¡Me copiaba el invernadero de Ruta 5 y encima me enjaula!',
  pikaworm: '¡Pika-QUE TE JODAN, Gloomworm! ¡Mis abogados de Nintendo te embargan hasta la bandana!',
  jigglyworm: '¡Lalaaa… AHORA OS PINTO LA CARA Y OS PLANTO UNA GRANADA, CABRONES!',
  snorworm: '¡Me habéis jodido la siesta dentro de la vitrina! ¡A repartir hostias!',
  lucaworm: '¡Siento el aura del Coleccionista… apesta a especulador! ¡A por él!',
  ludicoworm: '¡Hostia tronco, menuda empalmada llevaba en esa jaula! ¡Pasa las bombas!',
  psyduworm: '¡Ayyy mi cabeza… me meto un Enantyum y reviento a estos porteros!',
};

/** Bosses taunt as they enter phase 2 and phase 3. */
export const BOSS_PHASE_LINES: Record<string, { p2: string; p3: string }> = {
  torterworm: {
    p2: '¡ME HABÉIS CHAMUSCAO EL CÉSPED, CABRONES! ¡SACO LOS BROTES Y LA DERRAMA!',
    p3: '¡SE ACABÓ LA JUNTA DE VECINOS! ¡GLOOMWORM, SUELTA LAS MINAS YA!',
  },
  gyaraworm: {
    p2: '¡SEIS AÑOS SIENDO MAGIKARP PA QUE ME VACILÉIS! ¡TRAGAD REMOLINOS!',
    p3: '¡ME CAGO EN COSTAS Y EN VUESTRAS TOALLAS! ¡TSUNAMI PA TODOS!',
  },
  incineworm: {
    p2: '¡AQUÍ NO HAY ÁRBITRO, PRINGAOS! ¡SILLAZO EN LLAMAS Y ERUPCIONES!',
    p3: '¡EL CINTURÓN NO SE TOCA! ¡OS VOY A DEJAR EL SUELO HECHO BRASAS!',
  },
  gengworm: {
    p2: '¡JEJEJE… ME CAMBIO DE SITIO CONTIGO Y DE PASO TE CHORICEO LOS CALCETINES!',
    p3: '¡APAGÓN POR IMPAGO A LA ELÉCTRICA! ¡A VER SI ME VEIS AHORA, TOLAIS!',
  },
  tyranworm: {
    p2: '¡CONSTRUCTORA TYRANWORM AL ATAQUE! ¡OS TIRO EL TECHO SIN PERMISO!',
    p3: '¡VOY A DEJAR ESTO COMO UN DESCAMPAO DE POLÍGONO! ¡A NADAR!',
  },
  gloomworm: {
    p2: '¡RESPETAD MI AUTORIDAD, CABRONES! ¡SACO MI TUFO DE RUTA 5 Y APAGO LA LUZ!',
    p3: '¡NI EN HACIENDA ME HAN APRETADO TANTO! ¡GAS Y BOMBAS PA TODOS!',
  },
  togeworm: {
    p2: '¡PAZ, AMOR Y EMBARGO CAUTELAR EN VUESTRA CARA, MOROSOS!',
    p3: '¡RECARGO DE APREMIO DEL 200 %! ¡A PAGAR EN ESPECIE, PRINGAOS!',
  },
  greniworm: {
    p2: '¡CON LA LANCHA NO ME PILLA NI LA GUARDIA CIVIL! ¡TOMAD FARDOS EXPLOSIVOS!',
    p3: '¡MASCLETÀ MARINA Y TSUNAMI! ¡A BUCEAR CON LOS PERCEBES!',
  },
  dragoworm: {
    p2: '¡CORREOS EXPRÉS: PAQUETE CONGELADO SIN AVISO EN EL BUZÓN!',
    p3: '¡TENGO TRES ÓRDENES DE ALEJAMIENTO Y HOY OS CAE LA CUARTA EN FORMA DE ERUPCIÓN!',
  },
  mewtworm: {
    p2: '¡NO TOQUÉIS MIS VITRINAS GRADUADAS PSA 10, PLEBEYOS DE MIERDA!',
    p3: '¡SOY UN CLON CON CARTERA DE CRIPTOS Y VOY A LIQUIDAROS EL MAPA ENTERO!',
  },
  flygaworm: {
    p2: '¡ME DEJARON SIN MEGA EVOLUCIÓN, PUES YO OS DEJO SIN GRAVEDAD, CABRONES!',
    p3: '¡SE ACABÓ VOLAR! ¡GRAVEDAD DE PLOMO Y MINAS PA TODOS LOS MANCOS!',
  },
  mimiworm: {
    p2: '¡ERROR 404! ¡MI TRAPO DEL CHINO SE MULTIPLICA Y OS BARAJA EL SERVIDOR!',
    p3: '¡PANTALLAZO NEGRO Y TRAGAPERRAS! ¡A VER QUÉ ARMA TE SALE, PRINGAO!',
  },
  snorworm: {
    p2: '¡NO ESTOY GORDO, SOY DE HUESO ANCHO! ¡TORRETAS ARRIBA QUE ME JODÉIS LA SIESTA!',
    p3: '¡CIERRE PERIMETRAL! ¡GAS, MINAS Y CERO PIEDAD CON LOS PESADOS!',
  },
  cerulworm: {
    p2: '¡NO ES UNA FASE, MAMÁ! ¡APAGO LA LUZ Y OS CAMBIO DE SITIO!',
    p3: '¡OS RAJO EL MAPA COMO HACIENDA RAJA LA NÓMINA! ¡TODO AL ABISMO!',
  },
  metaworm: {
    p2: '¡NO PIERDO: REDISEÑO CON UN 400 % DE SOBRECOSTE! ¡GRAVEDAD FUERA!',
    p3: '¡DEMOLICIÓN TOTAL! ¡QUE CAIGAN LOS BORDES, SUBA EL GAS Y GIRE LA RULETA!',
  },
  alakaworm: {
    p2: '¡5.000 DE IQ Y TRES CAFÉS CARGADOS! ¡TURNOS DE 20 SEGUNDOS Y MINAS!',
    p3: '¡BOTÓN ROJO PA TODOS! ¡VEREDICTO FINAL CON VENDAVAL EN VUESTRA CARA!',
  },
  zapworm: {
    p2: '¡200.000 VOLTIOS Y CERO ANTIDOPING! ¡15 SEGUNDOS POR TURNO, LENTOS!',
    p3: '¡ÚLTIMA VUELTA CON MAREA BESTIAL Y MINAS! ¡NO ME PILLA NI EL RADAR!',
  },
  lucaworm: {
    p2: '¡ME HA SUBIDO EL BATIDO DEL GYM! ¡15 SEGUNDOS Y TE HAGO EL CAMBIAZO!',
    p3: '¡FUERA FOCOS Y MINAS AL SUELO! ¡EL HONOR ME LO DEJÉ EN EL CAMERINO!',
  },
  jigglyworm: {
    p2: '¡TRES DÍAS DE EMPALMADA Y CÁMARAS EN DIRECTO! ¡NADIE ME QUITA EL FOCO!',
    p3: '¡MÁQUINA DE HUMO DE RUTA 5 Y RULETA! ¡A CANTAR A LA LLORERÍA, PRINGAOS!',
  },
  sylveworm: {
    p2: '¡ESTO ES TELEVISIÓN DE VERDAD! ¡DOBLES, CÁMARAS Y CAMBIO DE PLANO!',
    p3: '¡FINAL DE INFARTO A 50 PV! ¡SI CAE MI AUDIENCIA NOS HUNDIMOS TODOS!',
  },
};
