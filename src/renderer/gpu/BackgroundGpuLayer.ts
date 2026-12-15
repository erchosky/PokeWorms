import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  type UniformNode,
  UnsignedByteType,
  Vector2,
} from 'three/webgpu';
import {
  clamp,
  color,
  cos,
  float,
  Fn,
  max,
  mix,
  pow,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { BiomeId } from '../../data/biomes';
import type { GameEngine } from '../../engine/GameEngine';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import { assetLoader } from '../AssetLoader';
import { biomeHabitat } from '../biomeHabitat';
import { propSwayAngle, updateBiomeProps, type PlacedBiomeProp } from '../canvas/biomeProps';
import type { BiomeGpuConfig } from './BiomeAtmosphere';

function makeTransparentTex(): DataTexture {
  const tex = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Stratified 5-layer 2.5D Background & Out-of-Focus Foreground Architecture (Ori / Trine 5):
 * - Z = -80: Dynamic TSL Sky + Panorama + Animated Wind-Driven Clouds + GPU Ribbon Aurora (Seafoam) + Stars/Moon/Sun
 * - Z = -60: Far Mountain/Landmark Parallax Layer (0.14x speed) with atmospheric depth perspective
 * - Z = -40: Mid Ridge/Ruins Parallax Layer (0.30x speed) with mist separation
 * - Z = -12: Living Biome Props (wind sway, blast shockwave wobble, HDR emissive glow, tumbling collapse!)
 * - Z = +42: Out-of-Focus Foreground Parallax Framing Silhouettes (1.18x speed at margins!)
 */
export class BackgroundGpuLayer {
  readonly group = new Group();
  private readonly skyMesh: Mesh;
  private readonly farMesh: Mesh;
  private readonly midMesh: Mesh;
  private readonly fgMesh: Mesh;
  private readonly propGroup = new Group();

  private readonly blankTex = makeTransparentTex();
  private panoramaTex: Texture | null = null;
  private panoramaBiome: BiomeId | null = null;
  private readonly propTextures = new Map<string, Texture>();
  private readonly propPool: Mesh[] = [];
  private readonly propGlowPool: Mesh[] = [];
  /** Contact shadows drawn over the terrain (props themselves stand behind it, base buried). */
  private readonly propShadowGroup = new Group();
  private readonly propShadowPool: Mesh[] = [];
  private readonly propShadowMat: MeshBasicNodeMaterial;
  // Biome grade shared by every prop: multiply tint, base occlusion and night dimming
  private readonly uPropGrade = uniform(new Color(0xffffff));
  private readonly uPropGradeAmount = uniform(0.0);
  private readonly uPropOcclusion = uniform(0.3);
  private readonly uPropShadowColor = uniform(new Color(0x000000));
  private readonly uPropShadowAlpha = uniform(0.4);
  private readonly uPropNight = uniform(1.0);
  private readonly propGeo = new PlaneGeometry(1, 1);

  // Uniforms shared across sky/parallax/foreground TSL shaders
  private readonly uSkyTexNode = texture(this.blankTex);
  private readonly uHasPanorama = uniform(0.0);
  private readonly uSkyTop = uniform(new Color(0x3b82f6));
  private readonly uSkyHorizon = uniform(new Color(0xbae6fd));
  private readonly uSkyBottom = uniform(new Color(0xe0f2fe));
  private readonly uSunColor = uniform(new Color(0xfff1c9));
  private readonly uFogColor = uniform(new Color(0x93c5fd));
  private readonly uFarColor = uniform(new Color(0x2f6d5d));
  private readonly uMidColor = uniform(new Color(0x1e5631));
  private readonly uFgColor = uniform(new Color(0x102818));
  private readonly uSunOrigin = uniform(new Vector2(0.34, 0.22));
  private readonly uTime = uniform(0.0);
  private readonly uWindOffset = uniform(0.0);
  private readonly uCamNorm = uniform(new Vector2(0.5, 0.5));
  private readonly uZoomPush = uniform(0.0);
  private readonly uAuroraStrength = uniform(0.0);
  private readonly uMistStrength = uniform(0.15);
  private readonly uNightFactor = uniform(0.0);
  private readonly uDawnFactor = uniform(0.0);
  private readonly uLightning = uniform(0.0);
  private readonly uBiomeIndex = uniform(0.0);
  private readonly uAspect = uniform(1.777);

  private windScroll = 0;

  constructor() {
    // 1. Dynamic Sky + Panorama + Animated Clouds + Live GPU Aurora (Z = -80)
    const skyFrag = Fn(() => {
      const sUv = uv(); // y=0 bottom, y=1 top
      const yTop = float(1.0).sub(sUv.y);
      const panU = sUv.x.mul(float(0.88).sub(this.uZoomPush.mul(0.06)))
        .add(this.uCamNorm.x.mul(0.12));
      const panV = float(1.0).sub(sUv.y.mul(float(0.92).sub(this.uZoomPush.mul(0.05)))
        .add(float(1.0).sub(this.uCamNorm.y).mul(0.08)));

      const gradSky = mix(
        mix(this.uSkyBottom, this.uSkyHorizon, smoothstep(0.0, 0.48, sUv.y)),
        this.uSkyTop,
        smoothstep(0.42, 1.0, sUv.y),
      );
      const pano = this.uSkyTexNode.sample(clamp(vec2(panU, panV), vec2(0.002), vec2(0.998)));
      // Linear-space time-of-day grading (sRGB 0.35 night darkening ≈ 0.11 linear!)
      const nightGrade = mix(vec3(1.0), vec3(0.11, 0.16, 0.36), this.uNightFactor);
      const dawnGrade = mix(vec3(1.0), vec3(1.05, 0.56, 0.52), this.uDawnFactor.mul(0.75));
      const basePano = pano.rgb.mul(0.78).mul(nightGrade).mul(dawnGrade);
      let col = mix(gradSky.mul(0.75), basePano, this.uHasPanorama);

      // Soft horizon atmospheric glow (stays well below HDR bloom threshold 1.15)
      const hGlow = pow(max(float(0.0001), float(1.0).sub(sUv.y.sub(0.36).abs().mul(2.4))), float(2.2));
      col = col.add(this.uFogColor.mul(hGlow.mul(mix(float(0.10), float(0.05), this.uNightFactor))));

      // Crisp twinkling night stars above the horizon
      const starCell = vec2(sUv.x.mul(140.0), sUv.y.mul(90.0));
      const starHash = sin(starCell.x.floor().mul(12.9898).add(starCell.y.floor().mul(78.233))).mul(43758.5453).fract();
      // Each lit cell draws a small round point, not the whole ~9 px cell (that read as grey squares).
      const starOffset = vec2(
        sin(starHash.mul(91.7)).mul(0.28),
        cos(starHash.mul(57.3)).mul(0.28),
      );
      const starDist = starCell.fract().sub(vec2(0.5)).sub(starOffset).length();
      const starMask = smoothstep(0.992, 0.999, starHash)
        .mul(smoothstep(0.16, 0.04, starDist))
        .mul(smoothstep(0.36, 0.72, sUv.y))
        .mul(this.uNightFactor);
      const twinkle = sin(this.uTime.mul(3.5).add(starHash.mul(60.0))).mul(0.35).add(0.65);
      col = col.add(vec3(0.85, 0.92, 1.0).mul(starMask.mul(twinkle).mul(0.95)));

      // Sun / Moon circular disc using real viewport aspect ratio (never stretches into oval!)
      const sunDelta = vec2(sUv.x.sub(this.uSunOrigin.x).mul(this.uAspect), yTop.sub(this.uSunOrigin.y));
      const sunDist = sunDelta.length();
      const corona = pow(max(float(0.0001), float(1.0).sub(clamp(sunDist.mul(3.0), float(0.0), float(1.0)))), float(3.8));
      const disc = smoothstep(0.062, 0.048, sunDist);
      const discCol = mix(this.uSunColor.mul(1.12), vec3(0.92, 0.96, 1.18), this.uNightFactor);
      col = col.add(this.uSunColor.mul(corona.mul(0.24)));
      col = mix(col, discCol, disc.mul(0.92));

      // Animated wind-drifted volumetric cloud deck (subtle & darkened at night)
      const cloudU = sUv.x.mul(3.8).sub(this.uWindOffset.mul(0.08)).add(this.uCamNorm.x.mul(0.22));
      const cloudV = sUv.y.mul(5.2);
      const c1 = sin(cloudU.mul(1.7).add(sin(cloudV.mul(1.3)).mul(1.2))).mul(0.5).add(0.5);
      const c2 = cos(cloudU.mul(3.1).sub(cloudV.mul(1.9)).add(this.uTime.mul(0.06))).mul(0.5).add(0.5);
      const cloudBand = smoothstep(0.48, 0.78, sUv.y).mul(smoothstep(0.98, 0.76, sUv.y));
      const cloudMask = smoothstep(0.52, 0.88, c1.mul(0.6).add(c2.mul(0.4))).mul(cloudBand);
      const cloudColor = mix(this.uSkyHorizon.mul(0.72), this.uSunColor.mul(0.82), corona.mul(0.45))
        .mul(mix(float(1.0), float(0.26), this.uNightFactor));
      col = mix(col, cloudColor, cloudMask.mul(0.22));

      // Live animated GPU Ribbon Aurora Borealis (Seafoam signature!)
      const auX = sUv.x.mul(5.5).add(this.uCamNorm.x.mul(0.3));
      const ribbonY = float(0.72).add(sin(auX.mul(1.1).add(this.uTime.mul(0.48))).mul(0.075))
        .add(sin(auX.mul(2.3).sub(this.uTime.mul(0.31))).mul(0.032));
      const curtain = smoothstep(0.22, 0.0, sUv.y.sub(ribbonY).abs())
        .mul(smoothstep(ribbonY.sub(0.05), ribbonY.add(0.04), sUv.y).add(0.35));
      const shimmer = sin(auX.mul(9.0).add(this.uTime.mul(1.8))).mul(0.35).add(0.65);
      const auroraCol = mix(vec3(0.22, 1.45, 1.15), vec3(0.72, 0.58, 1.55), sin(auX.mul(0.7).add(this.uTime.mul(0.25))).mul(0.5).add(0.5));
      col = col.add(auroraCol.mul(curtain.mul(shimmer).mul(this.uAuroraStrength).mul(0.48)));

      // Swirling ghostly FBM mist for Lavender / Cerulean / Cinnabar
      const mistU = sUv.x.mul(4.2).add(this.uWindOffset.mul(0.14));
      const mistWave = sin(mistU.mul(1.5).add(this.uTime.mul(0.35)))
        .mul(cos(sUv.y.mul(4.0).sub(this.uTime.mul(0.22)))).mul(0.5).add(0.5);
      const lowBand = smoothstep(0.58, 0.08, sUv.y);
      col = col.add(this.uFogColor.mul(mistWave.mul(lowBand).mul(this.uMistStrength).mul(0.32)));

      // Storm lightning sky illumination
      col = col.add(vec3(0.62, 0.78, 1.15).mul(this.uLightning.mul(0.55)));

      return vec4(col, 1.0);
    });

    const skyMat = new MeshBasicNodeMaterial({ depthWrite: false });
    skyMat.colorNode = skyFrag().rgb;
    this.skyMesh = new Mesh(new PlaneGeometry(1, 1), skyMat);
    this.skyMesh.position.z = -80;
    this.skyMesh.renderOrder = 0;
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);

    // 2. Far Parallax Ridge Layer (Z = -60, 0.14x horizontal parallax + atmospheric perspective!)
    const farFrag = Fn(() => {
      const fUv = uv();
      const px = fUv.x.mul(6.28318).add(this.uCamNorm.x.mul(2.4));
      const ridge = float(0.28)
        .add(sin(px.mul(1.0)).mul(0.085))
        .add(cos(px.mul(2.0).add(1.1)).mul(0.045))
        .add(sin(px.mul(5.0).add(this.uBiomeIndex)).mul(0.022))
        .add(cos(px.mul(9.0)).mul(0.01));
      const mask = smoothstep(ridge.add(0.008), ridge.sub(0.006), fUv.y);
      const rim = smoothstep(ridge.sub(0.024), ridge, fUv.y).mul(mask);
      const col = mix(this.uFarColor, this.uFogColor, float(0.32).add(fUv.y.mul(0.35)))
        .mul(mix(float(1.0), float(0.32), this.uNightFactor))
        .add(this.uSunColor.mul(rim.mul(0.14)));
      return vec4(col, mask.mul(0.42));
    });
    const farOut = farFrag().toVar();
    const farMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    farMat.colorNode = farOut.rgb;
    farMat.opacityNode = farOut.a;
    this.farMesh = new Mesh(new PlaneGeometry(1, 1), farMat);
    this.farMesh.position.z = -60;
    this.farMesh.renderOrder = 1;
    this.farMesh.frustumCulled = false;
    this.group.add(this.farMesh);

    // 3. Mid Parallax Silhouette Layer (Z = -40, 0.30x horizontal parallax + depth fog!)
    const midFrag = Fn(() => {
      const mUv = uv();
      const px = mUv.x.mul(6.28318).add(this.uCamNorm.x.mul(4.8));
      const ridge = float(0.18)
        .add(sin(px.mul(1.5).add(0.7)).mul(0.062))
        .add(cos(px.mul(3.0).sub(0.4)).mul(0.032))
        .add(sin(px.mul(7.0).add(this.uBiomeIndex.mul(2.0))).mul(0.015));
      const mask = smoothstep(ridge.add(0.006), ridge.sub(0.005), mUv.y);
      const rim = smoothstep(ridge.sub(0.018), ridge, mUv.y).mul(mask);
      const col = mix(this.uMidColor, this.uFogColor, float(0.18).add(mUv.y.mul(0.25)))
        .mul(mix(float(1.0), float(0.30), this.uNightFactor))
        .add(this.uSunColor.mul(rim.mul(0.10)));
      return vec4(col, mask.mul(0.52));
    });
    const midOut = midFrag().toVar();
    const midMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    midMat.colorNode = midOut.rgb;
    midMat.opacityNode = midOut.a;
    this.midMesh = new Mesh(new PlaneGeometry(1, 1), midMat);
    this.midMesh.position.z = -40;
    this.midMesh.renderOrder = 2;
    this.midMesh.frustumCulled = false;
    this.group.add(this.midMesh);

    // 4. Living Biome Props Group (Z = -12) + their contact shadows over the terrain (Z = +1)
    this.propGroup.position.z = -12;
    this.group.add(this.propGroup);
    this.propShadowMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    this.propShadowMat.colorNode = this.uPropShadowColor;
    this.propShadowMat.opacityNode = Fn(() => {
      const d = uv().sub(vec2(0.5)).length().mul(2.0);
      return pow(max(float(0.0001), float(1.0).sub(clamp(d, float(0.0), float(1.0)))), float(1.6))
        .mul(this.uPropShadowAlpha);
    })();
    this.propShadowGroup.position.z = 1;
    this.group.add(this.propShadowGroup);

    // 5. Out-of-Focus Foreground Parallax Framing Elements (Z = +42, parallax > 1.0 at viewport margins!)
    const fgFrag = Fn(() => {
      const gUv = uv();
      const edgeL = smoothstep(0.15, 0.0, gUv.x);
      const edgeR = smoothstep(0.85, 1.0, gUv.x);
      const sideMask = max(edgeL, edgeR);
      const scroll = gUv.x.mul(8.5).add(this.uCamNorm.x.mul(14.5));
      const sway = sin(this.uTime.mul(1.6).add(scroll.mul(0.5))).mul(0.018);
      const silhouetteH = float(0.04).add(sideMask.mul(0.24))
        .add(sin(scroll.mul(2.1).add(sway.mul(12.0))).mul(0.04).mul(sideMask))
        .add(cos(scroll.mul(4.7)).mul(0.02).mul(sideMask));
      const bottomMask = smoothstep(silhouetteH.add(0.03), silhouetteH.sub(0.02), gUv.y);
      const topArch = float(0.97).sub(sideMask.mul(0.12))
        .sub(sin(scroll.mul(1.9).sub(sway.mul(8.0))).mul(0.024).mul(sideMask));
      const topMask = smoothstep(topArch.sub(0.03), topArch.add(0.02), gUv.y);
      const alpha = max(bottomMask, topMask).mul(sideMask).mul(0.68);
      const fgCol = mix(this.uFgColor, this.uFogColor.mul(0.28), float(1.0).sub(sideMask).mul(0.45));
      return vec4(fgCol, alpha);
    });
    const fgOut = fgFrag().toVar();
    const fgMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    fgMat.colorNode = fgOut.rgb;
    fgMat.opacityNode = fgOut.a;
    this.fgMesh = new Mesh(new PlaneGeometry(1, 1), fgMat);
    this.fgMesh.position.z = 42;
    this.fgMesh.renderOrder = 30;
    this.fgMesh.frustumCulled = false;
    this.group.add(this.fgMesh);
  }

  private getOrCreatePropTexture(biomeId: BiomeId, propId: string): Texture | null {
    const key = `${biomeId}:${propId}`;
    const existing = this.propTextures.get(key);
    if (existing) return existing;
    const img = assetLoader.getBiomeProp(biomeId, propId);
    if (!img || img.naturalWidth <= 0) return null;
    const tex = new Texture(img);
    tex.colorSpace = SRGBColorSpace;
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.wrapS = ClampToEdgeWrapping;
    tex.wrapT = ClampToEdgeWrapping;
    tex.needsUpdate = true;
    this.propTextures.set(key, tex);
    return tex;
  }

  private ensurePropShadow(index: number): Mesh {
    while (this.propShadowPool.length <= index) {
      const m = new Mesh(this.propGeo, this.propShadowMat);
      m.visible = false;
      // After the terrain (10), before zones and characters (12+)
      m.renderOrder = 11;
      m.frustumCulled = false;
      this.propShadowGroup.add(m);
      this.propShadowPool.push(m);
    }
    return this.propShadowPool[index];
  }

  /**
   * Prop material: the illustrated sprite graded into the biome light (multiply tint), darker
   * where it meets the ground, dimmed at night and fully opaque, so it reads as part of the scene.
   */
  private makePropMaterial(): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const map = texture(this.blankTex);
    const uAlpha = uniform(1.0);
    const uCeiling = uniform(0.0);
    const sample = map.sample(uv());
    mat.colorNode = Fn(() => {
      const graded = mix(color(1, 1, 1), this.uPropGrade, this.uPropGradeAmount);
      const h = mix(uv().y, float(1.0).sub(uv().y), uCeiling);
      const ground = smoothstep(float(0.5), float(0.0), h).mul(this.uPropOcclusion);
      const occl = mix(color(1, 1, 1), this.uPropShadowColor, ground);
      return sample.rgb.mul(graded).mul(occl).mul(this.uPropNight);
    })();
    mat.opacityNode = sample.a.mul(uAlpha);
    mat.userData.map = map;
    mat.userData.uAlpha = uAlpha;
    mat.userData.uCeiling = uCeiling;
    return mat;
  }

  private ensurePropSlot(index: number): { mesh: Mesh; glow: Mesh } {
    while (this.propPool.length <= index) {
      const mat = this.makePropMaterial();
      const mesh = new Mesh(this.propGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      mesh.frustumCulled = false;
      this.propGroup.add(mesh);
      this.propPool.push(mesh);

      const glowColor = uniform(new Color(0xffffff));
      const glowAlpha = uniform(0.0);
      const glowMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      glowMat.colorNode = glowColor.mul(1.6);
      glowMat.opacityNode = Fn(() => {
        const d = uv().sub(vec2(0.5)).length().mul(2.0);
        const fall = pow(max(float(0.0001), float(1.0).sub(clamp(d, float(0.0), float(1.0)))), float(2.2));
        return fall.mul(glowAlpha);
      })();
      glowMat.userData.uColor = glowColor;
      glowMat.userData.uAlpha = glowAlpha;
      const glow = new Mesh(this.propGeo, glowMat);
      glow.visible = false;
      glow.renderOrder = 3;
      glow.frustumCulled = false;
      glow.position.z = 1;
      this.propGroup.add(glow);
      this.propGlowPool.push(glow);
    }
    return { mesh: this.propPool[index], glow: this.propGlowPool[index] };
  }

  update(
    engine: GameEngine,
    props: readonly PlacedBiomeProp[],
    config: BiomeGpuConfig,
    viewCenterX: number,
    viewCenterY: number,
    viewW: number,
    viewH: number,
    dt: number,
    lightning: number,
    foregroundEnabled: boolean,
  ): void {
    const biomeId = engine.config.biome;
    const t = engine.elapsedTime;
    this.windScroll += dt * (engine.wind * 0.025 + 0.12);

    // Bind panorama texture once decoded
    if (this.panoramaBiome !== biomeId) {
      this.panoramaBiome = biomeId;
      if (this.panoramaTex) {
        this.panoramaTex.dispose();
        this.panoramaTex = null;
      }
      this.uSkyTexNode.value = this.blankTex;
      this.uHasPanorama.value = 0.0;
    }
    if (!this.panoramaTex) {
      const skyImg = assetLoader.getBiomeBackgroundLayer(biomeId, 'sky');
      if (skyImg && skyImg.naturalWidth > 0) {
        this.panoramaTex = new Texture(skyImg);
        this.panoramaTex.colorSpace = SRGBColorSpace;
        this.panoramaTex.minFilter = LinearFilter;
        this.panoramaTex.magFilter = LinearFilter;
        this.panoramaTex.wrapS = ClampToEdgeWrapping;
        this.panoramaTex.wrapT = ClampToEdgeWrapping;
        this.panoramaTex.flipY = false;
        this.panoramaTex.needsUpdate = true;
        this.uSkyTexNode.value = this.panoramaTex;
        this.uHasPanorama.value = 1.0;
      }
    }

    // Update sky/parallax/foreground uniforms
    this.uSkyTop.value.copy(config.skyTop);
    this.uSkyHorizon.value.copy(config.skyHorizon);
    this.uSkyBottom.value.copy(config.skyBottom);
    this.uSunColor.value.copy(config.sunColor);
    this.uFogColor.value.copy(config.fogColor);
    this.uFarColor.value.copy(config.farHillColor);
    this.uMidColor.value.copy(config.midHillColor);
    this.uFgColor.value.copy(config.foregroundColor);
    this.uSunOrigin.value.copy(config.godRayOrigin);
    this.uTime.value = t;
    this.uWindOffset.value = this.windScroll;
    this.uCamNorm.value.set(
      Math.max(0, Math.min(1, engine.camera.x / WORLD_WIDTH)),
      Math.max(0, Math.min(1, engine.camera.y / WORLD_HEIGHT)),
    );
    this.uZoomPush.value = Math.max(0, Math.min(1, (engine.camera.zoom / Math.max(0.1, engine.camera.viewScale) - 0.55) * 1.2));
    this.uAuroraStrength.value = config.auroraStrength;
    this.uMistStrength.value = config.mistStrength;
    this.uNightFactor.value = engine.timeOfDay === 'night' ? 1.0 : 0.0;
    this.uDawnFactor.value = engine.timeOfDay === 'dawn' ? 1.0 : 0.0;
    this.uLightning.value = lightning;
    const biomeIdxMap: Record<BiomeId, number> = {
      kanto_meadow: 0, cinnabar_volcano: 1, seafoam_islands: 2,
      lavender_tower: 3, viridian_ruins: 4, cerulean_caverns: 5,
    };
    this.uBiomeIndex.value = biomeIdxMap[biomeId] ?? 0;
    this.uAspect.value = viewW / Math.max(1, viewH);

    // Fit screen-aligned parallax quads to current camera frustum (with slight overscan for shake/roll!)
    const overscan = 1.08;
    const qw = viewW * overscan;
    const qh = viewH * overscan;
    for (const m of [this.skyMesh, this.farMesh, this.midMesh, this.fgMesh]) {
      m.position.x = viewCenterX;
      m.position.y = -viewCenterY;
      m.scale.set(qw, qh, 1);
    }
    this.fgMesh.visible = foregroundEnabled && !engine.camera.overview;

    // Advance & render living biome props in GPU world space
    if (dt > 0) updateBiomeProps(props, engine.terrain, engine.waterLevel, dt);
    const habitat = biomeHabitat(biomeId);
    this.uPropGrade.value.setRGB(habitat.grade.r / 255, habitat.grade.g / 255, habitat.grade.b / 255, SRGBColorSpace);
    this.uPropGradeAmount.value = habitat.grade.amount;
    this.uPropOcclusion.value = habitat.baseOcclusion;
    this.uPropShadowColor.value.setRGB(habitat.shadow.r / 255, habitat.shadow.g / 255, habitat.shadow.b / 255, SRGBColorSpace);
    this.uPropShadowAlpha.value = habitat.shadow.alpha;
    this.uPropNight.value = engine.timeOfDay === 'night' ? 0.74 : engine.timeOfDay === 'dawn' ? 0.92 : 1.0;
    let shadowsUsed = 0;
    const minX = viewCenterX - viewW * 0.65;
    const maxX = viewCenterX + viewW * 0.65;
    let used = 0;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (p.destroyed) continue;
      const px = p.falling ? p.fallX : p.x;
      if (px + p.height < minX || px - p.height > maxX) continue;
      const tex = this.getOrCreatePropTexture(biomeId, p.id);
      if (!tex) continue;
      const img = tex.image as HTMLImageElement;
      const aspect = (img.naturalWidth || 1) / Math.max(1, img.naturalHeight || 1);
      const drawH = p.height;
      const drawW = drawH * aspect;
      const py = p.falling ? p.fallY : (p.ceiling ? p.y - 4 : p.y + 5);
      const tilt = propSwayAngle(p, engine.wind, t);

      const { mesh, glow } = this.ensurePropSlot(used++);
      const mat = mesh.material as MeshBasicNodeMaterial;
      const mapNode = mat.userData.map as { value: Texture };
      if (mapNode.value !== tex) mapNode.value = tex;
      (mat.userData.uAlpha as UniformNode<'float'>).value = p.falling ? Math.max(0, p.fallAlpha) : 1;
      (mat.userData.uCeiling as UniformNode<'float'>).value = p.ceiling ? 1 : 0;
      mesh.visible = true;
      if (!p.falling) {
        const shadow = this.ensurePropShadow(shadowsUsed++);
        const rx = p.ceiling ? p.halfFootprint * 1.5 : p.halfFootprint * 1.3 + 4;
        const ry = p.ceiling ? 4 : 3 + p.height * 0.045;
        shadow.visible = true;
        shadow.position.set(p.x, -(p.y + 2), 0);
        shadow.scale.set(rx * 2, ry * 2, 1);
      }
      // Anchor at base/ceiling with rotation pivot
      const cy = p.ceiling ? py + drawH * 0.5 : py - drawH * 0.5;
      const offX = Math.sin(tilt) * (p.ceiling ? -drawH * 0.5 : drawH * 0.5);
      mesh.position.set(px + offX, -cy, 0);
      mesh.rotation.z = -tilt;
      mesh.scale.set(p.flipX ? -drawW : drawW, drawH, 1);

      if (!p.falling && p.emissiveColor && p.emissiveRadius) {
        const flicker = 0.72 + Math.sin(t * 5.2 + p.phase * 3) * 0.18;
        const gMat = glow.material as MeshBasicNodeMaterial;
        (gMat.userData.uColor as UniformNode<'color'>).value.set(p.emissiveColor);
        (gMat.userData.uAlpha as UniformNode<'float'>).value = (engine.timeOfDay === 'night' ? 0.65 : 0.36) * flicker;
        const ly = p.ceiling ? py + drawH * (p.emissiveHeightRatio ?? 0.5) : py - drawH * (p.emissiveHeightRatio ?? 0.6);
        const rad = p.emissiveRadius * 0.7;
        glow.visible = true;
        glow.position.set(px + offX * 0.8, -ly, 1);
        glow.scale.set(rad, rad, 1);
      } else {
        glow.visible = false;
      }
    }
    for (let i = used; i < this.propPool.length; i++) {
      this.propPool[i].visible = false;
      this.propGlowPool[i].visible = false;
    }
    for (let i = shadowsUsed; i < this.propShadowPool.length; i++) {
      this.propShadowPool[i].visible = false;
    }
  }

  dispose(): void {
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as MeshBasicNodeMaterial).dispose();
    this.farMesh.geometry.dispose();
    (this.farMesh.material as MeshBasicNodeMaterial).dispose();
    this.midMesh.geometry.dispose();
    (this.midMesh.material as MeshBasicNodeMaterial).dispose();
    this.fgMesh.geometry.dispose();
    (this.fgMesh.material as MeshBasicNodeMaterial).dispose();
    this.propGeo.dispose();
    for (const m of this.propPool) (m.material as MeshBasicNodeMaterial).dispose();
    for (const g of this.propGlowPool) (g.material as MeshBasicNodeMaterial).dispose();
    this.propShadowMat.dispose();
    for (const t of this.propTextures.values()) t.dispose();
    this.propTextures.clear();
    this.panoramaTex?.dispose();
    this.blankTex.dispose();
  }
}
