import {
  Box2,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  NearestFilter,
  type Node,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  type TextureNode,
  UnsignedByteType,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  clamp,
  cos,
  dot,
  float,
  floor,
  Fn,
  fract,
  Loop,
  max,
  mix,
  normalize,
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
import { getBiomeById } from '../../data/biomes';
import {
  type DirtyRect,
  TERRAIN_AIR,
  type TerrainMask,
} from '../../engine/TerrainMask';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import { assetLoader } from '../AssetLoader';
import type { BiomeGpuConfig } from './BiomeAtmosphere';
import { MAX_GPU_LIGHTS, type GpuLightManager } from './LightManager';

const DMG_SCALE = 4;
const DMG_W = Math.ceil(WORLD_WIDTH / DMG_SCALE);
const DMG_H = Math.ceil(WORLD_HEIGHT / DMG_SCALE);

/** World pixels per texel of the coarse occlusion map used by the god-ray post pass. */
const OCC_SCALE = 8;
const OCC_W = Math.ceil(WORLD_WIDTH / OCC_SCALE);
const OCC_H = Math.ceil(WORLD_HEIGHT / OCC_SCALE);

/** Staging texture side for a dirty rect: next power of two, at least 64 texels. */
function stagingSize(n: number): number {
  let size = 64;
  while (size < n) size *= 2;
  return Math.min(size, Math.max(WORLD_WIDTH, WORLD_HEIGHT));
}

interface HotCrater {
  x: number;
  y: number;
  r: number;
  heat: number;
}

function makeFallbackSolidTex(hex: string): DataTexture {
  const c = new Color(hex);
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ]);
  const tex = new DataTexture(data, 1, 1, RGBAFormat, UnsignedByteType);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeBiomeTextureFromImage(img: HTMLImageElement, repeatY = true): Texture {
  const tex = new Texture(img);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = repeatY ? RepeatWrapping : ClampToEdgeWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 2.5D SDF Destructible Terrain GPU Layer (TSL -> WGSL / GLSL):
 * - Uploads the exact 2400×1100 R8 collision mask via DirtyRect partial updates (zero CPU full rebuild!).
 * - Samples native 512×512 WebP biome textures directly in GPU with multi-scale world UV breakup.
 * - Material-aware PBR lighting for earth, indestructible rock, soft, hard stone, specular faceted ice & planked wood.
 * - Smooth analytical inner & outer silhouette AA, sculpted 2.5D front cut bevel, recessed excavated backwall
 *   with front-lip cast shadow, fracture cracks, cooling HDR incandescent crater rim, wet rain sheen,
 *   and raymarched terrain-occluded multi-light illumination!
 */
export class TerrainGpuLayer {
  readonly mesh: Mesh;
  readonly maskTexture: DataTexture;
  readonly damageTexture: DataTexture;
  /**
   * Solid coverage per 8x8 block, filtered linearly. The god rays march across the screen six
   * times per pixel: on the full 2.6 MB mask every step missed the cache; this 41 kB map stays in
   * it and its bilinear edge gives the shafts a soft penumbra.
   */
  readonly occlusionTexture: DataTexture;
  private readonly occlusionBytes: Uint8Array;
  private occlusionDirty = true;

  private readonly maskBytes: Uint8Array;
  private readonly damageBytes: Uint8Array; // RGBA: R=scorch, G=heat, B=cracks, A=originalSilhouette
  private readonly pendingRects: DirtyRect[] = [];
  private maskFullUploadNeeded = true;
  private damageDirty = true;
  private scratchUploadBytes = new Uint8Array(0);
  private scratchUploadTex: DataTexture | null = null;
  private readonly copySrcBox = new Box2();
  private readonly copyDstPos = new Vector2();
  private readonly hotCraters: HotCrater[] = [];

  private currentBiome: BiomeId = 'kanto_meadow';
  private loadedImgMask = 0;

  // Native 512x512 biome textures (swapped in seamlessly once WebP decodes)
  private soilTex: Texture;
  private rockTex: Texture;
  private softTex: Texture;
  private hardTex: Texture;
  private crustTex: Texture;
  private readonly ownedTextures: Texture[] = [];

  // TSL texture nodes & uniforms
  private readonly uSoilTexNode: TextureNode;
  private readonly uRockTexNode: TextureNode;
  private readonly uSoftTexNode: TextureNode;
  private readonly uHardTexNode: TextureNode;
  private readonly uCrustTexNode: TextureNode;

  private readonly uSunDir = uniform(new Vector3(-0.56, 0.68, 0.48));
  private readonly uSunColor = uniform(new Color(0xfff1c9));
  private readonly uBounceColor = uniform(new Color(0x366e2d));
  private readonly uBackwallColor = uniform(new Color(0x2a1f18));
  private readonly uScorchColor = uniform(new Color(0x1f1410));
  private readonly uAuroraTint = uniform(new Color(0x5eead4));
  private readonly uAuroraStrength = uniform(0.0);
  private readonly uAmbientMin = uniform(0.26);
  private readonly uWetness = uniform(0.0);
  private readonly uTime = uniform(0.0);
  private readonly uSeedPhase = uniform(0.0);
  private readonly uShadowSteps = uniform(4.0);
  private readonly uWaterLevel = uniform(980.0);
  private readonly uHeatColor = uniform(new Color(0xff6b1a));

  constructor(lights: GpuLightManager) {
    this.maskBytes = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    this.maskTexture = new DataTexture(this.maskBytes, WORLD_WIDTH, WORLD_HEIGHT, RedFormat, UnsignedByteType);
    this.maskTexture.minFilter = NearestFilter;
    this.maskTexture.magFilter = NearestFilter;
    this.maskTexture.wrapS = ClampToEdgeWrapping;
    this.maskTexture.wrapT = ClampToEdgeWrapping;
    this.maskTexture.flipY = false;
    this.maskTexture.needsUpdate = true;

    this.occlusionBytes = new Uint8Array(OCC_W * OCC_H);
    this.occlusionTexture = new DataTexture(this.occlusionBytes, OCC_W, OCC_H, RedFormat, UnsignedByteType);
    this.occlusionTexture.minFilter = LinearFilter;
    this.occlusionTexture.magFilter = LinearFilter;
    this.occlusionTexture.wrapS = ClampToEdgeWrapping;
    this.occlusionTexture.wrapT = ClampToEdgeWrapping;
    this.occlusionTexture.flipY = false;
    this.occlusionTexture.needsUpdate = true;

    this.damageBytes = new Uint8Array(DMG_W * DMG_H * 4);
    this.damageTexture = new DataTexture(this.damageBytes, DMG_W, DMG_H, RGBAFormat, UnsignedByteType);
    this.damageTexture.minFilter = LinearFilter;
    this.damageTexture.magFilter = LinearFilter;
    this.damageTexture.wrapS = ClampToEdgeWrapping;
    this.damageTexture.wrapT = ClampToEdgeWrapping;
    this.damageTexture.flipY = false;
    this.damageTexture.needsUpdate = true;

    this.soilTex = makeFallbackSolidTex('#8B5A2B');
    this.rockTex = makeFallbackSolidTex('#475569');
    this.softTex = makeFallbackSolidTex('#CBD5E1');
    this.hardTex = makeFallbackSolidTex('#334155');
    this.crustTex = makeFallbackSolidTex('#4ADE80');

    this.uSoilTexNode = texture(this.soilTex);
    this.uRockTexNode = texture(this.rockTex);
    this.uSoftTexNode = texture(this.softTex);
    this.uHardTexNode = texture(this.hardTex);
    this.uCrustTexNode = texture(this.crustTex);

    const maskNode = texture(this.maskTexture);
    const dmgNode = texture(this.damageTexture);

    const texel = vec2(1.0 / WORLD_WIDTH, 1.0 / WORLD_HEIGHT);
    const worldSize = vec2(WORLD_WIDTH, WORLD_HEIGHT);

    // Helper: solid (0 or 1) at pixel offset from world UV
    const solidAt = (pUv: Node<'vec2'>, ox: number, oy: number) => {
      const sampleUv = clamp(pUv.add(vec2(ox, oy).mul(texel)), vec2(0.0), vec2(1.0));
      const m = vec4(maskNode.sample(sampleUv)).r;
      return smoothstep(0.02, 0.06, m);
    };

    const terrainFrag = Fn(() => {
      // PlaneGeometry UV has y=0 at bottom, y=1 at top; flip Y so y=0 is top of world (matching TerrainMask)
      const baseUv = uv();
      const wUv = vec2(baseUv.x, float(1.0).sub(baseUv.y));
      const wPos = wUv.mul(worldSize);

      const rawMat = maskNode.sample(wUv).r;
      // Exact integer material 0..6 (stored as mat * 36 / 255)
      const matId = floor(rawMat.mul(255.0 / 36.0).add(0.5));
      const isSolid = smoothstep(0.5, 0.6, matId);

      // Smooth 3x3 analytical silhouette coverage (1.0 guaranteed solid interior; soft AA on outer & inner cuts!)
      const sL = solidAt(wUv, -1, 0);
      const sR = solidAt(wUv, 1, 0);
      const sU = solidAt(wUv, 0, -1);
      const sD = solidAt(wUv, 0, 1);
      const sUL = solidAt(wUv, -1, -1);
      const sUR = solidAt(wUv, 1, -1);
      const sDL = solidAt(wUv, -1, 1);
      const sDR = solidAt(wUv, 1, 1);
      const neigh = sL.add(sR).add(sU).add(sD).mul(0.16).add(sUL.add(sUR).add(sDL).add(sDR).mul(0.09));
      const solidCoverage = max(isSolid, clamp(neigh.mul(1.15).sub(0.32), float(0.0), float(1.0)));

      // Sample damage & backwall texture
      const dmg = dmgNode.sample(wUv);
      const scorch = dmg.r;
      const thermalHeat = dmg.g;
      const crackMask = dmg.b;
      const origTerrain = dmg.a;

      // Excavated 2.5D backwall where terrain originally existed and was blasted away!
      const isBackwall = origTerrain.mul(float(1.0).sub(solidCoverage));

      // Multi-scale world UV warp (zero visible tiling on native 512x512 textures!)
      const warpX = sin(wPos.y.mul(0.0085).add(this.uSeedPhase)).mul(26.0)
        .add(sin(wPos.y.mul(0.021)).mul(6.0));
      const warpY = sin(wPos.x.mul(0.0092).sub(this.uSeedPhase)).mul(22.0)
        .add(cos(wPos.x.mul(0.024).add(this.uSeedPhase)).mul(6.0));
      const soilUv = fract(wPos.add(vec2(warpX, warpY)).div(512.0));
      const tileUv = fract(wPos.div(512.0));

      const soilCol = vec4(this.uSoilTexNode.sample(soilUv)).rgb;
      const rockCol = vec4(this.uRockTexNode.sample(tileUv)).rgb;
      const softCol = vec4(this.uSoftTexNode.sample(tileUv)).rgb;
      const hardCol = vec4(this.uHardTexNode.sample(tileUv)).rgb;

      // Procedural PBR Ice (crystalline facets + subsurface cyan + specular glints)
      const facetA = sin(wPos.x.mul(0.072).add(wPos.y.mul(0.11)))
        .mul(cos(wPos.x.mul(0.048).sub(wPos.y.mul(0.088))));
      const iceGlint = smoothstep(0.68, 0.94, facetA);
      const iceCol = mix(vec3(0.32, 0.72, 0.94), vec3(0.86, 0.97, 1.0), clamp(facetA.mul(0.45).add(0.5), 0.0, 1.0))
        .add(vec3(0.28, 0.34, 0.4).mul(iceGlint));

      // Procedural PBR Wood (layered planks, organic grain fibers, iron rivets)
      const plankRow = floor(wPos.y.div(10.0));
      const woodGrain = sin(wPos.x.mul(0.13).add(sin(wPos.y.mul(0.36)).mul(1.8))).mul(0.5)
        .add(sin(wPos.x.mul(0.04).add(plankRow.mul(2.1))).mul(0.5));
      const plankSeam = smoothstep(0.84, 0.96, fract(wPos.y.div(10.0)));
      const verticalJoint = smoothstep(0.95, 0.99, fract(wPos.x.add(plankRow.mul(24.0)).div(52.0)));
      const woodBase = mix(vec3(0.46, 0.28, 0.14), vec3(0.68, 0.44, 0.22), woodGrain.mul(0.5).add(0.5));
      const woodCol = woodBase.mul(float(1.0).sub(max(plankSeam, verticalJoint).mul(0.45)));

      // Material weights (one-hot smooth selection from matId)
      const isEarth = smoothstep(0.5, 0.6, matId).mul(float(1.0).sub(smoothstep(1.5, 1.6, matId)));
      const isRock = smoothstep(1.5, 1.6, matId).mul(float(1.0).sub(smoothstep(2.5, 2.6, matId)));
      const isSoft = smoothstep(2.5, 2.6, matId).mul(float(1.0).sub(smoothstep(3.5, 3.6, matId)));
      const isHard = smoothstep(3.5, 3.6, matId).mul(float(1.0).sub(smoothstep(4.5, 4.6, matId)));
      const isIce = smoothstep(4.5, 4.6, matId).mul(float(1.0).sub(smoothstep(5.5, 5.6, matId)));
      const isWood = smoothstep(5.5, 5.6, matId);

      // Top crust detection for Earth: measure real distance from open air above (0..22 px)
      const air2 = float(1.0).sub(solidAt(wUv, 0, -2));
      const air6 = float(1.0).sub(solidAt(wUv, 0, -6));
      const air11 = float(1.0).sub(solidAt(wUv, 0, -11));
      const air16 = float(1.0).sub(solidAt(wUv, 0, -16));
      const air22 = float(1.0).sub(solidAt(wUv, 0, -22));
      const crustPresence = clamp(air2.add(air6).add(air11).add(air16).add(air22).div(5.0), float(0.0), float(1.0));
      const inCrustBand = smoothstep(0.02, 0.22, crustPresence);
      // Map top edge (crustPresence=1) -> v=0.14, bottom fringe (crustPresence->0) -> v=0.92
      const crustV = clamp(float(0.95).sub(crustPresence.mul(0.82)), float(0.08), float(0.95));
      const crustSample = vec4(this.uCrustTexNode.sample(vec2(fract(wPos.x.div(512.0)), crustV)));
      const crustBlend = isEarth.mul(inCrustBand).mul(smoothstep(0.08, 0.55, crustSample.a)).mul(float(1.0).sub(scorch.mul(0.9)));

      let albedo: Node<'vec3'> = soilCol.mul(isEarth)
        .add(rockCol.mul(isRock))
        .add(softCol.mul(isSoft))
        .add(hardCol.mul(isHard))
        .add(iceCol.mul(isIce))
        .add(woodCol.mul(isWood));
      // Fallback fill for soft AA fringe pixels whose own center texel is air
      const fallbackAl = mix(soilCol, rockCol, 0.35);
      albedo = mix(fallbackAl, albedo, isSolid);
      albedo = mix(albedo, crustSample.rgb, crustBlend);

      // Material roughness & specularity (Ice/Rock/Hard glossy; Soft/Earth/Wood matte)
      const baseRoughness = float(0.84).mul(isEarth)
        .add(float(0.52).mul(isRock))
        .add(float(0.92).mul(isSoft))
        .add(float(0.60).mul(isHard))
        .add(float(0.14).mul(isIce))
        .add(float(0.76).mul(isWood))
        .add(float(0.8).mul(float(1.0).sub(isSolid)));
      const roughness = clamp(baseRoughness.sub(this.uWetness.mul(0.34)), 0.08, 0.96);

      // Wet rain darkening on porous surfaces
      albedo = albedo.mul(float(1.0).sub(this.uWetness.mul(0.16).mul(float(1.0).sub(isIce))));

      // 2.5D Sculpted SDF Bevel & Directional Exposure (inner & outer cuts!)
      const expUp = float(1.0).sub(solidAt(wUv, -2, -4)).mul(0.38)
        .add(float(1.0).sub(solidAt(wUv, -5, -10)).mul(0.32))
        .add(float(1.0).sub(solidAt(wUv, -10, -20)).mul(0.20))
        .add(float(1.0).sub(solidAt(wUv, -16, -32)).mul(0.10));
      const expDown = float(1.0).sub(solidAt(wUv, 2, 4)).mul(0.38)
        .add(float(1.0).sub(solidAt(wUv, 5, 10)).mul(0.32))
        .add(float(1.0).sub(solidAt(wUv, 10, 20)).mul(0.20))
        .add(float(1.0).sub(solidAt(wUv, 16, 32)).mul(0.10));
      const expLeft = float(1.0).sub(solidAt(wUv, -4, 0)).mul(0.45)
        .add(float(1.0).sub(solidAt(wUv, -11, 0)).mul(0.35))
        .add(float(1.0).sub(solidAt(wUv, -22, 0)).mul(0.20));
      const expRight = float(1.0).sub(solidAt(wUv, 4, 0)).mul(0.45)
        .add(float(1.0).sub(solidAt(wUv, 11, 0)).mul(0.35))
        .add(float(1.0).sub(solidAt(wUv, 22, 0)).mul(0.20));

      // Micro-grain normal bump from albedo luminance
      const lum = dot(albedo, vec3(0.299, 0.587, 0.114));
      const grainX = sin(wPos.x.mul(0.22).add(wPos.y.mul(0.08))).mul(0.12).mul(lum.add(0.2));
      const grainY = cos(wPos.y.mul(0.22).sub(wPos.x.mul(0.07))).mul(0.12).mul(lum.add(0.2));
      const bevelN = normalize(vec3(
        expRight.sub(expLeft).mul(2.1).add(grainX),
        expUp.sub(expDown).mul(2.1).add(grainY),
        float(0.85),
      ).add(vec3(0.0001)));

      // Cavern Ambient Occlusion (enclosed solid deep inside or under ceilings)
      const openSky = clamp(expUp.add(expLeft.mul(0.35)).add(expRight.mul(0.35)), 0.0, 1.0);
      const rimEdge = clamp(expUp.add(expDown).add(expLeft).add(expRight), 0.0, 1.0);
      const ao = mix(0.58, 1.0, clamp(openSky.mul(0.8).add(0.2), 0.0, 1.0));

      // Directional sunlight shadow raymarch (short 4-6 step 2D check toward sun!)
      const sunStep = vec2(this.uSunDir.x, this.uSunDir.y.negate()).mul(14.0).mul(texel);
      const sunShadow = float(1.0).toVar();
      Loop({ start: 1, end: 5, type: 'int', condition: '<=' }, ({ i }) => {
        const fi = float(i);
        const sUv = clamp(wUv.add(sunStep.mul(fi)), vec2(0.0), vec2(1.0));
        const occ = smoothstep(0.02, 0.06, maskNode.sample(sUv).r);
        // Only occlude surfaces that aren't deeply buried (i.e. near exposed cliff/cavern openings)
        sunShadow.mulAssign(mix(float(1.0), float(0.82), occ.mul(rimEdge)));
      });

      // Key diffuse + Blinn-Phong specular (NaN-safe!)
      const sunN = normalize(vec3(this.uSunDir.x, this.uSunDir.y, this.uSunDir.z).add(vec3(0.0001)));
      const ndl = max(float(0.0), dot(bevelN, sunN));
      const halfVec = normalize(sunN.add(vec3(0.0, 0.0, 1.0)).add(vec3(0.0001)));
      const specPow = mix(float(42.0), float(6.0), roughness);
      const spec = pow(max(float(0.0001), dot(bevelN, halfVec)), specPow).mul(float(1.0).sub(roughness).mul(0.65));

      // Apply fracture cracks & blast scorch
      const crackDark = float(1.0).sub(crackMask.mul(0.58));
      const scorchedAl = mix(albedo, this.uScorchColor, scorch.mul(0.74)).mul(crackDark);

      // Base lit color (HDR linear — never prematurely clamped to 1.0!)
      const ambientTerm = vec3(this.uAmbientMin).add(this.uBounceColor.mul(0.18));
      const directTerm = this.uSunColor.mul(ndl.mul(0.72).add(expUp.mul(0.32))).mul(sunShadow);
      let lit: Node<'vec3'> = scorchedAl.mul(ambientTerm.add(directTerm)).mul(ao);
      lit = lit.add(this.uSunColor.mul(spec).mul(sunShadow).mul(float(1.0).add(isIce.mul(0.85))));

      // Underside cool bounce + Seafoam aurora reflection on ice
      lit = lit.add(this.uBounceColor.mul(expDown.mul(expDown).mul(0.42)));
      const auroraReflect = this.uAuroraTint.mul(this.uAuroraStrength).mul(isIce.mul(0.55).add(expUp.mul(0.18)))
        .mul(float(0.75).add(sin(wPos.x.mul(0.008).add(this.uTime.mul(0.7))).mul(0.25)));
      lit = lit.add(auroraReflect);

      // Storm lightning flash illumination on exposed terrain faces
      lit = lit.add(vec3(0.75, 0.88, 1.0).mul(lights.uLightningFlash).mul(expUp.mul(0.55).add(0.12)));

      // Multi-light occluded dynamic illumination (explosions, projectiles, zones, emissive props!)
      const dynAccum = vec3(0.0).toVar();
      Loop({ start: 0, end: MAX_GPU_LIGHTS, type: 'int', condition: '<' }, ({ i }) => {
        const lPos = lights.uLightPos.element(i) as unknown as Node<'vec4'>;
        const lCol = lights.uLightCol.element(i) as unknown as Node<'vec4'>;
        const lIntensity = lPos.w;
        const delta = vec2(lPos.x.sub(wPos.x), lPos.y.sub(wPos.y));
        const dist = max(float(1.0), delta.length());
        const atten = clamp(float(1.0).sub(dist.div(max(float(1.0), lPos.z))), float(0.0), float(1.0));
        const falloff = atten.mul(atten).mul(lIntensity);
        // 3-step 2D raymarch occlusion toward the light so mountains block explosion & lantern bleed!
        const dirToLight = delta.div(dist);
        const occ1 = smoothstep(0.02, 0.06, vec4(maskNode.sample(clamp(wUv.add(dirToLight.mul(dist.mul(0.28)).mul(texel)), vec2(0.0), vec2(1.0)))).r);
        const occ2 = smoothstep(0.02, 0.06, vec4(maskNode.sample(clamp(wUv.add(dirToLight.mul(dist.mul(0.56)).mul(texel)), vec2(0.0), vec2(1.0)))).r);
        const occ3 = smoothstep(0.02, 0.06, vec4(maskNode.sample(clamp(wUv.add(dirToLight.mul(dist.mul(0.82)).mul(texel)), vec2(0.0), vec2(1.0)))).r);
        const blocked = clamp(occ1.add(occ2).add(occ3).mul(0.38), float(0.0), float(0.92));
        // Allow facing exposed rims near the light to catch full brilliance while deeply shadowed faces dim
        const visibility = float(1.0).sub(blocked.mul(float(1.0).sub(rimEdge.mul(0.45))));
        const lDir3 = normalize(vec3(dirToLight.x, dirToLight.y.negate(), float(0.45)).add(vec3(0.0001)));
        const lDiff = max(float(0.18), dot(bevelN, lDir3));
        const lHalf = normalize(lDir3.add(vec3(0.0, 0.0, 1.0)).add(vec3(0.0001)));
        const lSpec = pow(max(float(0.0001), dot(bevelN, lHalf)), float(18.0)).mul(float(1.0).sub(roughness).mul(0.55));
        dynAccum.addAssign(lCol.rgb.mul(falloff).mul(visibility).mul(scorchedAl.mul(lDiff).add(vec3(lSpec))));
      });
      lit = lit.add(dynAccum);

      // Subtle dark illustrated ink seal on outer/inner silhouette edge (preserves PokéWorms graphic identity!)
      const edgeRim = smoothstep(0.15, 0.55, float(1.0).sub(neigh)).mul(isSolid);
      lit = mix(lit, lit.mul(0.28), edgeRim.mul(0.75));

      // HDR Incandescent cooling thermal rim on freshly carved craters (exceeds 1.05 -> selective HDR bloom!)
      const rimGlowMask = thermalHeat.mul(smoothstep(0.04, 0.42, rimEdge.add(crackMask.mul(0.65))));
      const emberFlicker = float(0.82).add(sin(this.uTime.mul(14.0).add(wPos.x.mul(0.17)).add(wPos.y.mul(0.11))).mul(0.18));
      const hotEmber = mix(this.uHeatColor, vec3(1.85, 1.55, 0.72), smoothstep(0.45, 0.95, rimGlowMask))
        .mul(rimGlowMask.mul(2.1).mul(emberFlicker));
      lit = lit.add(hotEmber);

      // Underwater caustic tinting below waterLevel
      const belowWater = smoothstep(this.uWaterLevel.sub(2.0), this.uWaterLevel.add(24.0), wPos.y);
      const caustA = sin(wPos.x.mul(0.055).add(this.uTime.mul(2.3)).add(sin(wPos.y.mul(0.04).sub(this.uTime.mul(1.7))).mul(2.0)));
      const caustB = cos(wPos.x.mul(0.038).sub(this.uTime.mul(1.9)).add(wPos.y.mul(0.045)));
      const caustics = pow(max(0.0001, caustA.mul(caustB).mul(0.5).add(0.5)), 4.0);
      const submergedDepth = clamp(wPos.y.sub(this.uWaterLevel).div(180.0), 0.0, 1.0);
      lit = mix(
        lit,
        lit.mul(vec3(0.48, 0.76, 0.95)).add(vec3(0.22, 0.52, 0.68).mul(caustics).mul(float(1.0).sub(submergedDepth))),
        belowWater.mul(0.72),
      );

      // Excavated 2.5D backwall shading (recessed behind front face with drop shadow from carved front lip!)
      const lipShadow = solidAt(wUv, -8, -10).mul(0.55)
        .add(solidAt(wUv, -16, -20).mul(0.32))
        .add(solidAt(wUv, -4, -5).mul(0.28));
      const backwallCol = mix(this.uBackwallColor, soilCol.mul(0.22), 0.45)
        .mul(float(1.0).sub(clamp(lipShadow, float(0.0), float(0.78))))
        .add(dynAccum.mul(0.32));
      const backwallAlpha = isBackwall.mul(0.55);

      // Composite solid front face over recessed excavated backwall (solid interior is strictly alpha = 1.0!)
      const finalAlpha = max(solidCoverage, backwallAlpha);
      const finalRgb = mix(backwallCol, lit, smoothstep(0.05, 0.45, solidCoverage));

      return vec4(finalRgb, finalAlpha);
    });

    const terrainOut = terrainFrag().toVar();
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.colorNode = terrainOut.rgb;
    material.opacityNode = terrainOut.a;

    const geo = new PlaneGeometry(WORLD_WIDTH, WORLD_HEIGHT);
    this.mesh = new Mesh(geo, material);
    // Position quad so world (0,0) is top-left and (WORLD_WIDTH, WORLD_HEIGHT) is bottom-right
    this.mesh.position.set(WORLD_WIDTH * 0.5, -WORLD_HEIGHT * 0.5, 0);
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
  }

  /** Sync entire TerrainMask at match start / biome switch / full restore. */
  syncFullMask(mask: TerrainMask, biomeId: BiomeId, seed: number): void {
    this.currentBiome = biomeId;
    this.uSeedPhase.value = ((seed & 255) * Math.PI) / 128;
    const biome = getBiomeById(biomeId);
    this.uScorchColor.value.set(biome.scorchColor);
    this.loadedImgMask = 0;

    // Pack material IDs 0..6 as mat * 36 so NearestFilter recovers exact integer IDs
    const src = mask.data;
    const dst = this.maskBytes;
    for (let i = 0; i < src.length; i++) {
      dst[i] = src[i] * 36;
    }
    this.maskFullUploadNeeded = true;
    this.pendingRects.length = 0;
    this.rebuildOcclusion(src, 0, 0, OCC_W - 1, OCC_H - 1);

    // Bake initial intact silhouette into damageBytes.A for excavated 2.5D backwall, clear scorch/heat/cracks
    this.damageBytes.fill(0);
    this.hotCraters.length = 0;
    for (let dy = 0; dy < DMG_H; dy++) {
      const sy = Math.min(WORLD_HEIGHT - 1, dy * DMG_SCALE + 2);
      const sRow = sy * WORLD_WIDTH;
      const dRow = dy * DMG_W;
      for (let dx = 0; dx < DMG_W; dx++) {
        const sx = Math.min(WORLD_WIDTH - 1, dx * DMG_SCALE + 2);
        const solid = src[sRow + sx] !== TERRAIN_AIR ? 255 : 0;
        this.damageBytes[(dRow + dx) * 4 + 3] = solid;
      }
    }
    this.damageDirty = true;
    this.refreshBiomeTextures();
  }

  /** Record a DirtyRect partial terrain edit (crater, beam, dig, girder, chunk) — zero full rebuild! */
  syncDirtyRect(mask: TerrainMask, rect: DirtyRect, applyScorch: boolean): void {
    const x0 = Math.max(0, rect.minX | 0);
    const y0 = Math.max(0, rect.minY | 0);
    const x1 = Math.min(WORLD_WIDTH - 1, rect.maxX | 0);
    const y1 = Math.min(WORLD_HEIGHT - 1, rect.maxY | 0);
    if (x0 > x1 || y0 > y1) return;

    const src = mask.data;
    const dst = this.maskBytes;
    for (let y = y0; y <= y1; y++) {
      const row = y * WORLD_WIDTH;
      for (let x = x0; x <= x1; x++) {
        dst[row + x] = src[row + x] * 36;
      }
    }

    if (!this.maskFullUploadNeeded) {
      this.pendingRects.push({ minX: x0, minY: y0, maxX: x1, maxY: y1 });
    }
    this.rebuildOcclusion(
      src,
      Math.floor(x0 / OCC_SCALE), Math.floor(y0 / OCC_SCALE),
      Math.floor(x1 / OCC_SCALE), Math.floor(y1 / OCC_SCALE),
    );

    if (applyScorch) {
      const cx = (x0 + x1) * 0.5;
      const cy = (y0 + y1) * 0.5;
      const r = Math.max(16, Math.hypot(x1 - x0, y1 - y0) * 0.42);
      this.stampBlastDamage(cx, cy, r);
    }
  }

  /** Recomputes the solid coverage of the occlusion blocks in [ox0..ox1] x [oy0..oy1]. */
  private rebuildOcclusion(src: Uint8Array, ox0: number, oy0: number, ox1: number, oy1: number): void {
    const occ = this.occlusionBytes;
    for (let oy = oy0; oy <= oy1; oy++) {
      const wy0 = oy * OCC_SCALE;
      const wy1 = Math.min(WORLD_HEIGHT, wy0 + OCC_SCALE);
      for (let ox = ox0; ox <= ox1; ox++) {
        const wx0 = ox * OCC_SCALE;
        const wx1 = Math.min(WORLD_WIDTH, wx0 + OCC_SCALE);
        let solid = 0;
        for (let wy = wy0; wy < wy1; wy++) {
          const row = wy * WORLD_WIDTH;
          for (let wx = wx0; wx < wx1; wx++) {
            if (src[row + wx] !== TERRAIN_AIR) solid++;
          }
        }
        occ[oy * OCC_W + ox] = Math.round((solid * 255) / ((wy1 - wy0) * (wx1 - wx0)));
      }
    }
    this.occlusionDirty = true;
  }

  private stampBlastDamage(cx: number, cy: number, radius: number): void {
    const padR = radius + 24;
    const dx0 = Math.max(0, Math.floor((cx - padR) / DMG_SCALE));
    const dy0 = Math.max(0, Math.floor((cy - padR) / DMG_SCALE));
    const dx1 = Math.min(DMG_W - 1, Math.ceil((cx + padR) / DMG_SCALE));
    const dy1 = Math.min(DMG_H - 1, Math.ceil((cy + padR) / DMG_SCALE));

    for (let dy = dy0; dy <= dy1; dy++) {
      const wy = dy * DMG_SCALE + 2;
      const dRow = dy * DMG_W;
      for (let dx = dx0; dx <= dx1; dx++) {
        const wx = dx * DMG_SCALE + 2;
        const dist = Math.hypot(wx - cx, wy - cy);
        if (dist > padR) continue;
        const p = (dRow + dx) * 4;
        const falloff = Math.max(0, 1 - dist / padR);
        // R: permanent scorch
        const nextScorch = Math.min(255, Math.max(this.damageBytes[p], Math.round(falloff * 245)));
        this.damageBytes[p] = nextScorch;
        // G: incandescent cooling heat (strongest near crater lip!)
        const nextHeat = Math.min(255, Math.max(this.damageBytes[p + 1], Math.round(falloff * 255)));
        this.damageBytes[p + 1] = nextHeat;
        // B: procedural radial fracture cracks radiating from impact center
        const ang = Math.atan2(wy - cy, wx - cx);
        const crackWave = Math.abs(Math.sin(ang * 7.0 + cx * 0.07) * Math.cos(ang * 11.0 - cy * 0.05));
        if (crackWave < 0.14 && dist > radius * 0.45) {
          const crackStrength = Math.round((1 - crackWave / 0.14) * falloff * 240);
          this.damageBytes[p + 2] = Math.min(255, Math.max(this.damageBytes[p + 2], crackStrength));
        }
      }
    }
    this.hotCraters.push({ x: cx, y: cy, r: padR, heat: 1.0 });
    if (this.hotCraters.length > 16) this.hotCraters.shift();
    this.damageDirty = true;
  }

  /** Seamlessly bind full native 512×512 WebP biome textures as soon as they finish decoding. */
  refreshBiomeTextures(): void {
    if (this.loadedImgMask === 31) return;
    const imgs = assetLoader.getBiomeTerrainImages(this.currentBiome);
    const bind = (bit: number, img: HTMLImageElement | null, target: TextureNode, repeatY: boolean, slot: 'soil' | 'rock' | 'soft' | 'hard' | 'crust') => {
      if ((this.loadedImgMask & bit) || !img) return;
      const tex = makeBiomeTextureFromImage(img, repeatY);
      this.ownedTextures.push(tex);
      target.value = tex;
      if (slot === 'soil') this.soilTex = tex;
      else if (slot === 'rock') this.rockTex = tex;
      else if (slot === 'soft') this.softTex = tex;
      else if (slot === 'hard') this.hardTex = tex;
      else this.crustTex = tex;
      this.loadedImgMask |= bit;
    };
    bind(1, imgs.soil, this.uSoilTexNode, true, 'soil');
    bind(2, imgs.rock, this.uRockTexNode, true, 'rock');
    bind(4, imgs.soft, this.uSoftTexNode, true, 'soft');
    bind(8, imgs.hard, this.uHardTexNode, true, 'hard');
    bind(16, imgs.crust, this.uCrustTexNode, false, 'crust');
  }

  update(
    renderer: WebGPURenderer,
    config: BiomeGpuConfig,
    sunDir: Vector3,
    time: number,
    dt: number,
    waterLevel: number,
    wetness: number,
    shadowSamples: number,
  ): void {
    this.refreshBiomeTextures();

    this.uSunDir.value.copy(sunDir);
    this.uSunColor.value.copy(config.sunColor);
    this.uBounceColor.value.copy(config.bounceColor);
    this.uBackwallColor.value.copy(config.backwallColor);
    this.uAuroraStrength.value = config.auroraStrength;
    this.uAmbientMin.value = config.ambientMin;
    this.uWetness.value = wetness;
    this.uTime.value = time;
    this.uWaterLevel.value = waterLevel;
    this.uShadowSteps.value = shadowSamples;

    // Cool down hot incandescent crater rims smoothly over ~5 seconds
    if (dt > 0 && this.hotCraters.length > 0) {
      const coolStep = Math.max(1, Math.round(dt * 48));
      for (let i = this.hotCraters.length - 1; i >= 0; i--) {
        const hc = this.hotCraters[i];
        hc.heat -= dt * 0.22;
        const dx0 = Math.max(0, Math.floor((hc.x - hc.r) / DMG_SCALE));
        const dy0 = Math.max(0, Math.floor((hc.y - hc.r) / DMG_SCALE));
        const dx1 = Math.min(DMG_W - 1, Math.ceil((hc.x + hc.r) / DMG_SCALE));
        const dy1 = Math.min(DMG_H - 1, Math.ceil((hc.y + hc.r) / DMG_SCALE));
        let anyHot = false;
        for (let dy = dy0; dy <= dy1; dy++) {
          const dRow = dy * DMG_W;
          for (let dx = dx0; dx <= dx1; dx++) {
            const p = (dRow + dx) * 4 + 1;
            const cur = this.damageBytes[p];
            if (cur > 0) {
              const next = cur > coolStep ? cur - coolStep : 0;
              this.damageBytes[p] = next;
              if (next > 0) anyHot = true;
            }
          }
        }
        if (!anyHot || hc.heat <= 0) {
          this.hotCraters.splice(i, 1);
        }
      }
      this.damageDirty = true;
    }

    if (this.occlusionDirty) {
      this.occlusionTexture.needsUpdate = true;
      this.occlusionDirty = false;
    }

    if (this.damageDirty) {
      this.damageTexture.needsUpdate = true;
      this.damageDirty = false;
    }

    // Upload R8 mask: full upload once on match start, partial DirtyRect copies on craters!
    if (this.maskFullUploadNeeded) {
      this.maskTexture.needsUpdate = true;
      this.maskFullUploadNeeded = false;
      this.pendingRects.length = 0;
    } else if (this.pendingRects.length > 0) {
      if (this.pendingRects.length > 6) {
        // Coalesce burst edits into one full upload
        this.maskTexture.needsUpdate = true;
      } else {
        for (let i = 0; i < this.pendingRects.length; i++) {
          const r = this.pendingRects[i];
          const rw = r.maxX - r.minX + 1;
          const rh = r.maxY - r.minY + 1;
          // The staging texture grows in power-of-two steps and is reused: a crater of a new
          // size used to create (and drop) a GPU texture on every hit.
          const bw = stagingSize(rw);
          const bh = stagingSize(rh);
          let staging = this.scratchUploadTex;
          if (!staging || staging.image.width < bw || staging.image.height < bh) {
            const sw = Math.max(bw, staging?.image.width ?? 0);
            const sh = Math.max(bh, staging?.image.height ?? 0);
            staging?.dispose();
            this.scratchUploadBytes = new Uint8Array(sw * sh);
            staging = new DataTexture(this.scratchUploadBytes, sw, sh, RedFormat, UnsignedByteType);
            staging.minFilter = NearestFilter;
            staging.magFilter = NearestFilter;
            staging.flipY = false;
            this.scratchUploadTex = staging;
          }
          const stride = staging.image.width;
          const bytes = this.scratchUploadBytes;
          for (let row = 0; row < rh; row++) {
            const srcOff = (r.minY + row) * WORLD_WIDTH + r.minX;
            bytes.set(this.maskBytes.subarray(srcOff, srcOff + rw), row * stride);
          }
          try {
            staging.needsUpdate = true;
            this.copySrcBox.min.set(0, 0);
            this.copySrcBox.max.set(rw, rh);
            this.copyDstPos.set(r.minX, r.minY);
            renderer.copyTextureToTexture(staging, this.maskTexture, this.copySrcBox, this.copyDstPos);
          } catch {
            // Safe fallback if a driver rejects partial R8 copy
            this.maskTexture.needsUpdate = true;
            break;
          }
        }
      }
      this.pendingRects.length = 0;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.maskTexture.dispose();
    this.damageTexture.dispose();
    this.occlusionTexture.dispose();
    this.scratchUploadTex?.dispose();
    this.soilTex.dispose();
    this.rockTex.dispose();
    this.softTex.dispose();
    this.hardTex.dispose();
    this.crustTex.dispose();
    for (const tex of this.ownedTextures) tex.dispose();
    this.ownedTextures.length = 0;
  }
}
