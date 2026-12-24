import {
  NeutralToneMapping,
  Color,
  OrthographicCamera,
  RenderPipeline,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGPURenderer,
} from 'three/webgpu';
import {
  abs,
  clamp,
  dot,
  float,
  Fn,
  If,
  Loop,
  max,
  min,
  mix,
  pass,
  pow,
  screenUV,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { CosmeticPreferences } from '../../data/progression';
import type { GameEngine } from '../../engine/GameEngine';
import type { DirtyRect, TerrainMask } from '../../engine/TerrainMask';
import { WORLD_HEIGHT, WORLD_WIDTH, type EngineEvent } from '../../engine/types';
import type { CharacterFlash } from '../characterLight';
import type { PlacedBiomeProp } from '../canvas/biomeProps';
import type { PhotoFilterId } from '../canvas/rendererShared';
import { browserHasWebGpu, qualityProfile, type GraphicsQuality } from '../graphicsQuality';
import { ActorGpuLayer } from './ActorGpuLayer';
import { BackgroundGpuLayer } from './BackgroundGpuLayer';
import { getBiomeGpuConfig, getSunDirection3D } from './BiomeAtmosphere';
import { GpuVfxSystem } from './GpuVfxSystem';
import { type SceneArt, SceneGrade } from './sceneArt';
import { GpuLightManager } from './LightManager';
import { TerrainGpuLayer } from './TerrainGpuLayer';
import { VegetationGpuLayer } from './VegetationGpuLayer';
import { WaterGpuLayer } from './WaterGpuLayer';
import { WeatherGpuLayer } from './WeatherGpuLayer';

export interface GpuDiagnostics {
  backend: 'webgpu' | 'webgl2';
  drawCalls: number;
  triangles: number;
  textures: number;
  geometries: number;
  activeLights: number;
  activeParticles: number;
  bloomEnabled: boolean;
  postScale: number;
}

/**
 * Unified 2.5D Three.js WebGPU / TSL Compositor for PokéWorms (`ultra` with WebGPU only):
 * - Compiles every TSL shader to WGSL. Without WebGPU, Ultra uses the Canvas 2D + WebGL2 path instead.
 * - Sky, hills and ground are the same pictures as High (see SceneArt); the GPU adds light and motion.
 * - Z order: Sky + hills (-80) -> Living Props (-12) -> Rear Grass (-6) -> Ground (0) -> Zones/Crates (+4)
 *   -> Multi-lit Poké-Worms (+10) -> Front Grass (+14) -> Projectiles (+16) -> VFX & Ribbons (+18)
 *   -> Water/Lava (+24) -> Weather (+32).
 * - Linear HDR RenderPipeline (HalfFloatType) with selective Bloom (threshold > 1.05),
 *   Terrain-Occluded God-Rays, Optical Impact Shockwave / Heat Haze / Impact-Frame,
 *   Story/Super-Move Letterbox + DoF + Spotlight, Khronos PBR Neutral Tone Mapping & Photo Filters!
 */
export class MatchGpuRenderer {
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly camera: OrthographicCamera;
  private readonly pipeline: RenderPipeline;
  private readonly bloomNode: ReturnType<typeof bloom>;

  private readonly lights: GpuLightManager;
  private readonly grade = new SceneGrade();
  private readonly background: BackgroundGpuLayer;
  private readonly terrain: TerrainGpuLayer;
  private readonly vegetation: VegetationGpuLayer;
  private readonly actors: ActorGpuLayer;
  private readonly vfx: GpuVfxSystem;
  private readonly water: WaterGpuLayer;
  private readonly weather: WeatherGpuLayer;

  private backendKind: 'webgpu' | 'webgl2' = 'webgl2';
  private initialized = false;
  private disposed = false;
  private lastQuality: GraphicsQuality = 'high';
  private lastVegDensity = -1;
  private activeLightCount = 0;

  // Post-processing TSL uniforms (dormant fast-path when zero!)
  private readonly uBloomStrength = uniform(0.32);
  private readonly uGodRayOrigin = uniform(new Vector2(0.34, 0.22));
  private readonly uGodRayColor = uniform(new Color(0xffe699));
  private readonly uGodRayStrength = uniform(0.0);
  private readonly uCamBounds = uniform(new Vector2(WORLD_WIDTH * 0.5, WORLD_HEIGHT * 0.5)); // cam center world
  private readonly uCamSpan = uniform(new Vector2(1280, 720)); // visible world W, H
  private readonly uShockUv = uniform(new Vector2(0.5, 0.5));
  private readonly uShockRadius = uniform(0.0);
  private readonly uShockStrength = uniform(0.0);
  private readonly uImpactFlash = uniform(0.0);
  private readonly uHeatHaze = uniform(0.0);
  private readonly uLetterbox = uniform(0.0);
  private readonly uDofStrength = uniform(0.0);
  private readonly uSpotlight = uniform(0.0);
  private readonly uFocusUv = uniform(new Vector2(0.5, 0.5));
  private readonly uPhotoFilter = uniform(0.0); // 0=none, 1=noir, 2=retro, 3=comic, 4=warm
  private readonly uTime = uniform(0.0);

  // Live optical impact timers
  private shockWorldX = 0;
  private shockWorldY = 0;
  private shockAge = 99;
  private shockPower = 0;
  private impactFlashTimer = 0;
  private lastLogicalW = 1280;
  private lastLogicalH = 720;

  private constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGPURenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      // Dev-only GPU timing (?gputime): timestamp queries cost a little on every pass.
      trackTimestamp: import.meta.env.DEV && typeof location !== 'undefined'
        && new URLSearchParams(location.search).has('gputime'),
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    // Khronos PBR Neutral keeps the painted albedo's hue and saturation and only rolls off the
    // HDR highlights (fire, lava, bloom). AgX desaturated the illustrated terrain and characters:
    // the volcano read as flat brown fog and Ultra looked worse than High.
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;

    this.camera = new OrthographicCamera(-640, 640, 360, -360, 0.1, 300);
    this.camera.position.set(WORLD_WIDTH * 0.5, -WORLD_HEIGHT * 0.5, 100);

    this.lights = new GpuLightManager();
    this.background = new BackgroundGpuLayer(this.grade);
    this.terrain = new TerrainGpuLayer(this.lights, this.grade);
    this.vegetation = new VegetationGpuLayer();
    this.actors = new ActorGpuLayer(this.lights);
    this.vfx = new GpuVfxSystem();
    this.water = new WaterGpuLayer(this.terrain.paintNode);
    this.weather = new WeatherGpuLayer();

    this.vfx.onOpticalImpact = (wx, wy, strength, impactFrame) => {
      this.shockWorldX = wx;
      this.shockWorldY = wy;
      this.shockAge = 0;
      this.shockPower = Math.max(this.shockPower, strength);
      if (impactFrame > 0.05) {
        this.impactFlashTimer = Math.max(this.impactFlashTimer, 0.055 * impactFrame);
      }
    };

    // Assemble Z-stratified 2.5D scene graph
    this.scene.add(this.background.group);
    this.scene.add(this.vegetation.backGroup);
    this.scene.add(this.terrain.mesh);
    this.scene.add(this.actors.midGroup);
    this.scene.add(this.actors.characterGroup);
    this.scene.add(this.vegetation.frontGroup);
    this.scene.add(this.actors.projectileGroup);
    this.scene.add(this.vfx.group);
    this.scene.add(this.water.mesh);
    this.scene.add(this.weather.mesh);

    // Unified Linear HDR Post-Processing Graph (TSL -> WGSL / GLSL)
    const scenePass = pass(this.scene, this.camera);
    const sceneColorTex = scenePass.getTextureNode('output');
    // Selective HDR bloom: threshold 1.15 keeps sky, water & painted terrain crisp while hot cores/fire/lava/visors glow!
    this.bloomNode = bloom(sceneColorTex, 0.28, 0.25, 1.15);
    this.bloomNode.setResolutionScale(0.5);

    const terrainOcclusionNode = texture(this.terrain.occlusionTexture);
    const invWorld = vec2(1.0 / WORLD_WIDTH, 1.0 / WORLD_HEIGHT);

    const postOutput = Fn(() => {
      const sUv = screenUV;

      // 1. Optical Shockwave & Volcanic Heat Haze UV Refraction
      const deltaShock = sUv.sub(this.uShockUv);
      const shockDist = max(0.0001, deltaShock.length());
      const shockBand = smoothstep(0.09, 0.0, abs(shockDist.sub(this.uShockRadius)));
      const shockOffset = deltaShock.div(shockDist).mul(shockBand).mul(this.uShockStrength).mul(0.022);

      const hazeWave = sin(sUv.y.mul(36.0).sub(this.uTime.mul(6.5)).add(sin(sUv.x.mul(18.0)).mul(1.8)));
      const hazeZone = smoothstep(0.45, 0.98, sUv.y); // strongest near lower lava surface
      const hazeOffset = vec2(hazeWave.mul(0.0022), float(0.0)).mul(this.uHeatHaze).mul(hazeZone);

      const sampleUv = clamp(sUv.add(shockOffset).add(hazeOffset), vec2(0.001), vec2(0.999));
      const baseSample = sceneColorTex.sample(sampleUv);
      const hdrCol = vec3(baseSample.rgb).toVar();

      // The optional effects below branch on uniforms: the whole frame takes the same path, so
      // ordinary gameplay skips their texture fetches. Explicit LOD 0 keeps the samples valid in
      // WGSL branches (the scene target has no mipmaps, so the result is identical).
      const lod0 = float(0);

      // Subtle radial chromatic punch on heavy impact frames
      If(this.uShockStrength.add(this.uImpactFlash).greaterThan(0.0001), () => {
        const chroma = shockBand.mul(this.uShockStrength).mul(0.0045).add(this.uImpactFlash.mul(0.005));
        const rShift = sceneColorTex.sample(clamp(sampleUv.add(vec2(chroma, 0.0)), vec2(0.001), vec2(0.999))).level(lod0).r;
        const bShift = sceneColorTex.sample(clamp(sampleUv.sub(vec2(chroma, 0.0)), vec2(0.001), vec2(0.999))).level(lod0).b;
        hdrCol.assign(vec3(rShift, baseSample.g, bShift));
      });

      // 2. Radial Depth-of-Field soften during Story Cinematics & Boss reveals
      const focusDist = sUv.sub(this.uFocusUv).length();
      If(this.uDofStrength.greaterThan(0.001), () => {
        const dofBlur = smoothstep(0.16, 0.62, focusDist).mul(this.uDofStrength);
        const blurTap1 = sceneColorTex.sample(clamp(sampleUv.add(vec2(0.0045, 0.003)), vec2(0.001), vec2(0.999))).level(lod0).rgb;
        const blurTap2 = sceneColorTex.sample(clamp(sampleUv.sub(vec2(0.0045, 0.003)), vec2(0.001), vec2(0.999))).level(lod0).rgb;
        const blurTap3 = sceneColorTex.sample(clamp(sampleUv.add(vec2(-0.0045, 0.003)), vec2(0.001), vec2(0.999))).level(lod0).rgb;
        const blurTap4 = sceneColorTex.sample(clamp(sampleUv.add(vec2(0.0045, -0.003)), vec2(0.001), vec2(0.999))).level(lod0).rgb;
        const blurred = blurTap1.add(blurTap2).add(blurTap3).add(blurTap4).mul(0.25);
        hdrCol.assign(mix(hdrCol, blurred, clamp(dofBlur.mul(0.75), 0.0, 0.78)));
      });

      // 3. Selective HDR Bloom addition
      hdrCol.addAssign(this.bloomNode.rgb.mul(this.uBloomStrength));

      // 4. Terrain-occluded god rays: 6-step radial march over the coarse occlusion map
      If(this.uGodRayStrength.greaterThan(0.0001), () => {
        const rayAccum = float(0.0).toVar();
        const rayDelta = this.uGodRayOrigin.sub(sUv);
        Loop({ start: 1, end: 6, type: 'int', condition: '<=' }, ({ i }) => {
          const stepF = float(i).div(6.0);
          const pScreen = sUv.add(rayDelta.mul(stepF.mul(0.78)));
          // Convert screen UV (0..1 top-left) to world coordinates
          const wx = this.uCamBounds.x.add(pScreen.x.sub(0.5).mul(this.uCamSpan.x));
          const wy = this.uCamBounds.y.add(pScreen.y.sub(0.5).mul(this.uCamSpan.y));
          const mUv = clamp(vec2(wx, wy).mul(invWorld), vec2(0.0), vec2(1.0));
          const solid = smoothstep(0.08, 0.55, terrainOcclusionNode.sample(mUv).level(lod0).r);
          rayAccum.addAssign(float(1.0).sub(solid).mul(float(1.0).sub(stepF.mul(0.55))));
        });
        const rayFalloff = pow(max(0.0001, float(1.0).sub(clamp(rayDelta.length().mul(1.05), 0.0, 1.0))), 1.7);
        const godRay = rayAccum.div(6.0).mul(rayFalloff).mul(this.uGodRayStrength);
        hdrCol.addAssign(this.uGodRayColor.mul(godRay));
      });

      // 5. Brief 1-3 frame Impact-Frame contrast pop on massive ultimates/KOs
      hdrCol.assign(mix(hdrCol, hdrCol.mul(1.45).add(vec3(0.12)), this.uImpactFlash));

      // 6. Dramatic Cinematic Spotlight Vignette (boss reveals, Gloomworm, KOs)
      const spotMask = smoothstep(0.18, 0.72, focusDist).mul(this.uSpotlight);
      hdrCol.mulAssign(float(1.0).sub(spotMask.mul(0.58)));

      // 7. Photo Mode Color Grading (0=none, 1=noir, 2=retro, 3=comic, 4=warm)
      If(this.uPhotoFilter.greaterThan(0.5), () => {
        const src = vec3(hdrCol).toVar();
        const luma = dot(src, vec3(0.299, 0.587, 0.114));
        const isNoir = smoothstep(0.5, 0.6, this.uPhotoFilter).mul(float(1.0).sub(smoothstep(1.5, 1.6, this.uPhotoFilter)));
        const isRetro = smoothstep(1.5, 1.6, this.uPhotoFilter).mul(float(1.0).sub(smoothstep(2.5, 2.6, this.uPhotoFilter)));
        const isComic = smoothstep(2.5, 2.6, this.uPhotoFilter).mul(float(1.0).sub(smoothstep(3.5, 3.6, this.uPhotoFilter)));
        const isWarm = smoothstep(3.5, 3.6, this.uPhotoFilter);
        const noirCol = vec3(luma.mul(1.18).sub(0.05));
        const retroCol = vec3(luma.mul(1.12), luma.mul(0.95), luma.mul(0.68));
        const comicCol = mix(vec3(luma), src, 1.42).mul(1.12);
        const warmCol = src.mul(vec3(1.16, 1.02, 0.84));
        hdrCol.assign(src.mul(float(1.0).sub(isNoir).sub(isRetro).sub(isComic).sub(isWarm))
          .add(noirCol.mul(isNoir)).add(retroCol.mul(isRetro)).add(comicCol.mul(isComic)).add(warmCol.mul(isWarm)));
      });

      // 8. Smooth Cinematic Letterbox Bars (story cinematics, boss reveals, ultimates)
      If(this.uLetterbox.greaterThan(0.005), () => {
        const barH = this.uLetterbox.mul(0.105);
        const inBar = max(
          smoothstep(barH, max(0.0001, barH.sub(0.004)), sUv.y),
          smoothstep(float(1.0).sub(barH), min(0.9999, float(1.0).sub(barH).add(0.004)), sUv.y),
        );
        hdrCol.assign(mix(hdrCol, vec3(0.0015, 0.002, 0.005), inBar.mul(smoothstep(0.005, 0.02, this.uLetterbox))));
      });

      // 9. Khronos Neutral subtracts a toe meant for the specular of PBR scenes: it turned the darkest
      // paint almost black. Adding it back first leaves the artwork's own colours untouched and
      // keeps only the highlight roll-off.
      const outCol = max(vec3(0.0), hdrCol);
      const low = min(outCol.r, min(outCol.g, outCol.b));
      const toe = select(low.lessThan(0.04), low.max(0.0).sqrt().mul(0.4).sub(low), float(0.04));
      return vec4(outCol.add(toe), 1.0);
    });

    this.pipeline = new RenderPipeline(this.renderer, postOutput());
  }

  /** Asynchronously initializes WebGPURenderer (WebGPU primary, automatic WebGL2 fallback). */
  /**
   * Null unless the browser gives a real WebGPU adapter. Three's own WebGL2 fallback is refused:
   * without WebGPU, Ultra keeps the lighter Canvas 2D + WebGL2 path (src/renderer/gl).
   */
  static async create(canvas: HTMLCanvasElement): Promise<MatchGpuRenderer | null> {
    if (!browserHasWebGpu()) return null;
    let instance: MatchGpuRenderer | null = null;
    try {
      instance = new MatchGpuRenderer(canvas);
      await instance.renderer.init();
      const backend = instance.renderer.backend as { isWebGPUBackend?: boolean };
      if (!backend?.isWebGPUBackend) {
        instance.dispose();
        return null;
      }
      instance.backendKind = 'webgpu';
      instance.initialized = true;
      return instance;
    } catch {
      instance?.dispose();
      return null;
    }
  }

  get backend(): 'webgpu' | 'webgl2' {
    return this.backendKind;
  }

  resize(logicalW: number, logicalH: number, dpr: number, quality: GraphicsQuality): void {
    if (this.disposed || !this.initialized) return;
    this.lastLogicalW = Math.max(1, logicalW);
    this.lastLogicalH = Math.max(1, logicalH);
    this.lastQuality = quality;
    const prof = qualityProfile(quality);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.lastLogicalW, this.lastLogicalH, false);
    this.bloomNode.setResolutionScale(prof.postScale || 0.5);
    this.vfx.setBudget(prof.maxGpuParticles);
  }

  syncTerrain(engine: GameEngine, quality: GraphicsQuality): void {
    if (this.disposed) return;
    this.lastQuality = quality;
    const prof = qualityProfile(quality);
    this.terrain.syncFullMask(engine.terrain);
    this.vegetation.rebuildFromMask(engine.terrain, engine.waterLevel, prof.vegetationDensity);
    this.lastVegDensity = prof.vegetationDensity;
    this.water.clearSplashes();
    this.vfx.clear();
    this.vfx.prewarm();
    this.actors.prewarm();
  }

  handleTerrainRegionDirty(mask: TerrainMask, rect: DirtyRect, applyScorch: boolean): void {
    if (this.disposed) return;
    this.terrain.syncDirtyRect(mask, rect, applyScorch);
    this.vegetation.pruneInRect(mask, rect);
  }

  handleEngineEvent(event: EngineEvent, engine: GameEngine): void {
    if (this.disposed) return;
    if (event.type === 'splash' && event.x !== undefined) {
      this.water.addSplash(event.x, event.intensity ?? 1);
    }
    if (event.type === 'explosion' && event.x !== undefined && event.y !== undefined) {
      const r = event.radius ?? 40;
      this.vegetation.triggerBlastImpulse(event.x, event.y, r);
      if (event.weaponId === 'thunder') this.lights.triggerLightning(1.0);
      // Signature ultimate & heavy blast cinematic camera framing accents
      if (event.weaponId === 'super_pokeball' || event.weaponId === 'draco_meteor' || event.weaponId === 'thunder' || r >= 54) {
        engine.camera.triggerCinematicAccent(event.x, event.y, {
          duration: 0.65,
          letterbox: 0.36,
          dof: 0.28,
          spotlight: 0.35,
          zoomPunch: 0.12,
          impactSlow: r >= 58 ? 0.055 : 0,
        });
      }
    }
    if (event.type === 'hyper_beam_fire' && event.endX !== undefined && event.endY !== undefined) {
      this.lights.triggerLightning(0.85);
      engine.camera.triggerCinematicAccent(event.endX, event.endY, {
        duration: 0.78,
        letterbox: 0.52,
        dof: 0.34,
        spotlight: 0.45,
        zoomPunch: 0.14,
        impactSlow: 0.06,
      });
    }
    if ((event.type === 'ko_countdown' || event.type === 'critical_impact') && event.x !== undefined && event.y !== undefined) {
      engine.camera.triggerCinematicAccent(event.x, event.y, {
        duration: 0.82,
        letterbox: 0.55,
        dof: 0.42,
        spotlight: 0.55,
        zoomPunch: 0.16,
        impactSlow: 0.065,
      });
    }
    this.vfx.handleEvent(event);
  }

  render(
    engine: GameEngine,
    dt: number,
    logicalW: number,
    logicalH: number,
    quality: GraphicsQuality,
    flashes: readonly CharacterFlash[],
    props: readonly PlacedBiomeProp[],
    shinySkins: ReadonlySet<string>,
    trailStyle: CosmeticPreferences['shotTrailStyle'],
    photoFilter: PhotoFilterId,
    art: SceneArt,
  ): void {
    if (this.disposed || !this.initialized) return;

    const prof = qualityProfile(quality);
    if (quality !== this.lastQuality) {
      this.lastQuality = quality;
      this.bloomNode.setResolutionScale(prof.postScale || 0.5);
      this.vfx.setBudget(prof.maxGpuParticles);
    }
    if (prof.vegetationDensity !== this.lastVegDensity) {
      this.lastVegDensity = prof.vegetationDensity;
      this.vegetation.rebuildFromMask(engine.terrain, engine.waterLevel, prof.vegetationDensity);
    }

    const cam = engine.camera;
    const t = engine.elapsedTime;
    // Presentation-only visual impact slow-mo scales VFX/water dt gently without touching engine physics!
    const visualDt = dt * cam.impactSlowScale;

    // Sync Orthographic 2.5D camera pixel-for-pixel with engine.camera (+ organic shake & roll!)
    const viewW = logicalW / Math.max(0.01, cam.zoom);
    const viewH = logicalH / Math.max(0.01, cam.zoom);
    const camCenterX = cam.x - cam.shakeOffsetX / Math.max(0.01, cam.zoom);
    const camCenterY = cam.y - cam.shakeOffsetY / Math.max(0.01, cam.zoom);

    this.camera.left = -viewW * 0.5;
    this.camera.right = viewW * 0.5;
    this.camera.top = viewH * 0.5;
    this.camera.bottom = -viewH * 0.5;
    this.camera.position.set(camCenterX, -camCenterY, 100);
    this.camera.rotation.z = -cam.shakeRoll;
    this.camera.updateProjectionMatrix();

    const viewMinX = camCenterX - viewW * 0.5 - 80;
    const viewMaxX = camCenterX + viewW * 0.5 + 80;
    const viewMinY = camCenterY - viewH * 0.5 - 80;
    const viewMaxY = camCenterY + viewH * 0.5 + 80;

    const config = getBiomeGpuConfig(engine.config.biome, engine.timeOfDay);
    const sunDir = getSunDirection3D(engine.timeOfDay, engine.config.biome);
    this.grade.update(engine.config.biome, engine.timeOfDay, engine.config.topography);
    this.terrain.setPaint(this.renderer, art.terrain, art.terrainVersion);
    const wetness = engine.weather === 'rain' ? 0.85 : engine.weather === 'hail' ? 0.45 : 0.0;

    // 1. Update shared dynamic light pool (up to 8 lights)
    this.activeLightCount = this.lights.update(
      engine, flashes, props, prof.maxDynamicLights,
      viewMinX, viewMaxX, viewMinY, viewMaxY, visualDt,
    );

    // 2. Update all 2.5D GPU scene layers
    this.background.update(
      engine, props, config, camCenterX, camCenterY, viewW, viewH,
      visualDt, this.lights.uLightningFlash.value, art,
    );
    this.terrain.update(config, t, visualDt, engine.waterLevel, wetness);
    this.vegetation.update(engine, config, visualDt);
    this.actors.update(
      engine, config, sunDir, wetness, shinySkins,
      viewMinX, viewMaxX, viewMinY, viewMaxY,
    );
    this.vfx.update(engine, visualDt, trailStyle, viewMinX, viewMaxX, viewMinY, viewMaxY);
    this.water.update(config, engine.waterLevel, t, visualDt, prof.waterQuality);
    this.weather.update(
      engine.weather, engine.wind, t, camCenterX, camCenterY, viewW, viewH,
      this.lights.uLightningFlash.value, quality === 'ultra' ? 1.0 : quality === 'high' ? 0.78 : 0.52,
    );

    // 3. Update Post-Processing uniforms (HDR Bloom, Occluded God-Rays, Optical Impacts, Cinematics)
    this.uTime.value = t;
    this.uCamBounds.value.set(camCenterX, camCenterY);
    this.uCamSpan.value.set(viewW, viewH);
    this.uBloomStrength.value = prof.bloomEnabled
      ? (quality === 'ultra' ? 0.34 : quality === 'high' ? 0.28 : 0.20)
      : 0.0;
    this.uGodRayOrigin.value.copy(config.godRayOrigin);
    this.uGodRayColor.value.copy(config.godRayColor);
    const nightRayScale = engine.timeOfDay === 'night' ? 0.28 : 0.42;
    this.uGodRayStrength.value = prof.godRaysEnabled && !cam.overview ? config.godRayStrength * nightRayScale : 0.0;
    this.uHeatHaze.value = prof.opticalImpactEnabled ? config.heatHazeStrength : 0.0;

    // Advance optical shockwave & impact frame (respects player's screen-shake / reduced motion setting!)
    const shakeScale = Math.max(0, Math.min(1, cam.shakeScale));
    if (prof.opticalImpactEnabled && shakeScale > 0.05 && this.shockAge < 0.42) {
      this.shockAge += dt;
      const prog = Math.min(1, this.shockAge / 0.42);
      const sx = (this.shockWorldX - camCenterX) / Math.max(1, viewW) + 0.5;
      const sy = (this.shockWorldY - camCenterY) / Math.max(1, viewH) + 0.5;
      this.uShockUv.value.set(sx, sy);
      this.uShockRadius.value = prog * 0.42;
      this.uShockStrength.value = (1 - prog) * (1 - prog) * this.shockPower * shakeScale;
      if (prog >= 1) this.shockPower = 0;
    } else {
      this.uShockStrength.value = 0;
    }

    if (prof.opticalImpactEnabled && shakeScale > 0.05 && this.impactFlashTimer > 0) {
      this.impactFlashTimer = Math.max(0, this.impactFlashTimer - dt);
      this.uImpactFlash.value = Math.min(1, this.impactFlashTimer * 18) * shakeScale;
    } else {
      this.uImpactFlash.value = 0;
    }

    // Cinematic framing (Story scenes + Super-Moves + KOs)
    this.uLetterbox.value = cam.letterbox;
    this.uDofStrength.value = prof.opticalImpactEnabled ? cam.dofStrength : 0;
    this.uSpotlight.value = cam.spotlightStrength;
    this.uFocusUv.value.set(
      Math.max(0, Math.min(1, (cam.focusWorldX - camCenterX) / Math.max(1, viewW) + 0.5)),
      Math.max(0, Math.min(1, (cam.focusWorldY - camCenterY) / Math.max(1, viewH) + 0.5)),
    );

    const filterMap: Record<PhotoFilterId, number> = {
      none: 0, noir: 1, retro: 2, comic: 3, sunset: 4,
    };
    this.uPhotoFilter.value = filterMap[photoFilter] ?? 0;

    // Render unified HDR scene + post-processing pipeline!
    this.pipeline.render();
  }

  /**
   * GPU time of the last rendered frame in ms (scene + post), or null without `?gputime` in dev
   * or without the timestamp-query feature.
   */
  async sampleGpuFrameMs(): Promise<number | null> {
    if (this.disposed || !this.initialized) return null;
    const backend = this.renderer.backend as { trackTimestamp?: boolean };
    if (!backend.trackTimestamp) return null;
    const ms = await this.renderer.resolveTimestampsAsync('render');
    return typeof ms === 'number' ? ms : null;
  }

  getDiagnostics(): GpuDiagnostics {
    const info = this.renderer.info;
    const prof = qualityProfile(this.lastQuality);
    return {
      backend: this.backendKind,
      drawCalls: info.render.drawCalls ?? info.render.calls ?? 0,
      triangles: info.render.triangles ?? 0,
      textures: info.memory.textures ?? 0,
      geometries: info.memory.geometries ?? 0,
      activeLights: this.activeLightCount,
      activeParticles: this.vfx.getActiveParticleCount(),
      bloomEnabled: prof.bloomEnabled,
      postScale: prof.postScale,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.initialized = false;
    this.pipeline.dispose();
    this.background.dispose();
    this.terrain.dispose();
    this.vegetation.dispose();
    this.actors.dispose();
    this.vfx.dispose();
    this.water.dispose();
    this.weather.dispose();
    void this.renderer.dispose();
  }
}
