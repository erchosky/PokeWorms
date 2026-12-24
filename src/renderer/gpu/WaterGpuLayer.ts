import {
  Color,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PlaneGeometry,
  type TextureNode,
  Vector4,
} from 'three/webgpu';
import {
  abs,
  clamp,
  cos,
  float,
  Fn,
  max,
  mix,
  pow,
  sin,
  smoothstep,
  uniform,
  uniformArray,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import type { BiomeGpuConfig } from './BiomeAtmosphere';

const MAX_SPLASHES = 4;

interface SplashWave {
  x: number;
  time: number;
  intensity: number;
}

/**
 * Single-pass GPU Refractive Water / Lava / Spectral Mist / Acid Swamp Layer (Z = +24).
 * Replaces 70+ Canvas 2D reflection drawImage slices per frame with ONE TSL draw call:
 * - Undulating wave surface + interactive splash fronts
 * - Mirrored picture of the painted ground + sky Fresnel reflection
 * - Underwater refraction distortion & animated projected caustics
 * - Reactive shoreline foam where terrain mask meets waterline
 * - HDR glowing lava fissures & thermal shimmer for Cinnabar Volcano
 */
export class WaterGpuLayer {
  readonly mesh: Mesh;

  private readonly uShallow = uniform(new Color(0x38bdf8));
  private readonly uDeep = uniform(new Color(0x0369a1));
  private readonly uFoam = uniform(new Color(0xf0f9ff));
  private readonly uSkyReflect = uniform(new Color(0xbae6fd));
  private readonly uSunColor = uniform(new Color(0xfff1c9));
  private readonly uWaterLevel = uniform(980.0);
  private readonly uTime = uniform(0.0);
  private readonly uFluidMode = uniform(0.0); // 0=water, 1=lava, 2=mist, 3=acid, 4=ice_water
  private readonly uQuality = uniform(2.0);
  private readonly splashData: Vector4[] = Array.from({ length: MAX_SPLASHES }, () => new Vector4(0, 0, 0, 0));
  private readonly uSplashes = uniformArray(this.splashData, 'vec4');

  private readonly splashes: SplashWave[] = [];
  private readonly bandHeight = 320;

  /** @param paint the painted ground: its colours for the reflection, its alpha for the shoreline. */
  constructor(paint: TextureNode) {
    const solidAt = (p: Node<'vec2'>) => vec4(paint.sample(clamp(p, vec2(0.0), vec2(1.0)))).a;

    const waterFrag = Fn(() => {
      const fUv = uv(); // x: 0..1 across WORLD_WIDTH, y: 1=top of band (waterLevel-28), 0=bottom
      const wx = fUv.x.mul(WORLD_WIDTH);
      const topY = this.uWaterLevel.sub(28.0);
      const wy = topY.add(float(1.0).sub(fUv.y).mul(this.bandHeight));

      // Combine ambient ocean waves + interactive splash fronts
      const waveBase = sin(wx.mul(0.026).add(this.uTime.mul(2.5))).mul(3.4)
        .add(cos(wx.mul(0.062).sub(this.uTime.mul(3.4))).mul(1.7))
        .add(sin(wx.mul(0.11).add(this.uTime.mul(4.8))).mul(0.75));

      const s0 = this.uSplashes.element(0) as unknown as Node<'vec4'>;
      const s1 = this.uSplashes.element(1) as unknown as Node<'vec4'>;
      const splashWave = (sp: Node<'vec4'>) => {
        const dist = abs(wx.sub(sp.x));
        const front = sp.y.mul(165.0);
        const env = smoothstep(75.0, 0.0, abs(dist.sub(front))).mul(sp.z);
        return sin(dist.mul(0.14).sub(sp.y.mul(14.0))).mul(env).mul(9.5);
      };
      const surfY = this.uWaterLevel.add(waveBase).add(splashWave(s0)).add(splashWave(s1));
      const depthPx = wy.sub(surfY);
      const underMask = smoothstep(-1.5, 2.0, depthPx);
      const depthNorm = clamp(depthPx.div(220.0), float(0.0), float(1.0));

      // Planar reflected terrain silhouette sampled from R8 terrain mask above waterline
      const rippleX = sin(depthPx.mul(0.18).add(this.uTime.mul(3.2))).mul(float(3.0).add(depthPx.mul(0.14)));
      const reflWorldX = clamp(wx.add(rippleX), float(0.0), float(WORLD_WIDTH - 1.0));
      const reflWorldY = clamp(surfY.sub(depthPx.mul(1.15)), float(0.0), float(WORLD_HEIGHT - 1.0));
      const mirrored = vec4(paint.sample(vec2(reflWorldX.div(WORLD_WIDTH), reflWorldY.div(WORLD_HEIGHT))));

      // Reactive shoreline contact foam ONLY at true terrain-air shoreline edges (not solid seabed!)
      const localUv = clamp(vec2(wx.div(WORLD_WIDTH), wy.div(WORLD_HEIGHT)), vec2(0.0), vec2(1.0));
      const aboveWaterUv = clamp(vec2(wx.div(WORLD_WIDTH), this.uWaterLevel.sub(6.0).div(WORLD_HEIGHT)), vec2(0.0), vec2(1.0));
      const atSurfUv = clamp(vec2(wx.div(WORLD_WIDTH), this.uWaterLevel.add(2.0).div(WORLD_HEIGHT)), vec2(0.0), vec2(1.0));
      const solidAbove = solidAt(aboveWaterUv);
      const solidLeft = solidAt(atSurfUv.add(vec2(-8.0 / WORLD_WIDTH, 0.0)));
      const solidRight = solidAt(atSurfUv.add(vec2(8.0 / WORLD_WIDTH, 0.0)));
      const shoreEdge = abs(solidLeft.sub(solidRight)).add(abs(solidAbove.sub(solidAt(localUv))).mul(0.5));
      const shoreFoam = clamp(shoreEdge, float(0.0), float(1.0))
        .mul(smoothstep(10.0, 0.0, abs(depthPx)))
        .mul(float(0.65).add(sin(wx.mul(0.22).add(this.uTime.mul(5.2))).mul(0.35)));

      // Crisp thin surface crest foam band
      const crestLine = smoothstep(4.2, 0.0, abs(depthPx));
      const foamTotal = clamp(crestLine.mul(0.75).add(shoreFoam.mul(0.85)), float(0.0), float(1.0));

      // Animated underwater caustics
      const caustA = sin(wx.mul(0.052).add(this.uTime.mul(2.4)).add(sin(wy.mul(0.045).sub(this.uTime.mul(1.6))).mul(2.2)));
      const caustB = cos(wx.mul(0.036).sub(this.uTime.mul(1.8)).add(wy.mul(0.05)));
      const caustics = pow(max(float(0.0001), caustA.mul(caustB).mul(0.5).add(0.5)), float(4.5)).mul(float(1.0).sub(depthNorm));

      // Deep rich sapphire water body (well below bloom threshold 1.15 so water stays rich blue, never whiteout!)
      const bodyCol = mix(this.uShallow.mul(0.5), this.uDeep.mul(0.4), smoothstep(0.0, 0.5, depthNorm));
      const fresnel = pow(max(float(0.0001), float(1.0).sub(depthNorm)), float(2.8));
      const skyRefl = mix(this.uSkyReflect.mul(0.45), mirrored.rgb.mul(vec3(0.62, 0.74, 0.86)), mirrored.a.mul(0.9));
      let waterCol: Node<'vec3'> = mix(bodyCol, skyRefl, fresnel.mul(0.4));
      waterCol = waterCol.add(this.uFoam.mul(caustics.mul(0.09).mul(smoothstep(0.5, 1.5, this.uQuality))));
      // Sun glints: short horizontal dashes riding the ripples. A single sine of x and depth drew
      // wide diagonal bars across the whole sea.
      const glintX = pow(max(float(0.0001), sin(wx.mul(0.047).add(sin(depthPx.mul(0.21)).mul(2.6)).add(this.uTime.mul(0.9))).mul(0.5).add(0.5)), float(9.0));
      const glintY = pow(max(float(0.0001), sin(depthPx.mul(0.42).sub(this.uTime.mul(1.3)).add(sin(wx.mul(0.013)).mul(3.0))).mul(0.5).add(0.5)), float(7.0));
      const shimmer = glintX.mul(glintY);
      waterCol = waterCol.add(this.uSunColor.mul(shimmer.mul(fresnel).mul(0.55)));
      waterCol = mix(waterCol, this.uFoam.mul(0.88), foamTotal);

      // Mode 1: HDR Incandescent Lava (Cinnabar Volcano)
      const isLava = smoothstep(0.5, 0.6, this.uFluidMode).mul(float(1.0).sub(smoothstep(1.5, 1.6, this.uFluidMode)));
      const magmaNoise = sin(wx.mul(0.032).add(this.uTime.mul(0.85)).add(cos(wy.mul(0.05).sub(this.uTime.mul(0.6))).mul(1.8)))
        .mul(cos(wx.mul(0.021).sub(wy.mul(0.038)).add(this.uTime.mul(0.55))));
      // Thin glowing veins in a dark crust; the heat sits in the top ~40 px, like the 2D lava of High.
      const crustMask = smoothstep(-0.45, 0.1, magmaNoise);
      const hotVeins = pow(max(float(0.0001), float(1.0).sub(crustMask)), float(2.2));
      const surfaceHeat = smoothstep(42.0, 0.0, depthPx);
      // AgX desaturates bright orange toward tan: at 1.95 the magma read as sand. The body stays in
      // the sky's range (~0.7) and only the crest reaches the bloom threshold.
      // AgX lifts dark reds toward grey-brown, so the cooled crust starts almost black.
      const lavaCol = mix(vec3(0.022, 0.003, 0.002), vec3(0.72, 0.15, 0.012),
        clamp(surfaceHeat.mul(0.85).add(hotVeins.mul(float(0.07).add(surfaceHeat.mul(0.55)))), float(0.0), float(1.0)))
        .add(vec3(1.25, 0.5, 0.05).mul(crestLine.mul(0.85).add(shoreFoam.mul(0.65))));

      // Mode 2: Spectral Swirling Mist (Lavender Tower)
      const isMist = smoothstep(1.5, 1.6, this.uFluidMode).mul(float(1.0).sub(smoothstep(2.5, 2.6, this.uFluidMode)));
      const wisp = sin(wx.mul(0.022).add(this.uTime.mul(1.1))).mul(cos(wy.mul(0.04).sub(this.uTime.mul(0.7)))).mul(0.5).add(0.5);
      const mistCol = mix(this.uDeep, this.uShallow.mul(1.35), wisp.mul(0.75).add(crestLine.mul(0.35)));

      // Mode 3: Acid Swamp bubbles (Viridian Ruins)
      const isAcid = smoothstep(2.5, 2.6, this.uFluidMode).mul(float(1.0).sub(smoothstep(3.5, 3.6, this.uFluidMode)));
      const acidBoost = vec3(0.25, 1.25, 0.35).mul(caustics.mul(0.65).add(crestLine.mul(0.5)));

      let finalCol: Node<'vec3'> = mix(waterCol, lavaCol, isLava);
      finalCol = mix(finalCol, mistCol, isMist);
      finalCol = finalCol.add(acidBoost.mul(isAcid));

      const baseAlpha = mix(float(0.88), float(0.98), max(isLava, smoothstep(0.0, 0.4, depthNorm)));
      const mistAlpha = mix(baseAlpha, float(0.54).add(wisp.mul(0.28)), isMist);
      const finalAlpha = underMask.mul(clamp(mistAlpha.add(foamTotal.mul(0.32)), float(0.0), float(0.98)));

      return vec4(finalCol, finalAlpha);
    });

    const waterOut = waterFrag().toVar();
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    mat.colorNode = waterOut.rgb;
    mat.opacityNode = waterOut.a;
    this.mesh = new Mesh(new PlaneGeometry(WORLD_WIDTH, this.bandHeight), mat);
    this.mesh.position.set(WORLD_WIDTH * 0.5, -(980 - 28 + this.bandHeight * 0.5), 24);
    this.mesh.renderOrder = 25;
    this.mesh.frustumCulled = false;
  }

  addSplash(x: number, intensity = 1): void {
    this.splashes.push({ x, time: 0, intensity: Math.min(2.2, intensity) });
    if (this.splashes.length > MAX_SPLASHES) this.splashes.shift();
  }

  clearSplashes(): void {
    this.splashes.length = 0;
  }

  update(config: BiomeGpuConfig, waterLevel: number, time: number, dt: number, quality: 0 | 1 | 2): void {
    this.uShallow.value.copy(config.waterShallow);
    this.uDeep.value.copy(config.waterDeep);
    this.uFoam.value.copy(config.waterFoam);
    this.uSkyReflect.value.copy(config.skyHorizon);
    this.uSunColor.value.copy(config.sunColor);
    this.uWaterLevel.value = waterLevel;
    this.uTime.value = time;
    this.uFluidMode.value = config.fluidMode;
    this.uQuality.value = quality;

    this.mesh.position.y = -(waterLevel - 28 + this.bandHeight * 0.5);

    for (let i = this.splashes.length - 1; i >= 0; i--) {
      this.splashes[i].time += dt;
      this.splashes[i].intensity = Math.max(0, this.splashes[i].intensity - dt * 0.85);
      if (this.splashes[i].intensity <= 0.02 || this.splashes[i].time > 2.2) {
        this.splashes.splice(i, 1);
      }
    }
    for (let i = 0; i < MAX_SPLASHES; i++) {
      const s = this.splashes[i];
      if (s) {
        this.splashData[i].set(s.x, s.time, s.intensity, 1);
      } else {
        this.splashData[i].set(0, 0, 0, 0);
      }
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }
}
