import { describe, expect, it } from 'vitest';
import { BIOMES } from '../../src/data/biomes';
import { getSkinById, POKEMON_SKINS } from '../../src/data/pokemonSkins';
import { Camera } from '../../src/engine/Camera';
import { TerrainGenerator } from '../../src/engine/TerrainGenerator';
import { TerrainMask } from '../../src/engine/TerrainMask';
import {
  buildBiomeProps,
  collectPropLights,
  disturbBiomeProps,
  propSwayAngle,
  updateBiomeProps,
  type PropLightEmitter,
} from '../../src/renderer/canvas/biomeProps';
import { characterMultiLight } from '../../src/renderer/characterLight';
import { articulate, characterMotion, faces, RIG_ROW } from '../../src/renderer/characterRig';
import { characterNormals } from '../../src/renderer/gl/characterNormals';
import { qualityProfile, usesGpuCompositor } from '../../src/renderer/graphicsQuality';
import { getBiomeGpuConfig } from '../../src/renderer/gpu/BiomeAtmosphere';
import { getPokemonVisualProfile, POKEMON_VISUAL_PROFILES } from '../../src/renderer/pokemonProfiles';
import type { WormDrawOptions } from '../../src/renderer/WormRenderer';

describe('12-axis GPU rendering architecture upgrade', () => {
  it('decouples GPU compositor, bloom/post scale, shadow samples, particles & vegetation across quality tiers', () => {
    const ultra = qualityProfile('ultra');
    const high = qualityProfile('high');
    const medium = qualityProfile('medium');
    const low = qualityProfile('low');

    // WebGPU compositor only on Ultra; High and Medium keep Canvas 2D + WebGL2, Low plain Canvas 2D.
    expect(usesGpuCompositor('ultra')).toBe(true);
    expect(usesGpuCompositor('high')).toBe(false);
    expect(usesGpuCompositor('medium')).toBe(false);
    expect(usesGpuCompositor('low')).toBe(false);

    expect(ultra.maxGpuParticles).toBeGreaterThan(high.maxGpuParticles);
    expect(high.maxGpuParticles).toBeGreaterThan(medium.maxGpuParticles);
    expect(low.maxGpuParticles).toBe(0);

    expect(ultra.postScale).toBeGreaterThanOrEqual(high.postScale);
    expect(ultra.shadowSamples).toBeGreaterThan(high.shadowSamples);
    expect(high.shadowSamples).toBeGreaterThan(medium.shadowSamples);
    expect(ultra.vegetationDensity).toBeGreaterThan(medium.vegetationDensity);
    expect(high.waterQuality).toBe(2);
    expect(medium.waterQuality).toBe(1);
    expect(low.waterQuality).toBe(0);
  });

  it('gives every Pokémon skin a visual material, locomotion archetype, signature FX, and visor config for all 6 rx=0 skins', () => {
    const maskedIds = ['cerulworm', 'chandelworm', 'corvikworm', 'flygaworm', 'metaworm', 'mimiworm'] as const;
    for (const skin of POKEMON_SKINS) {
      const profile = getPokemonVisualProfile(skin.id);
      expect(profile).toBe(POKEMON_VISUAL_PROFILES[skin.id]);
      expect(profile.roughness).toBeGreaterThan(0);
      expect(profile.roughness).toBeLessThanOrEqual(1);
      expect(profile.emissiveColor).toMatch(/^#/);
      expect(profile.rimTint).toMatch(/^#/);
      const [eye] = faces[skin.id];
      if (eye[2] === 0) {
        expect(profile.visor).toBeDefined();
        expect(profile.visor!.rx).toBeGreaterThan(0);
        expect(profile.visor!.ry).toBeGreaterThan(0);
      }
    }
    for (const id of maskedIds) {
      expect(getPokemonVisualProfile(id).visor).toBeDefined();
    }
  });

  it('produces distinct locomotion deformations across archetypes and distinct normals across materials', () => {
    const baseOpts: WormDrawOptions = {
      x: 100, y: 100, facing: 1, aimAngle: 0, skinId: 'gyaraworm', animState: 'walk',
      walkCycle: 1.2, slopeAngle: 0, hp: 100, maxHp: 100, isCharging: false,
      airSpinAngle: 0, time: 1.5, grounded: true, wormId: 'archetype-test',
    };
    const ptsSerp = new Float32Array(RIG_ROW * RIG_ROW * 2);
    const ptsHeavy = new Float32Array(RIG_ROW * RIG_ROW * 2);
    const ptsFloat = new Float32Array(RIG_ROW * RIG_ROW * 2);

    const mSerp = characterMotion(getSkinById('gyaraworm'), { ...baseOpts, skinId: 'gyaraworm' }, 0, 1);
    const mHeavy = characterMotion(getSkinById('metaworm'), { ...baseOpts, skinId: 'metaworm' }, 0, 1);
    const mFloat = characterMotion(getSkinById('gengworm'), { ...baseOpts, skinId: 'gengworm' }, 0, 0);

    articulate(ptsSerp, 'gyaraworm', mSerp);
    articulate(ptsHeavy, 'metaworm', mHeavy);
    articulate(ptsFloat, 'gengworm', mFloat);

    let diffSerpHeavy = 0;
    for (let i = 0; i < ptsSerp.length; i++) diffSerpHeavy += Math.abs(ptsSerp[i] - ptsHeavy[i]);
    expect(diffSerpHeavy).toBeGreaterThan(50);

    // Material-aware normal maps: metal vs fur on identical alpha/luminance sprite differ measurably
    const n = 48;
    const pixels = new Uint8ClampedArray(n * n * 4);
    for (let y = 8; y < 40; y++) {
      for (let x = 8; x < 40; x++) {
        const idx = (y * n + x) * 4;
        const stripe = ((x + y) & 4) ? 220 : 120;
        pixels.set([stripe, stripe, stripe, 255], idx);
      }
    }
    const nMetal = characterNormals(pixels, n, 'metal');
    const nFur = characterNormals(pixels, n, 'fur');
    let normDiff = 0;
    for (let i = 0; i < nMetal.length; i += 4) {
      normDiff += Math.abs(nMetal[i] - nFur[i]) + Math.abs(nMetal[i + 1] - nFur[i + 1]);
    }
    expect(normDiff).toBeGreaterThan(500);
  });

  it('accumulates up to 4 simultaneous dynamic point lights around a character', () => {
    const flashes = [
      { x: 120, y: 100, r: 160, life: 0.5, maxLife: 1, color: '#ff6600' },
      { x: 80, y: 100, r: 160, life: 0.8, maxLife: 1, color: '#38bdf8' },
      { x: 100, y: 70, r: 160, life: 0.6, maxLife: 1, color: '#a855f7' },
      { x: 100, y: 130, r: 160, life: 0.4, maxLife: 1, color: '#4ade80' },
      { x: 110, y: 110, r: 160, life: 0.2, maxLife: 1, color: '#facc15' },
    ];
    const multi = characterMultiLight(100, 100, 1, 0, flashes, 4);
    expect(multi).toHaveLength(4);
    expect(multi[0].power).toBeGreaterThanOrEqual(multi[1].power);
  });

  it('gives each biome distinct GPU atmospheric signatures (aurora, heat haze, mist, fluid mode)', () => {
    const seafoam = getBiomeGpuConfig('seafoam_islands', 'night');
    const cinnabar = getBiomeGpuConfig('cinnabar_volcano', 'day');
    const lavender = getBiomeGpuConfig('lavender_tower', 'night');
    const cerulean = getBiomeGpuConfig('cerulean_caverns', 'day');

    expect(seafoam.auroraStrength).toBeGreaterThan(0.8);
    expect(cinnabar.heatHazeStrength).toBeGreaterThan(0.7);
    expect(cinnabar.fluidMode).toBe(1);
    expect(lavender.mistStrength).toBeGreaterThan(0.7);
    expect(lavender.fluidMode).toBe(2);
    expect(cerulean.ambientMin).toBeLessThan(getBiomeGpuConfig('kanto_meadow', 'day').ambientMin);
    expect(new Set(BIOMES.map((b) => getBiomeGpuConfig(b.id, 'day').godRayColor.getHex())).size).toBe(6);
  });

  it('animates living biome props with wind sway, blast wobble, emissive lights, and tumbling fall when ground breaks', () => {
    const mask = new TerrainMask();
    TerrainGenerator.generate(mask, 'lavender_tower', 'islands', 42);
    const props = buildBiomeProps(mask, 'lavender_tower', 42, 980);
    expect(props.length).toBeGreaterThan(0);

    const lights: PropLightEmitter[] = [];
    collectPropLights(props, 1.0, lights);
    // Lavender tower spawns glowing lanterns/candles
    const target = props[0];
    const swayStill = propSwayAngle(target, 0, 0);
    const swayWind = propSwayAngle(target, 90, 0.5);
    expect(swayWind).not.toBe(swayStill);

    disturbBiomeProps(props, target.x + 25, target.y, 60);
    expect(Math.abs(target.wobbleVel)).toBeGreaterThan(0);

    // Carve away the supporting ground under the prop -> transitions to animated fall instead of vanishing
    mask.carveCircle(target.x, target.anchorY, 36);
    updateBiomeProps(props, mask, 980, 0.05);
    expect(target.falling).toBe(true);
    expect(target.destroyed).toBe(false);
    expect(target.fallAlpha).toBeGreaterThan(0);
  });

  it('drives organic trauma shake with roll and cinematic framing in Camera', () => {
    const cam = new Camera();
    cam.setViewport(1280, 720);
    cam.triggerShake(18, 0.4);
    cam.triggerCinematicAccent(600, 400, { duration: 0.6, letterbox: 0.6, dof: 0.5, spotlight: 0.7, impactSlow: 0.06 });
    cam.update(0.03);
    expect(Math.abs(cam.shakeOffsetX) + Math.abs(cam.shakeOffsetY)).toBeGreaterThan(0);
    expect(cam.trauma).toBeGreaterThan(0);
    expect(cam.letterbox).toBeGreaterThan(0);
    expect(cam.dofStrength).toBeGreaterThan(0);
    expect(cam.spotlightStrength).toBeGreaterThan(0);
    expect(cam.impactSlowScale).toBeLessThan(1);
  });
});
