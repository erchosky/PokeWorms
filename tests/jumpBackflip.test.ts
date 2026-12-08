import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/engine/GameEngine';

function makeEngine(): GameEngine {
  const eng = new GameEngine({
    seed: 4242,
    biome: 'kanto_meadow',
    topography: 'islands',
    turnTime: 30,
    suddenDeathTurn: 12,
    crateFrequency: 0,
    scheme: 'classic',
    teams: [
      { id: 't1', name: 'R', color: '#EF4444', controller: 'human', members: [{ name: 'Pika', skinId: 'pikaworm' }] },
      { id: 't2', name: 'B', color: '#3B82F6', controller: 'human', members: [{ name: 'Snor', skinId: 'snorworm' }] },
    ],
  });
  eng.turnMachine.phase = 'PLAYER_CONTROL';
  // Let the worm settle on the ground
  for (let i = 0; i < 120; i++) eng.tick(1 / 60);
  eng.turnMachine.phase = 'PLAYER_CONTROL';
  return eng;
}

describe('Jump button: instant forward jump, double tap upgrades to back-flip', () => {
  it('takes off on the first tap and turns into the back-flip on a quick second tap', () => {
    const eng = makeEngine();
    const w = eng.getActiveWorm()!;
    expect(w.grounded).toBe(true);
    const facing = w.facing;

    eng.setInput({ jumpForward: true });
    eng.tick(1 / 60);
    expect(w.grounded).toBe(false);
    expect(Math.sign(w.vx)).toBe(facing);
    const staminaAfterJump = w.stamina;

    eng.tick(1 / 60);
    eng.setInput({ jumpBack: true });
    eng.tick(1 / 60);
    // Now heading backwards and higher, with no extra stamina spent
    expect(Math.sign(w.vx)).toBe(-facing);
    expect(w.vy).toBeLessThan(-300);
    expect(w.stamina).toBe(staminaAfterJump);
  });

  it('does not upgrade a jump once the window has passed', () => {
    const eng = makeEngine();
    const w = eng.getActiveWorm()!;
    const facing = w.facing;
    eng.setInput({ jumpForward: true });
    eng.tick(1 / 60);
    for (let i = 0; i < 24; i++) eng.tick(1 / 60); // ~0.4 s later, still airborne
    eng.setInput({ jumpBack: true });
    eng.tick(1 / 60);
    if (!w.grounded) expect(Math.sign(w.vx)).not.toBe(-facing);
  });
});
