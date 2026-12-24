import {
  AdditiveBlending,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DoubleSide,
  FloatType,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  NearestFilter,
  type Node,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  type TextureNode,
  type UniformNode,
  UnsignedByteType,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {
  clamp,
  dot,
  float,
  floor,
  Fn,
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
import { getSkinById, type PokemonSkinId } from '../../data/pokemonSkins';
import { TYPE_META } from '../../data/typeChart';
import { getWeaponById } from '../../data/weapons';
import type { GameEngine } from '../../engine/GameEngine';
import type { SurfaceZoneEntity } from '../../engine/types';
import { drawSurfaceZone } from '../canvas/worldDrawing';
import { assetLoader, type CrateSpriteId, type ProjectileSpriteId, type SurfaceZoneSpriteId } from '../AssetLoader';
import { finishedObject } from '../spriteFinish';
import { spriteLoader } from '../SpriteLoader';
import { articulate, characterMotion, RIG_CELLS, RIG_ROW } from '../characterRig';
import { characterNormals } from '../gl/characterNormals';
import { getPokemonVisualProfile, MATERIAL_PARAMS } from '../pokemonProfiles';
import { computeProceduralPose } from '../wormAnimation';
import { wormBodySize, type WormDrawOptions } from '../WormRenderer';
import type { BiomeGpuConfig } from './BiomeAtmosphere';
import { MAX_GPU_LIGHTS, type GpuLightManager } from './LightManager';

const FOOT_LINE: Partial<Record<PokemonSkinId, number>> = {
  ludicoworm: 105 / 128,
  gloomworm: 120 / 128,
};

interface SkinGpuMaps {
  paint: Texture;
  normals: DataTexture;
  size: number;
}

interface WormGpuSlot {
  mesh: Mesh;
  shadowMesh: Mesh;
  auraMesh: Mesh;
  latticeBytes: Float32Array;
  latticeTex: DataTexture;
  points: Float32Array;
  uPaint: TextureNode;
  uNormals: TextureNode;
  uWorldPos: UniformNode<'vec2'>;
  uFacing: UniformNode<'float'>;
  uSinCos: UniformNode<'vec2'>;
  uRimColor: UniformNode<'color'>;
  uEmissiveColor: UniformNode<'color'>;
  uMaterialProps: UniformNode<'vec3'>; // (shininess, specStrength, rimStrength)
  uEmissiveCharge: UniformNode<'vec3'>; // (emissiveStrength, chargePower, hurtFlash)
  uEvolved: UniformNode<'float'>;
  uAlpha: UniformNode<'float'>;
  uAuraColor: UniformNode<'color'>;
  uAuraAlpha: UniformNode<'float'>;
}

function makeDummyTex(): DataTexture {
  const tex = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeNormalDummyTex(): DataTexture {
  const tex = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, RGBAFormat, UnsignedByteType);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Unified 2.5D GPU Actor Layer (Z = +4 world props/zones/crates/chunks, Z = +10 TSL characters, Z = +16 projectiles):
 * - Renders Poké-Worms directly in the WebGPU/WebGL2 HDR scene with ONE TSL pass doing:
 *   1) Archetype rig lattice deformation (zero WebGL2 -> 2D readbacks!)
 *   2) Material-aware normal maps (metal/crystal/flame/fur/shell/spectral/electric/organic)
 *   3) Multi-light HDR illumination from all 8 dynamic lights + key sun + biome ground bounce
 *   4) Per-Pokémon HDR emissive rims, charge buildup glow, and hurt flashes (no 8-bit clamping!)
 * - Renders surface zones, crates, tombstones, falling chunks, and HDR glowing projectiles in Z-depth order!
 */
/**
 * Zones that sit on the ground (fire, cursed flames, bushes, puddles) are painted with the same
 * Canvas art as the 2D path — flames sliced along the real terrain profile, shrubs rooted with
 * contact shadow and dressing, puddles lying on the slope — then uploaded as a texture. A single
 * flat billboard read as a sticker pasted over the map.
 */
interface ZoneBake {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: CanvasTexture;
  drawnAt: number;
}

const ZONE_BAKE_SCALE = 1.5;
const ZONE_BAKE_INTERVAL = 1 / 30;
const BAKED_ZONE_KINDS: ReadonlySet<SurfaceZoneEntity['kind']> = new Set([
  'fire', 'cursed', 'bush', 'water', 'ice', 'toxic', 'mud',
]);

export class ActorGpuLayer {
  readonly midGroup = new Group();       // Z = +4 (zones, tombstones, crates, falling chunks)
  readonly characterGroup = new Group(); // Z = +10 (TSL multi-lit Poké-Worms)
  readonly projectileGroup = new Group();// Z = +16 (projectiles with HDR emissive cores)

  private readonly quadGeo = new PlaneGeometry(1, 1);
  private readonly dummyTex = makeDummyTex();
  private readonly dummyNormTex = makeNormalDummyTex();

  private readonly skinMaps = new Map<string, SkinGpuMaps>();
  private readonly spriteTextures = new Map<string, Texture>();
  private readonly wormSlots: WormGpuSlot[] = [];
  private readonly midSlots: Mesh[] = [];
  /** Ground-bound zones painted by the shared Canvas zone art, one small texture per zone. */
  private readonly zoneBakes = new Map<string, ZoneBake>();
  private readonly liveZoneIds = new Set<string>();
  private warm = false;
  private readonly projSlots: Mesh[] = [];
  private readonly projGlowSlots: Mesh[] = [];

  // Shared lighting uniforms updated once per frame for all actors
  private readonly uSunDir = uniform(new Vector3(-0.56, 0.68, 0.48));
  private readonly uSunColor = uniform(new Color(0xfff1c9));
  private readonly uBounceColor = uniform(new Color(0x366e2d));
  private readonly uWetness = uniform(0.0);
  private readonly uTime = uniform(0.0);
  private readonly lights: GpuLightManager;

  // Reusable draw opts (zero per-frame allocations)
  private readonly wormOpts: WormDrawOptions = {
    x: 0, y: 0, facing: 1, aimAngle: 0, skinId: 'charizorm', animState: 'idle',
    walkCycle: 0, slopeAngle: 0, hp: 100, maxHp: 100, isCharging: false,
    airSpinAngle: 0, time: 0,
  };

  constructor(lights: GpuLightManager) {
    this.lights = lights;
    this.midGroup.position.z = 4;
    this.characterGroup.position.z = 10;
    this.projectileGroup.position.z = 16;
  }

  private getSkinMaps(skinId: PokemonSkinId, shiny: boolean): SkinGpuMaps | null {
    const key = `${skinId}:${shiny ? 1 : 0}`;
    const existing = this.skinMaps.get(key);
    if (existing) return existing;

    const sprite = (shiny ? spriteLoader.getShiny(skinId) : null) ?? spriteLoader.getSprite(skinId);
    if (!sprite || sprite.width === 0) return null;

    let paintTex: Texture;
    let normTex: DataTexture;
    const size = sprite instanceof HTMLCanvasElement ? sprite.width : (sprite.naturalWidth || 128);

    if (sprite instanceof HTMLCanvasElement) {
      const ctx = sprite.getContext('2d', { willReadFrequently: true });
      const pixels = ctx ? ctx.getImageData(0, 0, sprite.width, sprite.height).data : null;
      paintTex = new Texture(sprite);
      paintTex.colorSpace = SRGBColorSpace;
      paintTex.minFilter = LinearFilter;
      paintTex.magFilter = LinearFilter;
      paintTex.wrapS = ClampToEdgeWrapping;
      paintTex.wrapT = ClampToEdgeWrapping;
      paintTex.flipY = false;
      paintTex.needsUpdate = true;

      if (pixels) {
        const profile = getPokemonVisualProfile(skinId);
        const normBytes = characterNormals(pixels, sprite.width, profile.material);
        normTex = new DataTexture(normBytes, sprite.width, sprite.height, RGBAFormat, UnsignedByteType);
        normTex.minFilter = LinearFilter;
        normTex.magFilter = LinearFilter;
        normTex.wrapS = ClampToEdgeWrapping;
        normTex.wrapT = ClampToEdgeWrapping;
        normTex.flipY = false;
        normTex.needsUpdate = true;
      } else {
        normTex = makeNormalDummyTex();
      }
    } else {
      paintTex = new Texture(sprite);
      paintTex.colorSpace = SRGBColorSpace;
      paintTex.minFilter = LinearFilter;
      paintTex.magFilter = LinearFilter;
      paintTex.flipY = false;
      paintTex.needsUpdate = true;
      normTex = makeNormalDummyTex();
    }

    const entry: SkinGpuMaps = { paint: paintTex, normals: normTex, size };
    this.skinMaps.set(key, entry);
    return entry;
  }

  private ensureWormSlot(index: number): WormGpuSlot {
    while (this.wormSlots.length <= index) {
      const points = new Float32Array(RIG_ROW * RIG_ROW * 2);
      // Pack lattice (x, y) normalized to [0..1] in RGBA FloatType DataTexture for WGSL + WebGL2 compatibility
      const latticeBytes = new Float32Array(RIG_ROW * RIG_ROW * 4);
      const latticeTex = new DataTexture(latticeBytes, RIG_ROW, RIG_ROW, RGBAFormat, FloatType);
      latticeTex.minFilter = NearestFilter;
      latticeTex.magFilter = NearestFilter;
      latticeTex.wrapS = ClampToEdgeWrapping;
      latticeTex.wrapT = ClampToEdgeWrapping;
      latticeTex.flipY = false;
      latticeTex.needsUpdate = true;

      const uPaint = texture(this.dummyTex);
      const uNormals = texture(this.dummyNormTex);
      const latticeNode = texture(latticeTex);
      const uWorldPos = uniform(new Vector2(0, 0));
      const uFacing = uniform(1.0);
      const uSinCos = uniform(new Vector2(0, 1));
      const uRimColor = uniform(new Color(0xffffff));
      const uEmissiveColor = uniform(new Color(0xffaa33));
      const uMaterialProps = uniform(new Vector3(22, 0.25, 0.56));
      const uEmissiveCharge = uniform(new Vector3(0.3, 0.0, 0.0));
      const uEvolved = uniform(0.0);
      const uAlpha = uniform(1.0);

      const charFrag = Fn(() => {
        // Output UV in padded rig space (cells + 2 padding cells -> RIG_CELLS + 2)
        const fUv = uv();
        const padCells = float(RIG_CELLS + 2);
        const gx = fUv.x.mul(padCells);
        const gy = float(1.0).sub(fUv.y).mul(padCells);

        const col = floor(gx);
        const row = floor(gy);
        const fx = gx.sub(col);
        const fy = gy.sub(row);

        const invRow = float(1.0 / RIG_ROW);
        const sampleLat = (c: Node<'float'>, r: Node<'float'>) => {
          const lUv = clamp(vec2(c.add(0.5).mul(invRow), r.add(0.5).mul(invRow)), vec2(0.0), vec2(1.0));
          return vec4(latticeNode.sample(lUv)).xy;
        };

        const p00 = sampleLat(col, row);
        const p10 = sampleLat(col.add(1.0), row);
        const p01 = sampleLat(col, row.add(1.0));
        const p11 = sampleLat(col.add(1.0), row.add(1.0));
        const top = mix(p00, p10, fx);
        const bot = mix(p01, p11, fx);
        const srcUv = mix(top, bot, fy);

        const inside = smoothstep(0.0, 0.004, srcUv.x)
          .mul(smoothstep(1.0, 0.996, srcUv.x))
          .mul(smoothstep(0.0, 0.004, srcUv.y))
          .mul(smoothstep(1.0, 0.996, srcUv.y));

        const clampedUv = clamp(srcUv, vec2(0.001), vec2(0.999));
        const ink = vec4(uPaint.sample(clampedUv));
        const alpha = ink.a.mul(inside).mul(uAlpha);

        // Tangent normal transformed into world-facing orientation
        const rawN = vec4(uNormals.sample(clampedUv)).rgb.mul(2.0).sub(1.0);
        const nLocal = normalize(vec3(rawN.x.mul(uFacing), rawN.y.negate(), max(float(0.05), rawN.z)).add(vec3(0.0001)));

        // Preserve illustrated black ink linework while lighting pigmented areas vibrantly in linear HDR space
        const maxC = max(ink.r, max(ink.g, ink.b));
        const pigment = smoothstep(0.035, 0.14, maxC);

        const sunN = normalize(this.uSunDir.add(vec3(0.0001)));
        const diffuse = max(float(0.0), dot(nLocal, sunN));
        const halfV = normalize(sunN.add(vec3(0.0, 0.0, 1.0)).add(vec3(0.0001)));
        const shininess = uMaterialProps.x.add(this.uWetness.mul(16.0));
        const specStr = uMaterialProps.y.add(this.uWetness.mul(0.24));
        const rimStr = uMaterialProps.z;
        const spec = pow(max(float(0.0001), dot(nLocal, halfV)), shininess).mul(specStr).mul(0.55);

        const edge = clamp(float(1.0).sub(nLocal.z), float(0.0), float(1.0));
        const lower = max(float(0.0), nLocal.y.negate());
        // Tight Fresnel rim so silhouettes pop cleanly without washing out sprite interior saturation
        const fresnel = pow(max(float(0.0001), edge), float(3.4));

        // Key + subtle albedo-tinted bounce + crisp specular + focused material rim
        let lit: Node<'vec3'> = ink.rgb.mul(vec3(0.48, 0.50, 0.56).add(this.uSunColor.mul(float(0.26).add(diffuse.mul(0.68)))));
        lit = lit.add(this.uBounceColor.mul(lower.mul(0.14)).mul(ink.rgb.add(vec3(0.03))));
        lit = lit.add(this.uSunColor.mul(spec).mul(vec3(0.65).add(ink.rgb.mul(0.35))));
        lit = lit.add(uRimColor.mul(fresnel.mul(rimStr).mul(0.26)));

        // Multi-light dynamic HDR accumulation from all 8 GPU lights!
        const dyn = vec3(0.0).toVar();
        Loop({ start: 0, end: MAX_GPU_LIGHTS, type: 'int', condition: '<' }, ({ i }) => {
          const lPos = this.lights.uLightPos.element(i) as unknown as Node<'vec4'>;
          const lCol = this.lights.uLightCol.element(i) as unknown as Node<'vec4'>;
          const lInt = lPos.w;
          const delta = vec2(lPos.x.sub(uWorldPos.x), lPos.y.sub(uWorldPos.y));
          const dist = max(float(1.0), delta.length());
          const atten = clamp(float(1.0).sub(dist.div(max(float(1.0), lPos.z))), float(0.0), float(1.0));
          const fall = atten.mul(atten).mul(lInt);
          const lDir = normalize(vec3(delta.x.div(dist), delta.y.negate().div(dist), float(0.55)).add(vec3(0.0001)));
          const ndl = max(float(0.18), dot(nLocal, lDir));
          const lHalf = normalize(lDir.add(vec3(0.0, 0.0, 1.0)).add(vec3(0.0001)));
          const lSpec = pow(max(float(0.0001), dot(nLocal, lHalf)), float(18.0)).mul(specStr.mul(0.95));
          dyn.addAssign(lCol.rgb.mul(fall).mul(ink.rgb.mul(ndl.mul(1.15)).add(vec3(lSpec))));
        });
        lit = lit.add(dyn);

        // Per-Pokémon HDR emissive edge accent + charging glow + evolved golden shimmer + hurt flash
        const emissiveStr = uEmissiveCharge.x;
        const chargePow = uEmissiveCharge.y;
        const hurtFlash = uEmissiveCharge.z;
        const pulse = float(0.8).add(sin(this.uTime.mul(5.2)).mul(0.2));
        lit = lit.add(uEmissiveColor.mul(fresnel.mul(emissiveStr).mul(pulse).mul(0.75)));
        lit = lit.add(vec3(1.5, 1.1, 0.35).mul(chargePow.mul(chargePow).mul(float(0.15).add(fresnel.mul(1.35)))));
        lit = lit.add(vec3(1.6, 1.3, 0.32).mul(uEvolved.mul(fresnel.mul(0.95))));
        lit = mix(lit, vec3(2.0, 1.95, 1.85), hurtFlash.mul(0.72));

        const finalRgb = mix(ink.rgb.mul(0.92), lit, pigment);
        return vec4(finalRgb, alpha);
      });

      const charOut = charFrag().toVar();
      const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
      mat.colorNode = charOut.rgb;
      mat.opacityNode = charOut.a;
      const mesh = new Mesh(this.quadGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 15;
      mesh.frustumCulled = false;
      this.characterGroup.add(mesh);

      // Soft contact shadow quad directly under the worm
      const shadMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      shadMat.colorNode = vec3(0.03, 0.04, 0.14);
      shadMat.opacityNode = Fn(() => {
        const d = uv().sub(vec2(0.5)).length().mul(2.0);
        return pow(max(float(0.0001), float(1.0).sub(clamp(d, float(0.0), float(1.0)))), float(1.8)).mul(0.62);
      })();
      const shadowMesh = new Mesh(this.quadGeo, shadMat);
      shadowMesh.visible = false;
      shadowMesh.renderOrder = 13;
      shadowMesh.frustumCulled = false;
      shadowMesh.position.z = -0.5;
      this.characterGroup.add(shadowMesh);

      // HDR Aura / Signature glow behind evolved or high-emissive Pokémon
      const uAuraColor = uniform(new Color(0xfacc15));
      const uAuraAlpha = uniform(0.0);
      const auraMat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      auraMat.colorNode = uAuraColor.mul(1.65);
      auraMat.opacityNode = Fn(() => {
        const d = uv().sub(vec2(0.5)).length().mul(2.0);
        return pow(max(float(0.0001), float(1.0).sub(clamp(d, float(0.0), float(1.0)))), float(2.1)).mul(uAuraAlpha);
      })();
      const auraMesh = new Mesh(this.quadGeo, auraMat);
      auraMesh.visible = false;
      auraMesh.renderOrder = 14;
      auraMesh.frustumCulled = false;
      auraMesh.position.z = -0.25;
      this.characterGroup.add(auraMesh);

      this.wormSlots.push({
        mesh, shadowMesh, auraMesh,
        latticeBytes, latticeTex, points,
        uPaint, uNormals, uWorldPos, uFacing, uSinCos,
        uRimColor, uEmissiveColor, uMaterialProps, uEmissiveCharge, uEvolved, uAlpha,
        uAuraColor, uAuraAlpha,
      });
    }
    return this.wormSlots[index];
  }

  private getSpriteTex(key: string, img: HTMLImageElement | HTMLCanvasElement | null): Texture | null {
    if (!img) return null;
    if (img instanceof HTMLImageElement && img.naturalWidth <= 0) return null;
    const existing = this.spriteTextures.get(key);
    if (existing) return existing;
    const tex = new Texture(img);
    tex.colorSpace = SRGBColorSpace;
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.wrapS = ClampToEdgeWrapping;
    tex.wrapT = ClampToEdgeWrapping;
    tex.needsUpdate = true;
    this.spriteTextures.set(key, tex);
    return tex;
  }

  /** World rect a ground zone's Canvas art can cover: flames/shrub above, shadow and lip below. */
  private static zoneBakeRect(z: SurfaceZoneEntity): { x0: number; y0: number; w: number; h: number } {
    const halfW = z.radius * (z.kind === 'bush' ? 1.05 : 1.3) + 16;
    const up = z.kind === 'bush' ? z.radius * 1.25 + 24 : z.kind === 'fire' || z.kind === 'cursed' ? z.radius * 1.25 + 34 : 40;
    const down = 34;
    return { x0: z.x - halfW, y0: z.y - up, w: halfW * 2, h: up + down };
  }

  private bakeZone(engine: GameEngine, z: SurfaceZoneEntity, t: number): { tex: CanvasTexture; x0: number; y0: number; w: number; h: number } | null {
    if (typeof document === 'undefined') return null;
    const rect = ActorGpuLayer.zoneBakeRect(z);
    const pw = Math.ceil((rect.w * ZONE_BAKE_SCALE) / 32) * 32;
    const ph = Math.ceil((rect.h * ZONE_BAKE_SCALE) / 32) * 32;
    let bake = this.zoneBakes.get(z.id);
    if (!bake || bake.canvas.width !== pw || bake.canvas.height !== ph) {
      bake?.tex.dispose();
      const canvas = document.createElement('canvas');
      canvas.width = pw;
      canvas.height = ph;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.minFilter = LinearFilter;
      tex.magFilter = LinearFilter;
      tex.wrapS = ClampToEdgeWrapping;
      tex.wrapT = ClampToEdgeWrapping;
      bake = { canvas, ctx, tex, drawnAt: -Infinity };
      this.zoneBakes.set(z.id, bake);
    }
    const w = pw / ZONE_BAKE_SCALE;
    const h = ph / ZONE_BAKE_SCALE;
    if (t - bake.drawnAt >= ZONE_BAKE_INTERVAL || t < bake.drawnAt) {
      const ctx = bake.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pw, ph);
      ctx.setTransform(ZONE_BAKE_SCALE, 0, 0, ZONE_BAKE_SCALE, -rect.x0 * ZONE_BAKE_SCALE, -rect.y0 * ZONE_BAKE_SCALE);
      drawSurfaceZone(ctx, z, t, engine.terrain, engine.config.biome);
      bake.tex.needsUpdate = true;
      bake.drawnAt = t;
    }
    return { tex: bake.tex, x0: rect.x0, y0: rect.y0, w, h };
  }

  private ensureMidSlot(index: number): Mesh {
    while (this.midSlots.length <= index) {
      // With a map from the start, showing another picture only swaps a binding (no shader rebuild)
      const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, map: this.dummyTex });
      const m = new Mesh(this.quadGeo, mat);
      m.visible = false;
      m.renderOrder = 12;
      m.frustumCulled = false;
      this.midGroup.add(m);
      this.midSlots.push(m);
    }
    return this.midSlots[index];
  }

  private ensureProjSlot(index: number): { mesh: Mesh; glow: Mesh } {
    while (this.projSlots.length <= index) {
      const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, map: this.dummyTex });
      const mesh = new Mesh(this.quadGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 20;
      mesh.frustumCulled = false;
      this.projectileGroup.add(mesh);
      this.projSlots.push(mesh);

      const uCol = uniform(new Color(0xffffff));
      const uInt = uniform(1.4);
      const gMat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      gMat.colorNode = uCol.mul(uInt);
      gMat.opacityNode = Fn(() => {
        const d = uv().sub(vec2(0.5)).length().mul(2.0);
        return pow(max(float(0.0001), float(1.0).sub(clamp(d, float(0.0), float(1.0)))), float(2.2));
      })();
      gMat.userData.uCol = uCol;
      gMat.userData.uInt = uInt;
      const glow = new Mesh(this.quadGeo, gMat);
      glow.visible = false;
      glow.renderOrder = 19;
      glow.frustumCulled = false;
      glow.position.z = -0.2;
      this.projectileGroup.add(glow);
      this.projGlowSlots.push(glow);
    }
    return { mesh: this.projSlots[index], glow: this.projGlowSlots[index] };
  }

  /**
   * Shows one empty slot of each kind on the next frame, so their shaders compile while the match
   * loads: the first shot used to stall for about 60 ms.
   */
  prewarm(): void {
    this.warm = true;
  }

  update(
    engine: GameEngine,
    config: BiomeGpuConfig,
    sunDir: Vector3,
    wetness: number,
    shinySkins: ReadonlySet<string>,
    viewMinX: number,
    viewMaxX: number,
    viewMinY: number,
    viewMaxY: number,
  ): void {
    this.uSunDir.value.copy(sunDir);
    this.uSunColor.value.copy(config.sunColor);
    this.uBounceColor.value.copy(config.bounceColor);
    this.uWetness.value = wetness;
    const t = engine.elapsedTime;
    const alpha = engine.renderAlpha;
    this.uTime.value = t;

    // 1. Mid-layer world props: Surface Zones, Tombstones, Crates (Z = +4)
    let midUsed = 0;
    this.liveZoneIds.clear();
    for (let i = 0; i < engine.surfaceZones.zones.length; i++) {
      const z = engine.surfaceZones.zones[i];
      if (z.x + z.radius < viewMinX || z.x - z.radius > viewMaxX || z.y + z.radius < viewMinY || z.y - z.radius > viewMaxY) continue;
      if (BAKED_ZONE_KINDS.has(z.kind)) {
        const baked = this.bakeZone(engine, z, t);
        if (baked) {
          this.liveZoneIds.add(z.id);
          const m = this.ensureMidSlot(midUsed++);
          const mat = m.material as MeshBasicNodeMaterial;
          if (mat.map !== baked.tex) mat.map = baked.tex;
          mat.opacity = 1;
          m.visible = true;
          m.position.set(baked.x0 + baked.w * 0.5, -(baked.y0 + baked.h * 0.5), 0);
          m.rotation.z = 0;
          m.scale.set(baked.w, baked.h, 1);
          continue;
        }
      }
      const sprId: SurfaceZoneSpriteId = z.kind === 'bush' ? (z.grown ? 'bush_grown' : 'bush_small') : z.kind;
      const img = assetLoader.getSurfaceZone(sprId);
      const tex = this.getSpriteTex(`zone:${sprId}`, img);
      if (!tex || !img) continue;
      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const pulse = 1 + Math.sin(t * 4.5 + z.x * 0.05) * 0.06;
      const w = z.radius * 2.15 * pulse;
      const h = w / aspect;
      const m = this.ensureMidSlot(midUsed++);
      const mat = m.material as MeshBasicNodeMaterial;
      if (mat.map !== tex) mat.map = tex;
      mat.opacity = z.kind === 'smoke' || z.kind === 'steam' ? 0.78 : 0.92;
      m.visible = true;
      m.position.set(z.x, -(z.y - h * 0.25), 0);
      m.rotation.z = z.kind === 'psychic' ? -t * 0.65 : z.kind === 'bush' ? -Math.sin(t * 2.6 + z.x * 0.03) * 0.035 : 0;
      m.scale.set(w, h, 1);
    }

    for (let i = 0; i < engine.crates.length; i++) {
      const crate = engine.crates[i];
      if (!crate.alive) continue;
      const cx = crate.prevX !== undefined ? crate.prevX + (crate.x - crate.prevX) * Math.min(1, alpha) : crate.x;
      const cy = crate.prevY !== undefined ? crate.prevY + (crate.y - crate.prevY) * Math.min(1, alpha) : crate.y;
      if (cx < viewMinX || cx > viewMaxX || cy < viewMinY || cy > viewMaxY) continue;
      const crateId: CrateSpriteId = crate.kind === 'mine'
        ? (crate.mineTriggered ? 'mine_triggered' : 'mine_idle')
        // A trap must look like any ammo crate (it has no picture of its own: it was invisible here)
        : crate.kind === 'trap' ? 'ammo' : crate.kind;
      const img = assetLoader.getCrate(crateId);
      const tex = this.getSpriteTex(`crate:${crateId}`, img && finishedObject(img));
      if (!tex) continue;
      const m = this.ensureMidSlot(midUsed++);
      const mat = m.material as MeshBasicNodeMaterial;
      if (mat.map !== tex) mat.map = tex;
      mat.opacity = 1;
      m.visible = true;
      // Same size and ground line (y + 12) as drawCrate
      const sz = crate.kind === 'medkit' ? 29 : crateId === 'ammo' || crate.kind === 'mine' ? 28 : crate.kind === 'berry' ? 27 : 30;
      const sway = crate.parachute ? Math.sin(crate.bobPhase) * 0.14 : 0;
      m.position.set(cx, -(cy + 12 - sz * 0.5), 0.2);
      m.rotation.z = 0;
      m.scale.set(sz, sz, 1);

      if (crate.parachute) {
        const paraImg = assetLoader.getCrate('parachute');
        const paraTex = this.getSpriteTex('crate:parachute', paraImg && finishedObject(paraImg));
        if (paraTex) {
          const pm = this.ensureMidSlot(midUsed++);
          const pMat = pm.material as MeshBasicNodeMaterial;
          if (pMat.map !== paraTex) pMat.map = paraTex;
          pMat.opacity = 1;
          pm.visible = true;
          pm.position.set(cx + Math.sin(sway) * 41, -(cy - Math.cos(sway) * 41), 0.1);
          pm.rotation.z = -sway;
          pm.scale.set(54, 46, 1);
        }
      }
    }

    for (let i = midUsed; i < this.midSlots.length; i++) {
      this.midSlots[i].visible = false;
    }
    // Free the textures of zones that burned out, were washed away or left the view
    for (const [id, bake] of this.zoneBakes) {
      if (!this.liveZoneIds.has(id)) {
        bake.tex.dispose();
        this.zoneBakes.delete(id);
      }
    }

    // 2. TSL Deformed & Multi-Lit Poké-Worms (Z = +10)
    let wormUsed = 0;
    const opts = this.wormOpts;
    for (let i = 0; i < engine.worms.length; i++) {
      const worm = engine.worms[i];
      if (!worm.alive) continue;
      const drawX = worm.prevX + (worm.x - worm.prevX) * alpha;
      const drawY = worm.prevY + (worm.y - worm.prevY) * alpha;
      if (drawX < viewMinX - 40 || drawX > viewMaxX + 40 || drawY < viewMinY - 40 || drawY > viewMaxY + 40) continue;

      const isOwnWorm = engine.localPlayerId
        ? worm.ownerPlayerId === engine.localPlayerId
        : engine.teamById.get(worm.teamId)?.controller === 'human';
      const shiny = isOwnWorm && shinySkins.has(worm.skinId);
      const maps = this.getSkinMaps(worm.skinId, shiny);
      if (!maps) continue;

      const skin = getSkinById(worm.skinId);
      const profile = getPokemonVisualProfile(worm.skinId);
      const matParams = MATERIAL_PARAMS[profile.material];
      const storyScale = engine.story ? engine.story.visualScale(worm.id) : 1;
      const effY = storyScale !== 1 ? drawY - (storyScale - 1) * 16 : drawY;

      opts.x = drawX;
      opts.y = effY;
      opts.scale = storyScale;
      opts.facing = worm.facing;
      opts.aimAngle = worm.aimAngle;
      opts.skinId = worm.skinId;
      opts.animState = worm.animState;
      opts.walkCycle = worm.walkCycle;
      opts.slopeAngle = worm.slopeAngle;
      opts.hp = worm.hp;
      opts.maxHp = worm.maxHp;
      opts.isCharging = worm.isCharging;
      opts.chargeRatio = worm.chargeRatio;
      opts.wormId = worm.id;
      opts.grounded = worm.grounded;
      opts.vx = worm.vx;
      opts.vy = worm.vy;
      opts.airSpinAngle = worm.airSpinAngle;
      opts.hurtTimer = worm.hurtTimer;
      opts.skidding = worm.skidding;
      opts.tumbling = worm.tumbling;
      opts.dyingPhase = worm.dyingPhase;
      opts.dyingTimer = worm.dyingTimer;
      opts.status = worm.status;
      opts.time = t;
      opts.isActive = worm.id === engine.activeWormId;

      const pose = computeProceduralPose(opts);
      const settle = pose.landing ? Math.sin(pose.landing.age * Math.PI * 2) * (1 - pose.landing.age) * pose.landing.strength : 0;
      const motion = characterMotion(skin, opts, pose.zzz, pose.stride, pose.recoil, settle);
      const slot = this.ensureWormSlot(wormUsed++);

      // Articulated lattice uploaded as tiny 19x19 float texture
      articulate(slot.points, worm.skinId, motion);
      const lb = slot.latticeBytes;
      const pts = slot.points;
      for (let k = 0; k < RIG_ROW * RIG_ROW; k++) {
        lb[k * 4] = pts[k * 2] / 200;
        lb[k * 4 + 1] = pts[k * 2 + 1] / 200;
        lb[k * 4 + 2] = 0;
        lb[k * 4 + 3] = 1;
      }
      slot.latticeTex.needsUpdate = true;
      slot.uPaint.value = maps.paint;
      slot.uNormals.value = maps.normals;
      slot.uWorldPos.value.set(drawX, effY);
      slot.uFacing.value = worm.facing;
      slot.uSinCos.value.set(Math.sin(worm.slopeAngle), Math.cos(worm.slopeAngle));
      slot.uRimColor.value.set(profile.rimTint);
      slot.uEmissiveColor.value.set(profile.emissiveColor);
      slot.uMaterialProps.value.set(matParams.shininess, matParams.specStrength, matParams.rimStrength);
      const hurtFlash = worm.hurtTimer > 0.12 ? Math.min(1, worm.hurtTimer * 2.5) : 0;
      slot.uEmissiveCharge.value.set(
        profile.emissiveStrength,
        worm.isCharging ? worm.chargeRatio : 0,
        hurtFlash,
      );
      slot.uEvolved.value = worm.evolved ? 1.0 : 0.0;
      slot.uAlpha.value = worm.dyingPhase === 'countdown' ? (Math.sin(t * 26) > 0 ? 0.55 : 1.0) : 1.0;

      const drawSize = wormBodySize(worm.skinId, true) * storyScale;
      const pad = drawSize / RIG_CELLS;
      const quadSide = drawSize + pad * 2;
      const footOffset = ((FOOT_LINE[worm.skinId] ?? (123 / 128)) - 0.5) * drawSize;
      const isDying = worm.dyingPhase === 'countdown';
      const isVictory = worm.animState === 'victory';
      const isFlying = worm.animState === 'flying' && worm.tumbling;
      const lowHp = worm.hp > 0 && worm.hp < 30;
      let sx = 1;
      let sy = 1;
      let bY = 0;
      let extraTilt = 0;
      if (isDying) {
        bY = -Math.abs(Math.sin(t * 18)) * 3;
        sx = 1 + Math.sin(t * 28) * 0.1;
        sy = 1 - Math.sin(t * 28) * 0.08;
      } else if (isVictory) {
        const hop = Math.abs(Math.sin(t * 8.5));
        bY = -hop * 10;
        sy = 1 + hop * 0.08 - 0.03;
        sx = 1 - hop * 0.05 + 0.02;
        extraTilt = Math.sin(t * 8.5) * 0.09;
      } else if (!isFlying) {
        const drive = Math.cos(worm.walkCycle) * motion.run;
        sx = 1 + drive * 0.04 - motion.inhale * 0.013;
        sy = 1 - drive * 0.05 + motion.inhale * (lowHp ? 0.035 : 0.019);
        extraTilt = worm.facing * motion.run * (0.07 + Math.sin(worm.walkCycle) * 0.065);
        if (worm.isCharging) {
          sy *= 0.94;
          sx *= 1.06;
        }
      }
      sx *= pose.scaleX;
      sy *= pose.scaleY;
      bY += pose.bounceY;
      extraTilt += pose.tilt;

      const bodyCenterY = effY + (16 - footOffset) * storyScale + bY * storyScale;
      const rot = isFlying || worm.skidding
        ? -worm.airSpinAngle
        : -(worm.slopeAngle * 0.8 + extraTilt + (pose.flip ?? 0));

      slot.mesh.visible = true;
      slot.mesh.position.set(drawX + pose.offsetX * storyScale, -bodyCenterY, 0.05 * (wormUsed % 5));
      slot.mesh.rotation.z = rot;
      slot.mesh.scale.set(
        quadSide * sx * worm.facing,
        quadSide * sy,
        1,
      );

      // Contact shadow directly under grounded worm
      if (worm.grounded && worm.dyingPhase === 'none') {
        slot.shadowMesh.visible = true;
        slot.shadowMesh.position.set(drawX, -(effY + 15 * storyScale), -0.5);
        slot.shadowMesh.rotation.z = -worm.slopeAngle;
        slot.shadowMesh.scale.set(44 * storyScale * pose.scaleX, 9 * storyScale, 1);
      } else {
        slot.shadowMesh.visible = false;
      }

      // Emissive HDR back-aura for evolved, psychic, or charging Poké-Worms
      const showAura = Boolean(worm.evolved || worm.isCharging || profile.emissiveStrength >= 0.55 || skin.visuals.backFeature === 'psychic_aura');
      if (showAura) {
        slot.auraMesh.visible = true;
        const pulse = 1 + Math.sin(t * 6.5 + motion.phase * 6) * 0.1;
        const rad = (worm.evolved ? 72 : worm.isCharging ? 56 + worm.chargeRatio * 28 : 58) * storyScale * pulse;
        slot.uAuraColor.value.set(worm.evolved ? '#FACC15' : profile.emissiveColor);
        slot.uAuraAlpha.value = worm.evolved ? 0.52 : worm.isCharging ? 0.28 + worm.chargeRatio * 0.45 : 0.34;
        slot.auraMesh.position.set(drawX, -(effY - 4 * storyScale), -0.25);
        slot.auraMesh.scale.set(rad, rad, 1);
      } else {
        slot.auraMesh.visible = false;
      }
    }
    for (let i = wormUsed; i < this.wormSlots.length; i++) {
      this.wormSlots[i].mesh.visible = false;
      this.wormSlots[i].shadowMesh.visible = false;
      this.wormSlots[i].auraMesh.visible = false;
    }

    // 3. Projectiles with HDR glowing cores (Z = +16)
    let projUsed = 0;
    for (let i = 0; i < engine.projectiles.length; i++) {
      const p = engine.projectiles[i];
      if (!p.alive) continue;
      const px = p.prevX !== undefined ? p.prevX + (p.x - p.prevX) * alpha : p.x;
      const py = p.prevY !== undefined ? p.prevY + (p.y - p.prevY) * alpha : p.y;
      if (px < viewMinX - 40 || px > viewMaxX + 40 || py < viewMinY - 40 || py > viewMaxY + 40) continue;

      const wDef = getWeaponById(p.weaponId);
      const { mesh, glow } = this.ensureProjSlot(projUsed++);
      const projImg = assetLoader.getProjectile(p.weaponId as ProjectileSpriteId)
        ?? assetLoader.getExtraProjectile(p.weaponId as Parameters<typeof assetLoader.getExtraProjectile>[0]);
      const tex = this.getSpriteTex(`proj:${p.weaponId}`, projImg && finishedObject(projImg));

      if (tex) {
        const mat = mesh.material as MeshBasicNodeMaterial;
        if (mat.map !== tex) mat.map = tex;
        mat.opacity = 1;
        mesh.visible = true;
        const sz = Math.max(18, p.radius * 3.1);
        mesh.position.set(px, -py, 0.2);
        mesh.rotation.z = -Math.atan2(p.vy, p.vx);
        mesh.scale.set(sz, sz, 1);
      } else {
        mesh.visible = false;
      }

      // HDR bloom halo core behind every projectile
      const gMat = glow.material as MeshBasicNodeMaterial;
      (gMat.userData.uCol as UniformNode<'color'>).value.set(TYPE_META[wDef.type].color);
      (gMat.userData.uInt as UniformNode<'float'>).value = 1.65;
      glow.visible = true;
      const glowSz = Math.max(24, p.radius * 4.8);
      glow.position.set(px, -py, -0.1);
      glow.scale.set(glowSz, glowSz, 1);
    }
    for (let i = projUsed; i < this.projSlots.length; i++) {
      this.projSlots[i].visible = false;
      this.projGlowSlots[i].visible = false;
    }
    if (this.warm) {
      this.warm = false;
      const { mesh, glow } = this.ensureProjSlot(projUsed);
      for (const m of [mesh, glow, this.ensureMidSlot(midUsed)]) {
        m.scale.set(0, 0, 1);
        m.visible = true;
      }
    }
  }

  dispose(): void {
    this.quadGeo.dispose();
    this.dummyTex.dispose();
    this.dummyNormTex.dispose();
    for (const m of this.skinMaps.values()) {
      m.paint.dispose();
      m.normals.dispose();
    }
    this.skinMaps.clear();
    for (const t of this.spriteTextures.values()) t.dispose();
    this.spriteTextures.clear();
    for (const b of this.zoneBakes.values()) b.tex.dispose();
    this.zoneBakes.clear();
    for (const s of this.wormSlots) {
      (s.mesh.material as MeshBasicNodeMaterial).dispose();
      (s.shadowMesh.material as MeshBasicNodeMaterial).dispose();
      (s.auraMesh.material as MeshBasicNodeMaterial).dispose();
      s.latticeTex.dispose();
    }
    for (const m of this.midSlots) (m.material as MeshBasicNodeMaterial).dispose();
    for (const m of this.projSlots) (m.material as MeshBasicNodeMaterial).dispose();
    for (const g of this.projGlowSlots) (g.material as MeshBasicNodeMaterial).dispose();
  }
}
