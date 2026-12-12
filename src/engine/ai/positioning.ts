import type { CrateEntity, WormEntity } from '../types';
import { getAiPersonality } from './aiShared';

type Direction = -1 | 1;

// Leave enough room to brake before crossing the 34 px trigger radius.
// A mine behind the worm must never prevent it from escaping.
export function mineAhead(worm: WormEntity, dir: Direction, crates: readonly CrateEntity[], distance = 14) {
  return crates.some(c => {
    if (!c.alive || c.kind !== 'mine' || !c.grounded) return false;
    const dx = (c.x - worm.x) * dir;
    return dx > 0 && Math.hypot(Math.max(0, dx - distance), c.y - worm.y) < 36;
  });
}

export function choosePickup(worm: WormEntity, crates: readonly CrateEntity[], safe: (dir: Direction) => boolean) {
  const { burnTurns, poisonTurns, paralyzeTurns } = worm.status;
  const needsCure = burnTurns > 0 || poisonTurns > 0 || paralyzeTurns > 0;
  let best: CrateEntity | undefined;
  let bestScore = -Infinity;
  for (const c of crates) {
    const dx = Math.abs(c.x - worm.x);
    const dy = Math.abs(c.y - worm.y);
    if (!c.alive || !c.grounded || c.kind === 'mine' || dx > 100 || dy > 35) continue;
    const dir = c.x < worm.x ? -1 : 1;
    if (mineAhead(worm, dir, crates, Math.max(14, dx - 20)) || !safe(dir)) continue;
    // Mystery crates all have the same value. Never peek at their contents.
    let value = 40;
    if (c.kind === 'medkit' || c.kind === 'berry') {
      const heal = Math.min(worm.maxHp - worm.hp, c.kind === 'medkit' ? 35 : 20);
      if (heal <= 0 && !needsCure) continue;
      value = heal * 3 + (needsCure ? 65 : 0) + (getAiPersonality(worm.id) === 'cautious' ? 15 : 0);
    }
    const score = value - dx * .35 - dy * .6;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

// React to repeated area attacks by breaking up a cluster, without changing accuracy.
export function spreadDirection(worm: WormEntity, worms: readonly WormEntity[], radius: number): Direction | 0 {
  if (radius < 40) return 0;
  let closest = radius * 2;
  let dir: Direction | 0 = 0;
  for (const other of worms) {
    if (other.teamId !== worm.teamId || other.id === worm.id || !other.alive || other.hp <= 0) continue;
    const distance = Math.hypot(worm.x - other.x, worm.y - other.y);
    if (distance < closest) {
      closest = distance;
      dir = other.x < worm.x ? 1 : -1;
    }
  }
  return dir;
}
