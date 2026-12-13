import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';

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

function onPlatform(edge = false) {
  const eng = makeEngine();
  const w = eng.getActiveWorm()!;
  // Flat floor with an optional drop just beyond the leftmost support pixel.
  for (let y = 60; y <= 320; y++) {
    for (let x = 700; x <= 1300; x++) {
      eng.terrain.set(x, y, y >= 300 && (!edge || x <= 994) ? 1 : 0);
    }
  }
  Object.assign(w, { x: 1000, y: 284, vx: 0, vy: 0, grounded: true, facing: 1, stamina: 90 });
  function advance(frames = 1) {
    for (let i = 0; i < frames; i++) eng.tick(1 / 60);
  }
  return { eng, w, advance };
}

describe('Human jump timing', () => {
  it.each([2, 9])('allows only a short grace period after walking off a ledge (%i frames)', (frames) => {
    const { eng, w, advance } = onPlatform(true);
    eng.setInput({ right: true });
    advance(frames);
    expect(w.grounded).toBe(false);
    eng.setInput({ right: false, jumpForward: true });
    advance();
    expect(w.vy < 0).toBe(frames === 2);
    const stamina = w.stamina;
    eng.setInput({ jumpForward: true });
    advance();
    expect(w.stamina).toBe(stamina);
  });

  it('chains a backflip on landing and spends stamina only at takeoff', () => {
    const { eng, w, advance } = onPlatform();
    eng.setInput({ jumpForward: true });
    advance();
    for (let i = 0; i < 90 && (w.vy < 0 || w.y < 265); i++) advance();
    expect(w.grounded).toBe(false);
    expect(w.vy).toBeGreaterThan(0);
    const stamina = w.stamina;
    eng.setInput({ jumpBack: true });
    advance();
    expect(w.stamina).toBe(stamina);
    advance(7);
    expect(w.vx).toBeLessThan(0);
    expect(w.vy).toBeLessThan(0);
    expect(w.stamina).toBeCloseTo(stamina - 16);
  });

  it.each(['expired', 'reset', 'hit', 'exhausted'])('drops a queued jump when %s', (reason) => {
    const { eng, w, advance } = onPlatform();
    Object.assign(w, { grounded: false, y: reason === 'expired' ? 225 : 278, vy: 80 });
    eng.setInput({ jumpForward: true });
    advance();
    if (reason === 'reset') eng.resetInputs();
    if (reason === 'hit') w.tumbling = true;
    if (reason === 'exhausted') w.stamina = 0;
    advance(26);
    expect(w.grounded).toBe(true);
    expect(w.vx).toBe(0);
  });
});
