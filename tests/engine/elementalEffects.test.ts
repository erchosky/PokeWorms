import { describe, expect, it, vi } from 'vitest';
import type { CanvasRenderer } from '../../src/renderer/CanvasRenderer';
import { handleEngineEvent } from '../../src/renderer/canvas/rendererEvents';
import { TYPE_META } from '../../src/data/typeChart';

describe('Elemental impact art', () => {
  it('distinguishes sludge from seeds even though both deal grass damage', () => {
    const spawnExplosion = vi.fn();
    const scene = { particles: { spawnExplosion }, lightFlashes: [] } as unknown as CanvasRenderer;
    for (const weaponId of ['sludge_bomb', 'seed_bomb'] as const) {
      handleEngineEvent(scene, { type: 'explosion', weaponId, attackType: 'grass', x: 0, y: 0 });
    }
    const [sludge, seed] = spawnExplosion.mock.calls;
    expect(sludge[5]).toBe('poison');
    expect(sludge[3]).not.toBe(TYPE_META.grass.color);
    expect(seed[5]).toBe('grass');
    expect(seed[3]).toBe(TYPE_META.grass.color);
    expect(scene.lightFlashes.map(light => light.color)).toEqual([sludge[3], seed[3]]);
  });
});
