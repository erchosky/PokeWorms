import type { StoryLevelDef, StoryObjectiveDef, StoryStarDef } from './storyTypes';

/** Player-facing wording of objectives and stars (rules card, result panel, docs). */

export function objectiveLabel(o: StoryObjectiveDef, level: StoryLevelDef): string {
  switch (o.kind) {
    case 'eliminate':
      return `Vence a ${level.enemies?.name ?? 'los rivales'}`;
    case 'free_captives':
      return `Libera a ${(level.captives ?? []).length === 1 ? 'al prisionero' : 'los prisioneros'}`;
    case 'destroy_effigies':
      return `Rompe las ${(level.props ?? []).filter((p) => p.kind === 'effigy').length} efigies`;
    case 'defeat_boss':
      return `Derrota a ${level.boss?.name ?? 'el Guardián'}`;
    case 'reach_flag': {
      const flag = (level.props ?? []).find((p) => p.kind === 'flag');
      const where = flag?.label ? `«${flag.label}»` : 'la meta';
      return o.count === 'all' ? `Lleva a todo tu equipo a ${where}` : o.count === 1 ? `Llega a ${where}` : `Lleva a ${o.count} gusanos a ${where}`;
    }
    case 'visit_flags':
      return `Visita los ${(level.props ?? []).filter((p) => p.kind === 'flag').length} puntos marcados`;
    case 'light_candles':
      return `Enciende las ${(level.props ?? []).filter((p) => p.kind === 'candle').length} velas con Fuego`;
    case 'ring_bells':
      return `Toca las ${(level.props ?? []).filter((p) => p.kind === 'bell').length} campanas en orden`;
    case 'collect_crates':
      return `Recoge ${o.count} cajas antes de que se las lleve el agua`;
    case 'survive':
      return `Aguanta ${o.rounds} rondas`;
    case 'destroy_kind':
      return o.label;
    case 'hold_zone':
      return `Controla la zona al final de ${o.rounds} rondas`;
    case 'escort': {
      const vip = (level.captives ?? []).find((c) => c.vip);
      return `Lleva a ${vip?.name ?? 'tu protegido'} hasta la salida`;
    }
    case 'hype':
      return `Llena el aplausómetro hasta ${o.amount} (daño, golpes súper eficaces, KO y combos)`;
  }
}

export function starLabel(s: StoryStarDef): string {
  switch (s.kind) {
    case 'free_all_by_round':
      return `Libera a todos en ${s.round} rondas o menos`;
    case 'min_hp':
      return `Que nadie baje de ${s.hp} PV`;
    case 'grab_crate':
      return 'Coge tú la caja dorada';
    case 'win_by_round':
      return `Gana en ${s.round} rondas o menos`;
    case 'rescue_all':
      return 'Rescata a todos los prisioneros';
    case 'max_shots':
      return s.shots === 0 ? 'Sin disparar ni una vez' : s.shots === 1 ? 'Usa un solo disparo' : `Usa ${s.shots} disparos o menos`;
    case 'multi_break':
      return 'Rompe dos efigies con un solo disparo';
    case 'drown_enemies':
      return `Ahoga a ${s.count} enemigos`;
    case 'no_losses':
      return 'No pierdas a nadie';
    case 'boss_heal_under':
      return `Que el jefe se cure menos de ${s.hp} PV`;
    case 'all_reach':
      return 'Que llegue todo el equipo';
    case 'collect_all':
      return 'Recoge todas las cajas';
    case 'eruption_kos':
      return s.count === 1 ? 'Acaba con un rival usando una erupción' : `Acaba con ${s.count} rivales usando erupciones`;
    case 'props_before_round':
      return `Destruye todos los ${s.prop === 'bellows' ? 'fuelles' : 'objetivos'} antes de la ronda ${s.round + 1}`;
    case 'candles_by_round':
      return `Enciende todas las velas en ${s.round} rondas o menos`;
    case 'no_wrong_bell':
      return 'No desafines ninguna campana';
    case 'no_friendly_fire':
      return 'No hieras a un aliado';
    case 'pull_levers':
      return `Tiende ${s.count} puentes`;
    case 'recover_weapons':
      return `Recupera ${s.count} armas robadas`;
    case 'combo':
      return 'Provoca un combo elemental';
    case 'bomb_kos':
      return s.count === 1 ? 'Acaba con un rival usando una bomba' : `Acaba con ${s.count} rivales usando bombas`;
    case 'vip_hp':
      return `Que tu protegido llegue con ${s.hp} PV o más`;
    case 'no_gas_damage':
      return 'Que el gas no toque a nadie de tu equipo';
    case 'hype':
      return `Termina con el aplausómetro en ${s.amount} o más`;
  }
}

export function levelStarLabels(level: StoryLevelDef): [string, string, string] {
  return ['Completa el nivel', starLabel(level.stars[0]), starLabel(level.stars[1])];
}

export function rewardLabel(level: StoryLevelDef): string | null {
  if (typeof level.reward === 'object') return level.reward.label;
  if (level.reward === 'heal_team') return 'Tu equipo se cura por completo';
  if (level.reward === 'recruit_boss') return `${level.boss?.name ?? 'El Guardián'} se une a tu equipo`;
  if (level.captives?.some((c) => c.joinsRoster)) return 'Los rescatados se unen a tu equipo';
  return null;
}
