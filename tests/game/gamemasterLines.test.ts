import { describe, expect, it } from 'vitest';
import { GAMEMASTER_LINES, sharedLineRng } from '../../src/data/gamemasterLines';
import { pickBlunderLine } from '../../src/data/gloomwormBlunders';

describe('Gloomworm lines shared by every player of a match', () => {
  it('the same match, turn and cue give the same random sequence', () => {
    const a = sharedLineRng('1234:7:miss', 1);
    const b = sharedLineRng('1234:7:miss', 1);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    for (const v of [a(), b()]) expect(v).toBeGreaterThanOrEqual(0);
  });

  it('still varies across turns', () => {
    const pool = GAMEMASTER_LINES.miss.es;
    const picks = new Set<string>();
    for (let turn = 1; turn <= 40; turn++) {
      const r = sharedLineRng(`99:${turn}:miss`, 1);
      picks.add(pool[Math.floor(r() * pool.length)]);
    }
    expect(picks.size).toBe(pool.length);
  });

  it('blunder comments match across clients', () => {
    const line = (seed: number) => pickBlunderLine('self_ko', 'Pikaworm', sharedLineRng(seed, 12, 'self_ko', 'Pikaworm'));
    expect(line(555)).toBe(line(555));
  });
});
