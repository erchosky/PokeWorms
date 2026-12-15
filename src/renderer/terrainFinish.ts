import type { BiomeId } from '../data/biomes';
import type { TimeOfDay } from '../engine/types';
import type { TerrainRelief } from './gl/terrainRelief';
import type { TerrainDetailSource } from './gl/terrainDetail';

// Keep the WebGL passes out of Low and the menu, and the relief's full-map backing store out of
// Medium: Medium only uses the character pass.
export class TerrainFinish {
  onReady?: () => void;
  private context?: WebGL2RenderingContext;
  private pass?: TerrainRelief;
  private pending = false;
  private failed = false;
  private generation = 0;

  source(raw: HTMLCanvasElement, enabled: boolean, light: TimeOfDay, biome: BiomeId, ultra = false,
    characters = enabled, detail: TerrainDetailSource | null = null): HTMLCanvasElement {
    if (!enabled) {
      if (characters) {
        this.prepare(raw);
        this.pass?.dropRelief();
      } else {
        this.release();
      }
      return raw;
    }
    if (!this.pass || this.pending) {
      this.prepare(raw);
      return raw;
    }
    try {
      this.pass.setDetail(detail);
      const baked = this.pass.bake(light, biome, ultra);
      if (this.pass.baking) this.onReady?.();
      return baked ?? raw;
    } catch {
      this.disable();
      return raw;
    }
  }

  clearCharacterMaps(only?: Iterable<HTMLCanvasElement>) { this.pass?.clearCharacterMaps(only); }

  deleteCharacterMap(sprite: HTMLCanvasElement) { this.pass?.deleteCharacterMap(sprite); }

  characterPass() {
    if (this.pending || this.failed) return;
    return this.pass?.characterPass();
  }

  prepare(raw: HTMLCanvasElement) {
    if (this.pass || this.failed || this.pending || typeof WebGL2RenderingContext === 'undefined') return;
    // Some browsers expose the constructor even when WebGL is disabled.
    // Probe with the context the passes will use, before downloading their module.
    try {
      this.context = document.createElement('canvas').getContext('webgl2', {
        depth: false, stencil: false, alpha: true, premultipliedAlpha: false,
        antialias: false, failIfMajorPerformanceCaveat: true,
      }) ?? undefined;
    } catch {
      this.disable();
      return;
    }
    const context = this.context;
    if (!context) {
      this.disable();
      return;
    }
    const token = this.generation;
    this.pending = true;
    void import('./gl/terrainRelief').then(async ({ TerrainRelief }) => {
      if (token !== this.generation) return;
      this.pass = new TerrainRelief(raw, context);
      await this.pass.prepare();
      if (token === this.generation) {
        this.pending = false;
        this.onReady?.();
      }
    }).catch(() => {
      if (token === this.generation) this.disable();
    });
  }

  invalidate(x = 0, y = 0, width?: number, height?: number) {
    this.pass?.invalidate(x, y, width, height);
  }

  private disable() {
    this.failed = true;
    this.release();
  }

  release() {
    if (!this.context && !this.pending) return;
    this.generation++;
    this.pending = false;
    this.pass?.dispose();
    this.pass = undefined;
    if (this.context && !this.context.isContextLost()) {
      this.context.getExtension('WEBGL_lose_context')?.loseContext();
    }
    const glCanvas = this.context?.canvas;
    if (glCanvas && 'width' in glCanvas) {
      glCanvas.width = 0;
      glCanvas.height = 0;
    }
    this.context = undefined;
  }
}
