import { describe, expect, it } from 'vitest';
import { Packr } from 'msgpackr';
import { GameEngine } from '../../src/engine/GameEngine';
import { FIXED_DT, type MatchConfig } from '../../src/engine/types';

// Same encoder as Colyseus broadcasts (useRecords: false).
const packr = new Packr({ useRecords: false });

function cpuMatch(seed: number): MatchConfig {
  return {
    teams: [0, 1, 2, 3].map((t) => ({
      id: `team_${t + 1}`,
      name: `CPU ${t + 1}`,
      color: '#EF4444',
      controller: 'ai_lv3' as const,
      members: (['charizorm', 'pikaworm', 'blastworm', 'venuworm'] as const).map((skinId, i) => ({ name: `w${t}${i}`, skinId })),
    })),
    biome: 'kanto_meadow',
    topography: 'islands',
    seed,
    turnTime: 20,
    suddenDeathTurn: 8,
    crateFrequency: 2,
  };
}

describe('compact state deltas', () => {
  it('keep the client mirror faithful while sending bubbles and launch data once', () => {
    const eng = new GameEngine(cpuMatch(4242));
    const mirror = new GameEngine(cpuMatch(4242));
    mirror.setRemoteControlled(true, null);
    mirror.applyNetworkSnapshot(JSON.parse(JSON.stringify(eng.getNetworkSnapshot(1))));
    eng.getNetworkDeltaSnapshot(2);

    let tick = 3;
    let bubbleFrames = 0;
    let bubbleChecks = 0;
    let projectileChecks = 0;
    let sbBytes = 0;
    let frames = 0;
    for (let step = 0; step < 60 * 90; step++) {
      eng.fixedStep(FIXED_DT, true);
      if (step % 3 !== 0) continue;
      const delta = eng.getNetworkDeltaSnapshot(tick, tick % 60 === 0);
      tick++;
      mirror.tick(FIXED_DT * 3);
      if (!delta) continue;
      frames++;
      const wire = packr.unpack(packr.pack(delta));
      if (delta.sb) {
        bubbleFrames++;
        sbBytes += packr.pack(delta.sb).length;
      }
      mirror.applyNetworkDelta(wire);
      mirror.tick(0); // the client's next frame places bubbles on their (updated) worms

      // Every projectile is drawable with the server's launch data and position.
      expect(mirror.projectiles.map((p) => p.id)).toEqual(eng.projectiles.map((p) => p.id));
      for (const p of eng.projectiles) {
        const m = mirror.projectiles.find((x) => x.id === p.id)!;
        expect([m.weaponId, m.kind, m.ownerWormId, m.ownerTeamId, m.type]).toEqual([p.weaponId, p.kind, p.ownerWormId, p.ownerTeamId, p.type]);
        expect(Math.abs(m.x - p.x)).toBeLessThan(0.06);
        projectileChecks++;
      }
      // Bubbles: same set and text; life and position tracked locally between packets.
      const live = eng.speechBubbles.filter((b) => b.life > 0.15);
      for (const b of live) {
        const m = mirror.speechBubbles.find((x) => x.id === b.id);
        expect(m, `bubble ${b.id}`).toBeDefined();
        expect(m!.text).toBe(b.text);
        expect(Math.abs(m!.life - b.life)).toBeLessThan(0.15);
        const host = mirror.wormById.get(b.wormId);
        if (host?.alive) expect(m!.x).toBe(host.x);
        bubbleChecks++;
      }
    }
    expect(projectileChecks).toBeGreaterThan(20);
    expect(bubbleChecks).toBeGreaterThan(20);
    // Bubbles go out when one appears or ends, not in every frame they are on screen.
    expect(bubbleFrames).toBeLessThan(frames * 0.15);
    expect(sbBytes / frames).toBeLessThan(60);
  });
});
