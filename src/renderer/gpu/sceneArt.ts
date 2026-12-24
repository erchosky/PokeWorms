import { DataTexture, LinearFilter, type Node, RGBAFormat, UnsignedByteType, Vector3 } from 'three/webgpu';
import { max, pow, uniform, vec3 } from 'three/tsl';
import type { BiomeId } from '../../data/biomes';
import type { TimeOfDay } from '../../engine/types';
import { getAmbientDarkness } from '../canvas/lighting';

/** The pictures Ultra shares with the Canvas 2D path, painted by CanvasRenderer. */
export interface SceneArt {
  /** Relief-lit ground, two pixels per world pixel once baked. */
  terrain: HTMLCanvasElement;
  terrainVersion: number;
  sky: HTMLCanvasElement | null;
  /** Bumped every time the sky canvas is repainted in place. */
  skyVersion: number;
  hills: HTMLCanvasElement | null;
  /** Size of the hill strip in CSS pixels. */
  hillWidth: number;
  hillHeight: number;
}

export function blankTexture(): DataTexture {
  const tex = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The ambient darkness of gloomy maps and the dawn tint. Canvas 2D lays them over the sky and the
 * ground as translucent fills in display space; this is the same operation on linear colours.
 */
export class SceneGrade {
  private readonly uScale = uniform(1.0);
  private readonly uAdd = uniform(new Vector3(0, 0, 0));

  update(biome: BiomeId, time: TimeOfDay, topography: string): void {
    const dark = getAmbientDarkness(biome, time, topography);
    const dawn = time === 'dawn' ? 0.08 : 0;
    this.uScale.value = (1 - dark) * (1 - dawn);
    const mixed = (shade: number, warm: number) => ((shade * dark * (1 - dawn)) + warm * dawn) / 255;
    this.uAdd.value.set(mixed(8, 251), mixed(10, 146), mixed(32, 60));
  }

  apply(linear: Node<'vec3'>): Node<'vec3'> {
    const display = pow(max(linear, vec3(0.0)), vec3(1 / 2.2));
    return pow(display.mul(this.uScale).add(this.uAdd), vec3(2.2)) as Node<'vec3'>;
  }
}
