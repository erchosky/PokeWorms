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
      return `Derrota al ${level.boss?.name ?? 'Guardián'}`;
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
      return `Usa ${s.shots} disparos o menos`;
    case 'multi_break':
      return 'Rompe dos efigies con un solo disparo';
    case 'drown_enemies':
      return `Ahoga a ${s.count} enemigos`;
    case 'no_losses':
      return 'No pierdas a nadie';
    case 'boss_heal_under':
      return `Que el jefe se cure menos de ${s.hp} PV`;
  }
}

export function levelStarLabels(level: StoryLevelDef): [string, string, string] {
  return ['Completa el nivel', starLabel(level.stars[0]), starLabel(level.stars[1])];
}

export function rewardLabel(level: StoryLevelDef): string | null {
  if (level.reward === 'heal_team') return 'El manantial cura a todo el equipo';
  if (level.reward === 'recruit_boss') return 'El Guardián se une a tu equipo';
  if (level.captives?.some((c) => c.joinsRoster)) return 'Los rescatados se unen a tu equipo';
  return null;
}
