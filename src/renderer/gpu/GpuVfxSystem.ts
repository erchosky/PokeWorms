import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  NormalBlending,
  PlaneGeometry,
} from 'three/webgpu';
import {
  abs,
  attribute,
  clamp,
  cos,
  float,
  Fn,
  max,
  mix,
  positionLocal,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { CosmeticPreferences } from '../../data/progression';
import { TYPE_META, type ElementType } from '../../data/typeChart';
import { getWeaponById, type WeaponId } from '../../data/weapons';
import type { GameEngine } from '../../engine/GameEngine';
import type { EngineEvent } from '../../engine/types';
import { getPokemonVisualProfile } from '../pokemonProfiles';
import { WeaponRenderer } from '../WeaponRenderer';

const MAX_ADDITIVE = 2800;
const MAX_ALPHA = 1200;
const MAX_RIBBONS = 16;
const RIBBON_POINTS = 18;
const MAX_BOLT_SEGMENTS = 96;
const BOLT_SEGMENTS = 12;

const RIBBON_ATTRS = ['position', 'uv', 'aRibbonColor'] as const;
const BOLT_ATTRS = ['position', 'uv', 'aBoltColor'] as const;
const PARTICLE_ATTRS = ['aPosSize', 'aColorAlpha', 'aKindAge'] as const;

/**
 * Uploads only the first `used` elements of each attribute. A full upload sent the whole pool
 * (about 250 kB a frame for 12 live sparks); with update ranges it scales with what is drawn.
 */
function uploadPrefix(geometry: BufferGeometry, names: readonly string[], used: number): void {
  for (const name of names) {
    const attr = geometry.getAttribute(name) as BufferAttribute | InstancedBufferAttribute;
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, used * attr.itemSize);
    attr.needsUpdate = true;
  }
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  rot: number;
  vrot: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  /** 0 = soft glowing orb/spark, 1 = stretched velocity streak, 2 = shockwave ring, 3 = star glint, 4 = soft eroded smoke, 5 = angular shard */
  kind: number;
  seed: number;
}

interface RibbonTrack {
  id: string;
  active: boolean;
  fade: number;
  width: number;
  r: number;
  g: number;
  b: number;
  count: number;
  xs: Float32Array;
  ys: Float32Array;
}

interface CoolingVent {
  x: number;
  y: number;
  r: number;
  life: number;
  colorR: number;
  colorG: number;
  colorB: number;
}

interface LightningBolt {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  life: number;
  maxLife: number;
  seed: number;
  r: number;
  g: number;
  b: number;
}

export interface OpticalImpactCallback {
  (worldX: number, worldY: number, strength: number, impactFrame: number): void;
}

const tmpColor = new Color();

function makeParticlePool(capacity: number): ParticleSlot[] {
  return Array.from({ length: capacity }, () => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, size: 6, endSize: 0,
    rot: 0, vrot: 0, r: 1, g: 1, b: 1, alpha: 1, life: 0, maxLife: 1,
    gravity: 0, drag: 0.98, kind: 0, seed: 0,
  }));
}

/**
 * AAA GPU VFX System (Z = +18):
 * - Up to 4,000 zero-allocation GPU instanced particles (2,800 HDR additive + 1,200 eroded alpha smoke/debris)
 * - Smooth continuous projectile ribbons (`DynamicDrawUsage` triangle strips with TSL flowmap erosion & cosmetic trails)
 * - 5-beat choreography: muzzle suction anticipation -> telegraph -> pre-impact flash + optical shockwave -> topology payload -> cooling embers/smoke
 * - Anti-circle topology diversity: Hyper Beam rail lance + helix rings, stepped 24fps fractal Thunder bolts,
 *   flamethrower cones, Hydro Pump splash crowns, Shadow Ball singularity vortex, Seed Bomb organic tendrils,
 *   Draco Meteor vertical drop wake, and per-Pokémon ambient signature particles!
 */
export class GpuVfxSystem {
  readonly group = new Group();

  private readonly addSlots = makeParticlePool(MAX_ADDITIVE);
  private readonly alphaSlots = makeParticlePool(MAX_ALPHA);
  private addCursor = 0;
  private alphaCursor = 0;

  private readonly addMesh: InstancedMesh;
  private readonly alphaMesh: InstancedMesh;
  private readonly addPosSize = new Float32Array(MAX_ADDITIVE * 4);
  private readonly addColorAlpha = new Float32Array(MAX_ADDITIVE * 4);
  private readonly addKindAge = new Float32Array(MAX_ADDITIVE * 4);

  private readonly alphaPosSize = new Float32Array(MAX_ALPHA * 4);
  private readonly alphaColorAlpha = new Float32Array(MAX_ALPHA * 4);
  private readonly alphaKindAge = new Float32Array(MAX_ALPHA * 4);

  // Smooth projectile ribbons (single merged dynamic mesh -> 1 draw call!)
  private readonly ribbons: RibbonTrack[] = Array.from({ length: MAX_RIBBONS }, () => ({
    id: '', active: false, fade: 0, width: 8, r: 1, g: 0.7, b: 0.3, count: 0,
    xs: new Float32Array(RIBBON_POINTS), ys: new Float32Array(RIBBON_POINTS),
  }));
  private readonly ribbonMesh: Mesh;
  private readonly ribbonPositions: Float32Array;
  private readonly ribbonUvs: Float32Array;
  private readonly ribbonColors: Float32Array;

  // Dynamic stepped fractal lightning & Hyper Beam lance strips (1 draw call!)
  private readonly bolts: LightningBolt[] = [];
  private readonly boltXs = new Float32Array(BOLT_SEGMENTS + 1);
  private readonly boltYs = new Float32Array(BOLT_SEGMENTS + 1);
  private readonly boltFrom = { x: 0, y: 0 };
  private readonly boltTo = { x: 0, y: 0 };
  private readonly boltMesh: Mesh;
  private readonly boltPositions: Float32Array;
  private readonly boltUvs: Float32Array;
  private readonly boltColors: Float32Array;

  private readonly coolingVents: CoolingVent[] = [];
  private readonly uTime = uniform(0.0);

  private rngState = 0x9e3779b9;
  private maxBudget = 4000;
  private emitAccum = 0;
  onOpticalImpact?: OpticalImpactCallback;

  constructor() {
    this.group.position.z = 18;

    const buildInstancedLayer = (
      capacity: number,
      posBuf: Float32Array,
      colBuf: Float32Array,
      kindBuf: Float32Array,
      additive: boolean,
    ) => {
      const geo = new PlaneGeometry(1, 1);
      const posAttr = new InstancedBufferAttribute(posBuf, 4);
      const colAttr = new InstancedBufferAttribute(colBuf, 4);
      const kindAttr = new InstancedBufferAttribute(kindBuf, 4);
      posAttr.setUsage(DynamicDrawUsage);
      colAttr.setUsage(DynamicDrawUsage);
      kindAttr.setUsage(DynamicDrawUsage);
      geo.setAttribute('aPosSize', posAttr);
      geo.setAttribute('aColorAlpha', colAttr);
      geo.setAttribute('aKindAge', kindAttr);

      const aPosSize = attribute('aPosSize', 'vec4');
      const aColorAlpha = attribute('aColorAlpha', 'vec4');
      const aKindAge = attribute('aKindAge', 'vec4');

      const mat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: additive ? AdditiveBlending : NormalBlending,
      });

      mat.positionNode = Fn(() => {
        const size = aPosSize.z;
        const rot = aPosSize.w;
        const stretch = max(1.0, aKindAge.w);
        const lx = positionLocal.x.mul(size).mul(stretch);
        const ly = positionLocal.y.mul(size);
        const c = cos(rot);
        const s = sin(rot);
        const rx = lx.mul(c).sub(ly.mul(s)).add(aPosSize.x);
        const ry = lx.mul(s).add(ly.mul(c)).sub(aPosSize.y);
        return vec3(rx, ry, 0.0);
      })();

      mat.colorNode = Fn(() => {
        const pUv = uv();
        const centered = pUv.sub(vec2(0.5)).mul(2.0);
        const dist = centered.length();
        const kind = aKindAge.x;
        const age = aKindAge.y;
        const seed = aKindAge.z;

        // 0/1: glowing orb / stretched spark
        const orb = pow(max(0.0001, float(1.0).sub(clamp(dist, 0.0, 1.0))), 2.1);

        // 2: crisp shockwave / aura ring
        const ring = smoothstep(0.32, 0.0, abs(dist.sub(0.76))).mul(smoothstep(1.0, 0.88, dist));

        // 3: 4-point star glint
        const starCross = max(
          smoothstep(0.22, 0.0, abs(centered.x)).mul(float(1.0).sub(clamp(abs(centered.y), 0.0, 1.0))),
          smoothstep(0.22, 0.0, abs(centered.y)).mul(float(1.0).sub(clamp(abs(centered.x), 0.0, 1.0))),
        );
        const star = clamp(starCross.add(orb.mul(0.7)), 0.0, 1.0);

        // 4: soft curl-noise eroded smoke cloud (dissolves organically as age -> 1!)
        const n1 = sin(centered.x.mul(3.4).add(seed.mul(9.0)).add(this.uTime.mul(1.8)))
          .mul(cos(centered.y.mul(3.1).sub(seed.mul(5.0)).sub(this.uTime.mul(1.4)))).mul(0.5).add(0.5);
        const n2 = sin(centered.x.mul(6.8).sub(centered.y.mul(5.2)).add(seed.mul(17.0))).mul(0.5).add(0.5);
        const smokeNoise = n1.mul(0.65).add(n2.mul(0.35));
        const erode = smoothstep(age.mul(0.72), age.mul(0.72).add(0.35), smokeNoise.mul(float(1.0).sub(dist.mul(0.85))));
        const smoke = smoothstep(1.0, 0.35, dist).mul(erode);

        // 5: faceted rocky/icy shard
        const diamond = float(1.0).sub(clamp(abs(centered.x).add(abs(centered.y).mul(1.15)), 0.0, 1.0));
        const shard = smoothstep(0.05, 0.25, diamond);

        const isRing = smoothstep(1.5, 1.6, kind).mul(float(1.0).sub(smoothstep(2.5, 2.6, kind)));
        const isStar = smoothstep(2.5, 2.6, kind).mul(float(1.0).sub(smoothstep(3.5, 3.6, kind)));
        const isSmoke = smoothstep(3.5, 3.6, kind).mul(float(1.0).sub(smoothstep(4.5, 4.6, kind)));
        const isShard = smoothstep(4.5, 4.6, kind);

        let shape = orb;
        shape = mix(shape, ring, isRing);
        shape = mix(shape, star, isStar);
        shape = mix(shape, smoke, isSmoke);
        shape = mix(shape, shard, isShard);

        // Hot HDR core boost on additive sparks/rings (exceeds 1.05 -> selective HDR bloom!)
        const hotCore = additive ? float(1.0).add(pow(max(0.0001, orb), 3.0).mul(1.25)) : float(1.0);
        const rgb = aColorAlpha.rgb.mul(hotCore);
        return vec4(rgb, shape.mul(aColorAlpha.a));
      })();

      const mesh = new InstancedMesh(geo, mat, capacity);
      const id = new Matrix4();
      for (let i = 0; i < capacity; i++) mesh.setMatrixAt(i, id);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };

    this.alphaMesh = buildInstancedLayer(MAX_ALPHA, this.alphaPosSize, this.alphaColorAlpha, this.alphaKindAge, false);
    this.addMesh = buildInstancedLayer(MAX_ADDITIVE, this.addPosSize, this.addColorAlpha, this.addKindAge, true);
    this.addMesh.position.z = 0.5;

    // Continuous smooth projectile ribbons geometry
    const vertsPerRibbon = (RIBBON_POINTS - 1) * 6;
    const totalRibbonVerts = MAX_RIBBONS * vertsPerRibbon;
    this.ribbonPositions = new Float32Array(totalRibbonVerts * 3);
    this.ribbonUvs = new Float32Array(totalRibbonVerts * 2);
    this.ribbonColors = new Float32Array(totalRibbonVerts * 4);
    const ribbonGeo = new BufferGeometry();
    const rPos = new BufferAttribute(this.ribbonPositions, 3);
    const rUv = new BufferAttribute(this.ribbonUvs, 2);
    const rCol = new BufferAttribute(this.ribbonColors, 4);
    rPos.setUsage(DynamicDrawUsage);
    rUv.setUsage(DynamicDrawUsage);
    rCol.setUsage(DynamicDrawUsage);
    ribbonGeo.setAttribute('position', rPos);
    ribbonGeo.setAttribute('uv', rUv);
    ribbonGeo.setAttribute('aRibbonColor', rCol);
    ribbonGeo.setDrawRange(0, 0);

    const aRibbonColor = attribute('aRibbonColor', 'vec4');
    const ribbonMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    });
    ribbonMat.colorNode = Fn(() => {
      const rUvNode = uv(); // x: 0=head..1=tail, y: 0..1 across width
      const across = abs(rUvNode.y.sub(0.5)).mul(2.0);
      // Flowmap-style scrolling wave erosion along the ribbon length
      const flow = sin(rUvNode.x.mul(14.0).sub(this.uTime.mul(16.0))).mul(0.5).add(0.5);
      const core = pow(max(0.0001, float(1.0).sub(clamp(across, 0.0, 1.0))), 1.7);
      const tailFade = smoothstep(1.0, 0.05, rUvNode.x).mul(mix(0.68, 1.0, flow));
      const hdr = aRibbonColor.rgb.mul(float(1.15).add(core.mul(1.25)));
      return vec4(hdr, core.mul(tailFade).mul(aRibbonColor.a));
    })();
    this.ribbonMesh = new Mesh(ribbonGeo, ribbonMat);
    this.ribbonMesh.frustumCulled = false;
    this.ribbonMesh.visible = false;
    this.ribbonMesh.position.z = 0.2;
    this.group.add(this.ribbonMesh);

    // Dynamic fractal lightning / Hyper Beam rail strips
    const boltVerts = MAX_BOLT_SEGMENTS * 6;
    this.boltPositions = new Float32Array(boltVerts * 3);
    this.boltUvs = new Float32Array(boltVerts * 2);
    this.boltColors = new Float32Array(boltVerts * 4);
    const boltGeo = new BufferGeometry();
    const bPos = new BufferAttribute(this.boltPositions, 3);
    const bUv = new BufferAttribute(this.boltUvs, 2);
    const bCol = new BufferAttribute(this.boltColors, 4);
    bPos.setUsage(DynamicDrawUsage);
    bUv.setUsage(DynamicDrawUsage);
    bCol.setUsage(DynamicDrawUsage);
    boltGeo.setAttribute('position', bPos);
    boltGeo.setAttribute('uv', bUv);
    boltGeo.setAttribute('aBoltColor', bCol);
    boltGeo.setDrawRange(0, 0);

    const aBoltColor = attribute('aBoltColor', 'vec4');
    const boltMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    });
    boltMat.colorNode = Fn(() => {
      const bUvNode = uv();
      const across = abs(bUvNode.y.sub(0.5)).mul(2.0);
      const core = pow(max(0.0001, float(1.0).sub(clamp(across, 0.0, 1.0))), 1.6);
      const hotWhite = smoothstep(0.45, 0.0, across);
      const col = mix(aBoltColor.rgb.mul(1.8), vec3(2.8, 2.75, 2.5), hotWhite);
      return vec4(col, core.mul(aBoltColor.a));
    })();
    this.boltMesh = new Mesh(boltGeo, boltMat);
    this.boltMesh.frustumCulled = false;
    this.boltMesh.visible = false;
    this.boltMesh.position.z = 1.2;
    this.group.add(this.boltMesh);
  }

  private rand(): number {
    // Fast deterministic xorshift32 (zero Math.random!)
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return (this.rngState & 0xfffffff) / 0x10000000;
  }

  setBudget(maxParticles: number): void {
    this.maxBudget = Math.max(200, Math.min(MAX_ADDITIVE + MAX_ALPHA, maxParticles));
  }

  clear(): void {
    for (const s of this.addSlots) s.active = false;
    for (const s of this.alphaSlots) s.active = false;
    for (const r of this.ribbons) { r.active = false; r.count = 0; }
    this.bolts.length = 0;
    this.coolingVents.length = 0;
  }

  /** One invisible particle, bolt and ribbon, so every effect shader compiles before the first shot. */
  prewarm(): void {
    this.spawn(true, 0, -500, 0, 0, 1, 1, 0, 0, 0, 0, 0.1, 0, 1, 0);
    this.spawn(false, 0, -500, 0, 0, 1, 1, 0, 0, 0, 0, 0.1, 0, 1, 4);
    this.bolts.push({ x0: 0, y0: -500, x1: 1, y1: -500, life: 0.1, maxLife: 0.1, seed: 0, r: 0, g: 0, b: 0 });
    const ribbon = this.ribbons[0];
    ribbon.id = 'warm';
    ribbon.active = true;
    ribbon.fade = 0.3;
    ribbon.count = 2;
    ribbon.r = ribbon.g = ribbon.b = 0;
    ribbon.xs.fill(0);
    ribbon.ys.fill(-500);
  }

  private spawn(
    additive: boolean,
    x: number, y: number, vx: number, vy: number,
    size: number, endSize: number,
    r: number, g: number, b: number, alpha: number,
    life: number, gravity: number, drag: number, kind: number, vrot = 0,
  ): void {
    const pool = additive ? this.addSlots : this.alphaSlots;
    const cap = additive
      ? Math.min(MAX_ADDITIVE, Math.round(this.maxBudget * 0.7))
      : Math.min(MAX_ALPHA, Math.round(this.maxBudget * 0.3));
    if (cap <= 0) return;
    const idx = additive ? (this.addCursor++ % cap) : (this.alphaCursor++ % cap);
    const p = pool[idx];
    p.active = true;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.size = size; p.endSize = endSize;
    p.rot = this.rand() * Math.PI * 2;
    p.vrot = vrot;
    p.r = r; p.g = g; p.b = b; p.alpha = alpha;
    p.life = life; p.maxLife = Math.max(0.05, life);
    p.gravity = gravity; p.drag = drag; p.kind = kind;
    p.seed = this.rand();
  }

  /** Route gameplay events into 5-beat AAA GPU VFX topologies! */
  handleEvent(event: EngineEvent): void {
    switch (event.type) {
      case 'explosion': {
        if (event.x === undefined || event.y === undefined) break;
        const r = event.radius ?? 42;
        this.spawnExplosionTopology(event.x, event.y, r, event.weaponId, event.attackType);
        break;
      }
      case 'hyper_beam_fire': {
        if (event.x !== undefined && event.y !== undefined && event.endX !== undefined && event.endY !== undefined) {
          this.spawnHyperBeamLance(event.x, event.y, event.endX, event.endY);
        }
        break;
      }
      case 'splash': {
        if (event.x !== undefined && event.y !== undefined) {
          this.spawnFluidCrown(event.x, event.y, Boolean(event.isLava), event.intensity ?? 1);
        }
        break;
      }
      case 'teleport': {
        if (event.x !== undefined && event.y !== undefined) this.spawnTeleportRing(event.x, event.y);
        if (event.endX !== undefined && event.endY !== undefined) this.spawnTeleportRing(event.endX, event.endY);
        break;
      }
      case 'shield_activate':
      case 'shield_block': {
        if (event.x !== undefined && event.y !== undefined) {
          this.spawn(true, event.x, event.y, 0, 0, 56, 86, 0.35, 0.9, 1.5, 0.95, 0.42, 0, 1, 2);
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2;
            this.spawn(true, event.x + Math.cos(a) * 18, event.y + Math.sin(a) * 18,
              Math.cos(a) * 120, Math.sin(a) * 120, 7, 1, 0.6, 1.3, 1.8, 0.9, 0.38, 0, 0.92, 3);
          }
        }
        break;
      }
      case 'heal_pulse': {
        if (event.x !== undefined && event.y !== undefined) {
          const rad = event.radius ?? 140;
          this.spawn(true, event.x, event.y, 0, 0, 32, rad * 2, 0.35, 1.45, 0.65, 0.85, 0.65, 0, 1, 2);
          for (let i = 0; i < 26; i++) {
            const a = this.rand() * Math.PI * 2;
            const d = this.rand() * rad * 0.7;
            this.spawn(true, event.x + Math.cos(a) * d, event.y + Math.sin(a) * d,
              (this.rand() - 0.5) * 30, -45 - this.rand() * 70, 9, 2, 0.55, 1.55, 0.75, 0.9, 0.85, -18, 0.96, 3);
          }
        }
        break;
      }
      case 'melee_hit':
      case 'worm_bounce': {
        if (event.x !== undefined && event.y !== undefined) {
          this.spawn(true, event.x, event.y, 0, 0, 18, 52, 1.8, 1.4, 0.4, 0.95, 0.24, 0, 1, 2);
          for (let i = 0; i < 14; i++) {
            const a = this.rand() * Math.PI * 2;
            const sp = 80 + this.rand() * 140;
            this.spawn(true, event.x, event.y, Math.cos(a) * sp, Math.sin(a) * sp,
              9, 1, 1.8, 1.4, 0.45, 0.95, 0.32, 180, 0.93, 3);
          }
        }
        break;
      }
      case 'evolution':
      case 'legendary_event': {
        if (event.x !== undefined && event.y !== undefined) {
          this.onOpticalImpact?.(event.x, event.y, 0.75, 0.45);
          this.spawn(true, event.x, event.y, 0, 0, 24, 150, 1.9, 1.5, 0.4, 1.0, 0.52, 0, 1, 2);
          for (let i = 0; i < 36; i++) {
            const a = (i / 36) * Math.PI * 2;
            const sp = 90 + this.rand() * 180;
            this.spawn(true, event.x, event.y, Math.cos(a) * sp, Math.sin(a) * sp,
              11, 2, 1.9, 1.55, 0.5, 1.0, 0.65, -20, 0.94, 3);
          }
        }
        break;
      }
      default:
        break;
    }
  }

  private spawnExplosionTopology(
    x: number,
    y: number,
    radius: number,
    weaponId?: WeaponId,
    attackType?: ElementType,
  ): void {
    const hex = weaponId === 'super_pokeball' ? '#FDE047'
      : weaponId === 'sludge_bomb' ? '#C084FC'
      : attackType ? TYPE_META[attackType].color : '#FF7B24';
    tmpColor.set(hex);
    const cr = tmpColor.r * 1.45;
    const cg = tmpColor.g * 1.45;
    const cb = tmpColor.b * 1.45;

    // Beat 3: Optical shockwave & brief impact-frame on major hits!
    const impactStrength = Math.min(1.4, radius / 48);
    const impactFrame = radius >= 50 || weaponId === 'super_pokeball' || weaponId === 'draco_meteor' || weaponId === 'thunder'
      ? Math.min(1.0, radius / 62) : 0;
    this.onOpticalImpact?.(x, y, impactStrength, impactFrame);

    // Core climax flash + shockwave ring
    this.spawn(true, x, y, 0, 0, radius * 1.15, radius * 2.1, 2.2, 1.95, 1.5, 1.0, 0.14, 0, 1, 0);
    this.spawn(true, x, y, 0, 0, radius * 0.5, radius * 3.1, cr, cg, cb, 0.92, 0.34, 0, 1, 2);

    // Distinct topology payload by weapon / element family!
    if (weaponId === 'thunder' || attackType === 'electric') {
      // Stepped 24fps fractal lightning sky strike + horizontal arc cage
      for (let b = 0; b < 3; b++) {
        this.bolts.push({
          x0: x + (this.rand() - 0.5) * 90,
          y0: Math.max(0, y - 420),
          x1: x + (this.rand() - 0.5) * 24,
          y1: y,
          life: 0.32,
          maxLife: 0.32,
          seed: this.rand() * 100,
          r: 1.4, g: 1.85, b: 2.2,
        });
      }
      for (let i = 0; i < 42; i++) {
        const a = this.rand() * Math.PI * 2;
        const sp = 140 + this.rand() * 340;
        this.spawn(true, x, y, Math.cos(a) * sp, Math.sin(a) * sp,
          10, 2, 1.5, 1.85, 2.2, 1.0, 0.38, 120, 0.91, 1);
      }
    } else if (attackType === 'ghost' || weaponId === 'shadow_ball') {
      // Gravitational singularity: pitch-dark imploding core + violet photon ring + orbiting wisps
      this.spawn(false, x, y, 0, 0, radius * 1.4, radius * 0.2, 0.04, 0.02, 0.08, 0.96, 0.48, 0, 1, 4);
      this.spawn(true, x, y, 0, 0, radius * 1.8, radius * 2.8, 1.4, 0.55, 2.2, 0.95, 0.44, 0, 1, 2);
      for (let i = 0; i < 38; i++) {
        const a = (i / 38) * Math.PI * 2;
        const sp = 95 + this.rand() * 190;
        this.spawn(true, x + Math.cos(a) * 14, y + Math.sin(a) * 14,
          Math.cos(a + 0.7) * sp, Math.sin(a + 0.7) * sp,
          12, 2, 1.35, 0.55, 2.1, 0.92, 0.62, -25, 0.94, 0);
      }
    } else if (attackType === 'water' || weaponId === 'hydro_pump') {
      // Cresting upward splash crown + caustic foam spray
      this.spawnFluidCrown(x, y, false, Math.max(1.2, radius / 35));
    } else if (attackType === 'grass' || weaponId === 'seed_bomb') {
      // Organic spline-tendril burst + drifting glowing leaves/spores
      for (let branch = 0; branch < 6; branch++) {
        const baseA = (branch / 6) * Math.PI * 2 + this.rand() * 0.4;
        for (let step = 1; step <= 6; step++) {
          const dist = step * (radius * 0.24);
          this.spawn(true, x + Math.cos(baseA) * dist, y + Math.sin(baseA) * dist,
            Math.cos(baseA) * 75, Math.sin(baseA) * 75 - 30,
            10 - step * 0.8, 2, 0.55, 1.55, 0.5, 0.92, 0.55 + step * 0.06, 65, 0.93, 3);
        }
      }
    } else if (weaponId === 'draco_meteor') {
      // Sculpted vertical meteor slam + magma fault-line shards
      this.bolts.push({
        x0: x - 120, y0: Math.max(0, y - 340), x1: x, y1: y,
        life: 0.36, maxLife: 0.36, seed: this.rand() * 50, r: 2.0, g: 0.9, b: 0.35,
      });
      for (let i = 0; i < 48; i++) {
        const a = -Math.PI * this.rand();
        const sp = 120 + this.rand() * 340;
        this.spawn(true, x, y, Math.cos(a) * sp, Math.sin(a) * sp - 60,
          13, 2, 2.1, 0.95, 0.35, 1.0, 0.65, 360, 0.96, 1);
      }
    } else {
      // High-energy fire / kinetic / holy blast: directional ember streaks + star glints
      const sparkCount = Math.min(68, Math.round(28 + radius * 0.7));
      for (let i = 0; i < sparkCount; i++) {
        const a = this.rand() * Math.PI * 2;
        const sp = 90 + this.rand() * (radius * 6.5);
        this.spawn(true, x, y, Math.cos(a) * sp, Math.sin(a) * sp - 40,
          8 + this.rand() * 6, 1.5, cr, cg, cb, 0.98, 0.38 + this.rand() * 0.38, 280, 0.94, i % 4 === 0 ? 3 : 1);
      }
    }

    // Layered eroded dark smoke puffs & physical rocky debris shards
    const smokeCount = Math.min(26, Math.round(10 + radius * 0.3));
    for (let i = 0; i < smokeCount; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = this.rand() * radius * 0.55;
      const sp = 25 + this.rand() * 75;
      const dark = 0.14 + this.rand() * 0.16;
      this.spawn(false, x + Math.cos(a) * d, y + Math.sin(a) * d,
        Math.cos(a) * sp, Math.sin(a) * sp - 45,
        radius * 0.65, radius * 1.45, dark, dark * 0.95, dark * 1.05, 0.72, 0.75 + this.rand() * 0.65, -28, 0.95, 4, (this.rand() - 0.5) * 1.6);
    }
    const shardCount = Math.min(24, Math.round(8 + radius * 0.28));
    for (let i = 0; i < shardCount; i++) {
      const a = -Math.PI * (0.1 + this.rand() * 0.8);
      const sp = 110 + this.rand() * 240;
      this.spawn(false, x, y, Math.cos(a) * sp, Math.sin(a) * sp - 50,
        7 + this.rand() * 6, 4, 0.45, 0.38, 0.32, 0.95, 0.7 + this.rand() * 0.5, 480, 0.98, 5, (this.rand() - 0.5) * 10);
    }

    // Beat 5: Cooling incandescent aftermath emitter (smokes & spits embers for ~3.5s)
    this.coolingVents.push({
      x, y, r: radius * 0.8, life: 3.4,
      colorR: cr, colorG: cg, colorB: cb,
    });
    if (this.coolingVents.length > 10) this.coolingVents.shift();
  }

  private spawnHyperBeamLance(x0: number, y0: number, x1: number, y1: number): void {
    this.onOpticalImpact?.(x1, y1, 1.35, 0.9);
    this.bolts.push({
      x0, y0, x1, y1, life: 0.48, maxLife: 0.48, seed: this.rand() * 50,
      r: 2.2, g: 1.75, b: 0.45,
    });
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const steps = Math.min(24, Math.max(6, Math.floor(dist / 36)));
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const px = x0 + dx * f;
      const py = y0 + dy * f;
      this.spawn(true, px, py, (this.rand() - 0.5) * 80, (this.rand() - 0.5) * 80,
        24, 62, 2.2, 1.65, 0.45, 0.88, 0.36, 0, 0.92, 2);
      for (let k = 0; k < 2; k++) {
        this.spawn(true, px, py, (this.rand() - 0.5) * 180, (this.rand() - 0.5) * 180,
          10, 1, 2.4, 1.9, 0.75, 0.95, 0.42, 40, 0.94, 1);
      }
    }
  }

  private spawnFluidCrown(x: number, y: number, isLava: boolean, intensity: number): void {
    const count = Math.min(48, Math.round(24 * intensity));
    const r = isLava ? 2.1 : 0.45;
    const g = isLava ? 0.85 : 1.15;
    const b = isLava ? 0.18 : 1.65;
    for (let i = 0; i < count; i++) {
      const spread = (i / Math.max(1, count - 1) - 0.5) * 2.2;
      const vx = spread * (110 + this.rand() * 140) * intensity;
      const vy = -(180 + this.rand() * 220) * intensity * (1 - Math.abs(spread) * 0.35);
      this.spawn(isLava, x + spread * 14, y, vx, vy,
        7 + this.rand() * 6, 2, r, g, b, 0.92, 0.55 + this.rand() * 0.4, 540, 0.98, 0);
    }
    this.spawn(true, x, y, 0, 0, 26, 95 * intensity, r, g, b, 0.85, 0.38, 0, 1, 2);
  }

  private spawnTeleportRing(x: number, y: number): void {
    this.spawn(true, x, y, 0, 0, 16, 78, 0.45, 1.5, 1.85, 0.95, 0.42, 0, 1, 2);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      this.spawn(true, x + Math.cos(a) * 16, y + Math.sin(a) * 16,
        Math.cos(a) * 90, Math.sin(a) * 90 - 40, 8, 1, 0.65, 1.6, 2.0, 0.95, 0.48, -30, 0.93, 3);
    }
  }

  private resolveTrailColor(weaponId: WeaponId, style: CosmeticPreferences['shotTrailStyle'], t: number, idx: number): void {
    if (style === 'rainbow') {
      tmpColor.setHSL(((t * 0.9 + idx * 0.18) % 1), 0.95, 0.62);
    } else if (style === 'ember') {
      tmpColor.setHex(Math.floor(t * 16) % 2 === 0 ? 0xf97316 : 0xfde047);
    } else if (style === 'plasma') {
      tmpColor.setHex(Math.floor(t * 16) % 2 === 0 ? 0x22d3ee : 0xc084fc);
    } else if (style === 'aurora') {
      tmpColor.setHSL(0.42 + 0.3 * (0.5 + 0.5 * Math.sin(t * 3 + idx)), 0.88, 0.6);
    } else if (style === 'comet') {
      tmpColor.setHex(0xfde68a);
    } else if (style === 'galaxy') {
      tmpColor.setHex(0x818cf8);
    } else if (style === 'supernova') {
      tmpColor.setHex(Math.floor(t * 24) % 2 === 0 ? 0xf43f5e : 0xfbbf24);
    } else {
      const wDef = getWeaponById(weaponId);
      tmpColor.set(TYPE_META[wDef.type].color);
    }
  }

  update(
    engine: GameEngine,
    dt: number,
    trailStyle: CosmeticPreferences['shotTrailStyle'],
    viewMinX: number,
    viewMaxX: number,
    viewMinY: number,
    viewMaxY: number,
  ): void {
    const t = engine.elapsedTime;
    const alpha = engine.renderAlpha;
    this.uTime.value = t;
    const clampedDt = Math.min(0.05, Math.max(0, dt));

    // Beat 1: Muzzle suction anticipation sparks while active worm is charging!
    if (clampedDt > 0) {
      this.emitAccum += clampedDt;
      const activeWorm = engine.getActiveWorm();
      const activeTeam = engine.getActiveTeam();
      if (activeWorm?.alive && activeWorm.isCharging && activeTeam) {
        const dx = activeWorm.prevX + (activeWorm.x - activeWorm.prevX) * alpha;
        const dy = activeWorm.prevY + (activeWorm.y - activeWorm.prevY) * alpha;
        const muzzle = WeaponRenderer.getWeaponMuzzleWorldPos(activeWorm, activeTeam.selectedWeapon, dx, dy);
        tmpColor.set(muzzle.color);
        const power = activeWorm.chargeRatio;
        if (this.rand() < 0.4 + power * 0.55) {
          const ang = this.rand() * Math.PI * 2;
          const dist = 22 + this.rand() * (24 + power * 28);
          const sx = muzzle.x + Math.cos(ang) * dist;
          const sy = muzzle.y + Math.sin(ang) * dist;
          // Inward suction toward muzzle socket!
          this.spawn(true, sx, sy, (muzzle.x - sx) * 4.2, (muzzle.y - sy) * 4.2,
            4 + power * 5, 1, tmpColor.r * 1.6, tmpColor.g * 1.6, tmpColor.b * 1.6, 0.9, 0.24, 0, 0.98, 1);
        }
      }

      // Beat 5: Cooling crater aftermath embers & drifting smoke
      for (let i = this.coolingVents.length - 1; i >= 0; i--) {
        const v = this.coolingVents[i];
        v.life -= clampedDt;
        if (v.life <= 0) {
          this.coolingVents.splice(i, 1);
          continue;
        }
        const ratio = Math.min(1, v.life / 3.4);
        if (this.rand() < ratio * 0.35) {
          const ex = v.x + (this.rand() - 0.5) * v.r * 1.6;
          const ey = v.y + (this.rand() - 0.5) * v.r * 0.8;
          this.spawn(true, ex, ey, engine.wind * 0.4 + (this.rand() - 0.5) * 28, -32 - this.rand() * 48,
            4.5, 1, v.colorR * 1.2, v.colorG * 1.1, v.colorB * 0.8, 0.88 * ratio, 0.85, -12, 0.97, 0);
        }
        if (this.rand() < ratio * 0.16) {
          const ex = v.x + (this.rand() - 0.5) * v.r * 1.4;
          const ey = v.y;
          this.spawn(false, ex, ey, engine.wind * 0.25, -24 - this.rand() * 24,
            18, 42, 0.14, 0.13, 0.15, 0.36 * ratio, 1.35, -10, 0.98, 4, (this.rand() - 0.5) * 0.8);
        }
      }

      // Per-Pokémon ambient signature particles (all 42 skins!)
      if (this.emitAccum >= 0.09) {
        this.emitAccum = 0;
        for (let i = 0; i < engine.worms.length; i++) {
          const w = engine.worms[i];
          if (!w.alive) continue;
          if (w.x < viewMinX || w.x > viewMaxX || w.y < viewMinY || w.y > viewMaxY) continue;
          if (this.rand() > 0.42) continue;
          const prof = getPokemonVisualProfile(w.skinId);
          tmpColor.set(prof.emissiveColor);
          const ox = (this.rand() - 0.5) * 24;
          const oy = (this.rand() - 0.5) * 20;
          const isFlame = prof.signatureFx === 'flame_tail' || prof.signatureFx === 'dragon_embers';
          const isSpark = prof.signatureFx === 'electric_arc' || prof.signatureFx === 'metal_glint' || prof.signatureFx === 'fairy_sparkles';
          this.spawn(true, w.x + ox, w.y + oy, engine.wind * 0.12 + (this.rand() - 0.5) * 18,
            isFlame ? -28 - this.rand() * 22 : -12 - this.rand() * 18,
            isSpark ? 5.5 : 6.5, 1, tmpColor.r * 1.3, tmpColor.g * 1.3, tmpColor.b * 1.3,
            0.65, 0.65 + this.rand() * 0.45, isFlame ? -15 : 0, 0.96, isSpark ? 3 : 0);
        }
      }
    }

    // Update projectile ribbon tracks
    const seenProj = new Set<string>();
    for (let i = 0; i < engine.projectiles.length; i++) {
      const proj = engine.projectiles[i];
      if (!proj.alive) continue;
      seenProj.add(proj.id);
      const px = proj.prevX !== undefined ? proj.prevX + (proj.x - proj.prevX) * alpha : proj.x;
      const py = proj.prevY !== undefined ? proj.prevY + (proj.y - proj.prevY) * alpha : proj.y;

      let track = this.ribbons.find((r) => r.active && r.id === proj.id);
      if (!track) {
        track = this.ribbons.find((r) => !r.active) ?? this.ribbons[0];
        track.id = proj.id;
        track.active = true;
        track.fade = 1.0;
        track.count = 0;
      }
      track.fade = 1.0;
      track.width = Math.max(5.5, proj.radius * 1.35);
      this.resolveTrailColor(proj.weaponId, trailStyle, t, i);
      track.r = tmpColor.r * 1.35;
      track.g = tmpColor.g * 1.35;
      track.b = tmpColor.b * 1.35;

      // Shift trail points back when projectile moved >= 3px
      if (track.count === 0 || Math.hypot(px - track.xs[0], py - track.ys[0]) >= 3) {
        const nextCount = Math.min(RIBBON_POINTS, track.count + 1);
        for (let k = nextCount - 1; k > 0; k--) {
          track.xs[k] = track.xs[k - 1];
          track.ys[k] = track.ys[k - 1];
        }
        track.xs[0] = px;
        track.ys[0] = py;
        track.count = nextCount;
      } else {
        track.xs[0] = px;
        track.ys[0] = py;
      }
    }

    // Fade finished ribbons & rebuild ribbon triangle strip vertex buffer
    let rVert = 0;
    for (let i = 0; i < MAX_RIBBONS; i++) {
      const tr = this.ribbons[i];
      if (!tr.active) continue;
      if (!seenProj.has(tr.id)) {
        tr.fade -= clampedDt * 3.8;
        if (tr.fade <= 0) {
          tr.active = false;
          tr.count = 0;
          continue;
        }
      }
      if (tr.count < 2) continue;
      for (let k = 0; k < tr.count - 1; k++) {
        const u0 = k / (tr.count - 1);
        const u1 = (k + 1) / (tr.count - 1);
        const x0 = tr.xs[k], y0 = tr.ys[k];
        const x1 = tr.xs[k + 1], y1 = tr.ys[k + 1];
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.max(0.001, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const w0 = tr.width * (1 - u0 * 0.85);
        const w1 = tr.width * (1 - u1 * 0.85);

        const pushV = (vx: number, vy: number, u: number, v: number) => {
          const p3 = rVert * 3;
          const p2 = rVert * 2;
          const p4 = rVert * 4;
          this.ribbonPositions[p3] = vx;
          this.ribbonPositions[p3 + 1] = -vy;
          this.ribbonPositions[p3 + 2] = 0;
          this.ribbonUvs[p2] = u;
          this.ribbonUvs[p2 + 1] = v;
          this.ribbonColors[p4] = tr.r;
          this.ribbonColors[p4 + 1] = tr.g;
          this.ribbonColors[p4 + 2] = tr.b;
          this.ribbonColors[p4 + 3] = tr.fade * 0.92;
          rVert++;
        };
        pushV(x0 + nx * w0, y0 + ny * w0, u0, 0);
        pushV(x0 - nx * w0, y0 - ny * w0, u0, 1);
        pushV(x1 + nx * w1, y1 + ny * w1, u1, 0);
        pushV(x1 + nx * w1, y1 + ny * w1, u1, 0);
        pushV(x0 - nx * w0, y0 - ny * w0, u0, 1);
        pushV(x1 - nx * w1, y1 - ny * w1, u1, 1);
      }
    }
    this.ribbonMesh.geometry.setDrawRange(0, rVert);
    this.ribbonMesh.visible = rVert > 0;
    if (rVert > 0) uploadPrefix(this.ribbonMesh.geometry, RIBBON_ATTRS, rVert);

    // Rebuild stepped 24fps fractal lightning / Hyper Beam rail strips
    let bVert = 0;
    const stepTick = Math.floor(t * 24);
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      bolt.life -= clampedDt;
      if (bolt.life <= 0) {
        this.bolts.splice(i, 1);
        continue;
      }
      const ratio = bolt.life / bolt.maxLife;
      const dx = bolt.x1 - bolt.x0;
      const dy = bolt.y1 - bolt.y0;
      const len = Math.max(1, Math.hypot(dx, dy));
      const perpX = -dy / len;
      const perpY = dx / len;
      const xs = this.boltXs;
      const ys = this.boltYs;
      for (let k = 0; k <= BOLT_SEGMENTS; k++) {
        const f = k / BOLT_SEGMENTS;
        const jitter = Math.sin(stepTick * 13.7 + k * 4.3 + bolt.seed) * 18 * Math.sin(f * Math.PI);
        xs[k] = bolt.x0 + dx * f + perpX * jitter;
        ys[k] = bolt.y0 + dy * f + perpY * jitter;
      }
      // Both sides of a joint share one offset (the average of its two segments), so the bolt is a
      // continuous ribbon. Separate quads left square ends and gaps, like a broken stick.
      const side = (k: number, out: { x: number; y: number }) => {
        const i0 = Math.max(0, k - 1);
        const i1 = Math.min(BOLT_SEGMENTS, k + 1);
        const tx = xs[i1] - xs[i0];
        const ty = ys[i1] - ys[i0];
        const tl = Math.max(0.001, Math.hypot(tx, ty));
        const width = (10 + ratio * 14) * (0.3 + 0.7 * (k / BOLT_SEGMENTS));
        out.x = (-ty / tl) * width;
        out.y = (tx / tl) * width;
      };
      const pushB = (vx: number, vy: number, u: number, v: number) => {
        const p3 = bVert * 3;
        const p2 = bVert * 2;
        const p4 = bVert * 4;
        this.boltPositions[p3] = vx;
        this.boltPositions[p3 + 1] = -vy;
        this.boltPositions[p3 + 2] = 0;
        this.boltUvs[p2] = u;
        this.boltUvs[p2 + 1] = v;
        this.boltColors[p4] = bolt.r;
        this.boltColors[p4 + 1] = bolt.g;
        this.boltColors[p4 + 2] = bolt.b;
        this.boltColors[p4 + 3] = ratio;
        bVert++;
      };
      const from = this.boltFrom;
      const to = this.boltTo;
      side(0, from);
      for (let k = 1; k <= BOLT_SEGMENTS && bVert + 6 <= MAX_BOLT_SEGMENTS * 6; k++) {
        side(k, to);
        const u0 = (k - 1) / BOLT_SEGMENTS;
        const u1 = k / BOLT_SEGMENTS;
        pushB(xs[k - 1] + from.x, ys[k - 1] + from.y, u0, 0);
        pushB(xs[k - 1] - from.x, ys[k - 1] - from.y, u0, 1);
        pushB(xs[k] + to.x, ys[k] + to.y, u1, 0);
        pushB(xs[k] + to.x, ys[k] + to.y, u1, 0);
        pushB(xs[k - 1] - from.x, ys[k - 1] - from.y, u0, 1);
        pushB(xs[k] - to.x, ys[k] - to.y, u1, 1);
        from.x = to.x;
        from.y = to.y;
      }
    }
    this.boltMesh.geometry.setDrawRange(0, bVert);
    this.boltMesh.visible = bVert > 0;
    if (bVert > 0) uploadPrefix(this.boltMesh.geometry, BOLT_ATTRS, bVert);

    // Advance & pack both GPU instanced particle pools (zero allocations!)
    const stepPool = (
      slots: ParticleSlot[],
      mesh: InstancedMesh,
      posBuf: Float32Array,
      colBuf: Float32Array,
      kindBuf: Float32Array,
    ) => {
      let count = 0;
      const windPush = engine.wind * 0.42;
      for (let i = 0; i < slots.length; i++) {
        const p = slots[i];
        if (!p.active) continue;
        if (clampedDt > 0) {
          p.life -= clampedDt;
          if (p.life <= 0) {
            p.active = false;
            continue;
          }
          p.vy += p.gravity * clampedDt;
          if (p.kind === 4) p.vx += windPush * clampedDt;
          const damp = Math.pow(p.drag, clampedDt * 60);
          p.vx *= damp;
          p.vy *= damp;
          p.x += p.vx * clampedDt;
          p.y += p.vy * clampedDt;
          p.rot += p.vrot * clampedDt;
        }
        const age = 1 - p.life / p.maxLife;
        const size = p.size + (p.endSize - p.size) * age;
        const fade = p.kind === 4
          ? Math.sin(Math.min(1, age * 4) * Math.PI * 0.5) * (1 - age)
          : (1 - age * age);
        const speed = p.kind === 1 ? Math.hypot(p.vx, p.vy) : 0;
        const rot = p.kind === 1 && speed > 4 ? -Math.atan2(p.vy, p.vx) : p.rot;
        const stretch = p.kind === 1 ? Math.min(4.8, 1.3 + speed * 0.011) : 1.0;

        const o = count * 4;
        posBuf[o] = p.x;
        posBuf[o + 1] = p.y;
        posBuf[o + 2] = Math.max(0.5, size);
        posBuf[o + 3] = rot;

        colBuf[o] = p.r;
        colBuf[o + 1] = p.g;
        colBuf[o + 2] = p.b;
        colBuf[o + 3] = Math.max(0, p.alpha * fade);

        kindBuf[o] = p.kind;
        kindBuf[o + 1] = age;
        kindBuf[o + 2] = p.seed;
        kindBuf[o + 3] = stretch;
        count++;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) uploadPrefix(mesh.geometry, PARTICLE_ATTRS, count);
    };

    stepPool(this.addSlots, this.addMesh, this.addPosSize, this.addColorAlpha, this.addKindAge);
    stepPool(this.alphaSlots, this.alphaMesh, this.alphaPosSize, this.alphaColorAlpha, this.alphaKindAge);
  }

  getActiveParticleCount(): number {
    return this.addMesh.count + this.alphaMesh.count;
  }

  dispose(): void {
    this.addMesh.geometry.dispose();
    (this.addMesh.material as MeshBasicNodeMaterial).dispose();
    this.alphaMesh.geometry.dispose();
    (this.alphaMesh.material as MeshBasicNodeMaterial).dispose();
    this.ribbonMesh.geometry.dispose();
    (this.ribbonMesh.material as MeshBasicNodeMaterial).dispose();
    this.boltMesh.geometry.dispose();
    (this.boltMesh.material as MeshBasicNodeMaterial).dispose();
  }
}
