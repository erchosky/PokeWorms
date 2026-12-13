import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TerrainFinish } from '../../src/renderer/terrainFinish';

const gpu = vi.hoisted(() => ({
  create: vi.fn(), prepare: vi.fn(), bake: vi.fn(), invalidate: vi.fn(), dispose: vi.fn(),
  dropRelief: vi.fn(), characterPass: vi.fn(),
}));

vi.mock('../../src/renderer/gl/terrainRelief', () => ({
  TerrainRelief: class {
    constructor() { gpu.create(); }
    prepare = gpu.prepare;
    bake = gpu.bake;
    dispose = gpu.dispose;
    invalidate = gpu.invalidate;
    dropRelief = gpu.dropRelief;
    characterPass = gpu.characterPass;
  },
}));

describe('optional terrain lighting', () => {
  const raw = {} as HTMLCanvasElement;
  const lit = {} as HTMLCanvasElement;
  let finish: TerrainFinish;
  const loseContext = vi.fn();
  const getContext = vi.fn();
  const render = (enabled = true) => finish.source(raw, enabled, 'day', 'kanto_meadow');

  beforeEach(() => {
    finish = new TerrainFinish();
    vi.stubGlobal('WebGL2RenderingContext', class {});
    getContext.mockReturnValue({ isContextLost: () => false, getExtension: () => ({ loseContext }) });
    vi.stubGlobal('document', { createElement: () => ({ getContext }) });
    gpu.bake.mockReturnValue(lit);
  });
  afterEach(() => {
    finish.release();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('skips allocation on lower presets and unsupported browsers', async () => {
    expect(render(false)).toBe(raw);
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    expect(render()).toBe(raw);
    await vi.dynamicImportSettled();
    expect(gpu.create).not.toHaveBeenCalled();
  });

  it('probes blocked contexts once before importing Three', async () => {
    getContext.mockReturnValue(null);
    expect(render()).toBe(raw);
    expect(render()).toBe(raw);
    await vi.dynamicImportSettled();
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(gpu.create).not.toHaveBeenCalled();
  });

  it('cancels a late import when the match ends', async () => {
    expect(render()).toBe(raw);
    finish.release();
    expect(loseContext).toHaveBeenCalledTimes(1);
    await vi.dynamicImportSettled();
    expect(gpu.create).not.toHaveBeenCalled();
  });

  it('keeps painting during compilation and releases only once on downgrade', async () => {
    let ready!: () => void;
    gpu.prepare.mockReturnValue(new Promise<void>(resolve => { ready = resolve; }));
    expect(render()).toBe(raw);
    await vi.dynamicImportSettled();
    expect(render()).toBe(raw);
    ready();
    await Promise.resolve();
    expect(render()).toBe(lit);
    finish.invalidate(22, 39, 51, 74);
    expect(gpu.invalidate).toHaveBeenCalledWith(22, 39, 51, 74);
    expect(render(false)).toBe(raw);
    finish.release();
    expect(gpu.dispose).toHaveBeenCalledTimes(1);
  });

  it('keeps only the character pass on Medium and frees the relief canvas', async () => {
    const pass = {};
    gpu.characterPass.mockReturnValue(pass);
    const medium = () => finish.source(raw, false, 'day', 'kanto_meadow', false, true);
    expect(render()).toBe(raw);
    await vi.dynamicImportSettled();
    expect(render()).toBe(lit);
    expect(medium()).toBe(raw);
    expect(gpu.dropRelief).toHaveBeenCalledTimes(1);
    expect(gpu.dispose).not.toHaveBeenCalled();
    expect(finish.characterPass()).toBe(pass);
    // Low releases the context as before
    expect(render(false)).toBe(raw);
    expect(gpu.dispose).toHaveBeenCalledTimes(1);
    expect(finish.characterPass()).toBeUndefined();
  });

  it('prepares the character pass on Medium without the relief', async () => {
    expect(finish.source(raw, false, 'day', 'kanto_meadow', false, true)).toBe(raw);
    await vi.dynamicImportSettled();
    expect(gpu.create).toHaveBeenCalledTimes(1);
    expect(gpu.bake).not.toHaveBeenCalled();
  });

  it('falls back immediately after context loss without attempting a new context every frame', async () => {
    render();
    await vi.dynamicImportSettled();
    expect(render()).toBe(lit);
    gpu.bake.mockImplementationOnce(() => { throw new Error('lost context'); });
    expect(render()).toBe(raw);
    expect(render()).toBe(raw);
    await vi.dynamicImportSettled();
    expect(gpu.dispose).toHaveBeenCalledTimes(1);
    expect(gpu.create).toHaveBeenCalledTimes(1);
  });
});
