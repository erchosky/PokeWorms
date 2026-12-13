import type { StoryLevelId } from './storyTypes';

/**
 * One fossil buried in the second level of every chapter. Digging it out (blasting the rock above
 * it away) saves a page of «El Archivo de Gloomworm»: his past, told by the things he buried.
 * The runtime places it deterministically under solid ground near the middle of the map.
 */
export interface StoryFossilDef {
  id: string;
  chapter: number;
  levelId: StoryLevelId;
  /** Which of the four terrain fossil sprites to draw (0–3). */
  sprite: 0 | 1 | 2 | 3;
  title: string;
  lore: string;
}

export const STORY_FOSSILS: readonly StoryFossilDef[] = [
  { id: 'f01', chapter: 1, levelId: '1-2', sprite: 0, title: 'La bandana roja', lore: 'Antes de ser Maestro del Juego, Gloomworm era un brote más en la Pradera. La bandana se la regaló su abuela «pa que te vean, que eres muy pequeñajo». Nunca se la ha quitado.' },
  { id: 'f02', chapter: 2, levelId: '2-2', sprite: 1, title: 'Carné de socorrista caducado', lore: 'Gloomworm aprobó el curso de socorrista en Islas Espuma a la tercera. Se le caducó el carné el mismo día que se le ocurrió abrir un parque acuático sin licencia.' },
  { id: 'f03', chapter: 3, levelId: '3-2', sprite: 2, title: 'La primera factura', lore: 'Una factura de calefacción del Volcán Canela de 12.000 Pokédólares. A nombre de Gloomworm. Concepto: «volcán». Aquí empezó a hacer trampas: alguien tenía que pagarla.' },
  { id: 'f04', chapter: 4, levelId: '4-2', sprite: 3, title: 'Foto con Gengworm', lore: 'Una foto vieja: Gloomworm y Gengworm de jóvenes, sonriendo en la Torre Lavanda. Por detrás, a boli: «Socios para siempre». Gengworm aún la tiene enmarcada. Gloomworm la enterró.' },
  { id: 'f05', chapter: 5, levelId: '5-2', sprite: 0, title: 'El contrato', lore: 'Un contrato sellado con tinta de Ruta 5: «El abajo firmante gestionará el tablero en exclusiva para EL COLECCIONISTA». Sin sueldo. Sin vacaciones. Firma: un garabato con bandana.' },
  { id: 'f06', chapter: 6, levelId: '6-2', sprite: 1, title: 'Carta de dimisión (sin enviar)', lore: 'Diecisiete borradores de la misma carta. «Querido Coleccionista: me piro.» Ninguno llegó a enviarse. El último está mordisqueado por los bordes, de los nervios.' },
  { id: 'f07', chapter: 7, levelId: '7-2', sprite: 2, title: 'Recibo de la Recaudadora', lore: 'Cada mes, la Recaudadora le cobraba a Gloomworm «la cuota del tablero». Por eso estaba siempre sin blanca y por eso te robaba las cajas doradas. No es excusa, pero lo explica.' },
  { id: 'f08', chapter: 8, levelId: '8-2', sprite: 3, title: 'Mapa del archipiélago', lore: 'Un mapa dibujado por Gloomworm con una ruta de huida marcada en rojo. Nunca la usó. Al margen escribió: «¿Y si se enfada?». Tachado. Debajo: «¿Y si no?».' },
  { id: 'f09', chapter: 9, levelId: '9-2', sprite: 0, title: 'Escama de escarcha', lore: 'El Dragón de Escarcha guardaba la puerta de la cámara del Coleccionista. Gloomworm le llevaba sopa caliente los domingos. Por eso el Dragón nunca le congeló del todo.' },
  { id: 'f10', chapter: 10, levelId: '10-2', sprite: 1, title: 'La vitrina vacía', lore: 'Una etiqueta de vitrina: «Ejemplar n.º 1: GLOOMWORM (en préstamo)». El Coleccionista no lo contrató: lo tenía catalogado. Gloomworm también era una pieza de su colección.' },
  { id: 'f11', chapter: 11, levelId: '11-2', sprite: 2, title: 'Plano del tablero', lore: 'Los planos originales del tablero, firmados por La Arquitecta. Hay una nota de Gloomworm pegada con celo: «Esta sala no tiene salida. ¿Es un error?». Respuesta a lápiz: «No».' },
  { id: 'f12', chapter: 12, levelId: '12-2', sprite: 3, title: 'Píxel suelto', lore: 'Un trozo del tablero que se cayó durante un glitch. Gloomworm lo guardó «por si hay que arreglarlo». Nunca supo arreglar nada, pero lo guardaba todo.' },
  { id: 'f13', chapter: 13, levelId: '13-2', sprite: 0, title: 'Llave del Alcaide', lore: 'Una llave oxidada con la etiqueta «Celda 3». Gloomworm la robó una noche para abrirle la puerta a un prisionero del Alcaide. Se la devolvió por la mañana, toda pringada de miel, y nadie preguntó nada.' },
  { id: 'f14', chapter: 14, levelId: '14-2', sprite: 1, title: 'Grieta en un frasco', lore: 'Gloomworm metió un trocito de La Grieta en un frasco de mermelada para estudiarla. La Grieta creció y se comió el frasco, la etiqueta y media estantería. Lección aprendida, más o menos.' },
  { id: 'f15', chapter: 15, levelId: '15-2', sprite: 2, title: 'Último aviso', lore: 'Una nota de La Arquitecta: «Si el tablero se rompe, todos los que estén dentro se quedan dentro». Gloomworm la leyó y decidió romperlo igual. Contigo dentro. Confiaba en ti.' },
  { id: 'f16', chapter: 16, levelId: '16-2', sprite: 3, title: 'Cásting rechazado', lore: 'Una ficha de cásting de hace años: «GLOOMWORM — Comentarista. Motivo de rechazo: demasiado sincero». La Presentadora la firmó. Ahora él comenta el programa en directo. Ironías.' },
  { id: 'f17', chapter: 17, levelId: '17-2', sprite: 0, title: 'Dorsal número 0', lore: 'Gloomworm se apuntó una vez a La Gran Carrera. Salió el último, llegó el último y se llevó el premio al «espíritu deportivo». Lo tiene en el salón, al lado de la bandana.' },
  { id: 'f18', chapter: 18, levelId: '18-2', sprite: 1, title: 'Guante del duelista', lore: 'El Duelista retó a Gloomworm hace años. Gloomworm no se presentó: se quedó cuidando a un brote enfermo de la Pradera. El Duelista aún le llama cobarde. El brote se curó y hoy es el que riega toda la Pradera.' },
  { id: 'f19', chapter: 19, levelId: '19-2', sprite: 2, title: 'Foco fundido', lore: 'El foco que se fundió en el estreno del programa. Gloomworm lo fundió a propósito para que nadie viera llorar a La Estrella en directo. Nunca se lo dijo a nadie. Hasta ahora.' },
  { id: 'f20', chapter: 20, levelId: '20-2', sprite: 3, title: 'La lista', lore: 'Una lista vieja escrita por Gloomworm: «Cosas que quiero antes de jubilarme: 1. Salir del tablero. 2. Un amigo de verdad. 3. Vacaciones pagadas». Las tres están tachadas. Con tu letra.' },
];

export function fossilForLevel(levelId: StoryLevelId): StoryFossilDef | undefined {
  return STORY_FOSSILS.find((f) => f.levelId === levelId);
}
