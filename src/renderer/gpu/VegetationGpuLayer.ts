import {
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  type Node,
  PlaneGeometry,
  Vector3,
  Vector4,
} from 'three/webgpu';
import {
  attribute,
  clamp,
  float,
  Fn,
  max,
  mix,
  positionLocal,
  sin,
  smoothstep,
  uniform,
  uniformArray,
  uv,
} from 'three/tsl';
import type { BiomeId } from '../../data/biomes';
import { TERRAIN_ICE, TERRAIN_ROCK, TERRAIN_WOOD, type DirtyRect, type TerrainMask } from '../../engine/TerrainMask';
import { biomeHabitat, groundPatchNoise } from '../biomeHabitat';
import type { GameEngine } from '../../engine/GameEngine';
import type { BiomeGpuConfig } from './BiomeAtmosphere';

const MAX_BLADES_PER_LAYER = 700;
const MAX_PUSHERS = 4;

interface BladeAnchor {
  x: number;
  y: number;
  height: number;
  width: number;
  lean: number;
  phase: number;
  alive: boolean;
}

const dummyMat = new Matrix4();
const dummyPos = new Vector3();
const dummyScale = new Vector3();

/**
 * Double-layer GPU Instanced Vegetation (Rear Z=-6 + Front Z=+14 over worms' feet):
 * - Up to 1,400 blades in just 2 draw calls (`InstancedMesh`).
 * - Vertex shader sways smoothly with `engine.wind`, ambient gusts, nearby worm footsteps,
 *   and explosion shockwaves!
 * - Automatically culls destroyed blades when craters carve away their supporting terrain.
 */
export class VegetationGpuLayer {
  readonly backGroup = new Group();
  readonly frontGroup = new Group();

  private readonly backMesh: InstancedMesh;
  private readonly frontMesh: InstancedMesh;
  private readonly backPhases: Float32Array;
  private readonly frontPhases: Float32Array;
  private readonly backAnchors: BladeAnchor[] = [];
  private readonly frontAnchors: BladeAnchor[] = [];
  /** Habitat the anchors were grown for; a biome or seed change regrows them on the next update. */
  private biome: BiomeId = 'kanto_meadow';
  private seed = 0;
  private lastMask: TerrainMask | null = null;
  private lastDensity = 0;

  private readonly uBaseColor = uniform(new Color(0x2f6e22));
  private readonly uTipColor = uniform(new Color(0xbef264));
  private readonly uSunColor = uniform(new Color(0xfff1c9));
  private readonly uTime = uniform(0.0);
  private readonly uWind = uniform(0.0);
  private readonly uLush = uniform(1.0);
  private readonly uLayerShade = uniform(1.0);
  private readonly uBackLayerShade = uniform(0.62);

  // Up to 4 dynamic pushers: (worldX, worldY, radius, strength) from walking worms & blast waves
  private readonly pusherData: Vector4[] = Array.from({ length: MAX_PUSHERS }, () => new Vector4(-9999, -9999, 1, 0));
  private readonly uPushers = uniformArray(this.pusherData, 'vec4');
  private blastPulse = { x: -9999, y: -9999, r: 1, strength: 0 };

  constructor() {
    // Tapered blade quad baked into local vertex geometry (never multiply world-space positionLocal.x in shader!)
    const geoBack = new PlaneGeometry(1, 1, 1, 3);
    geoBack.translate(0, 0.5, 0);
    const posAttr = geoBack.getAttribute('position');
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i); // 0 at base, 1 at tip
      const taper = 1.0 - y * 0.9;
      posAttr.setX(i, posAttr.getX(i) * taper);
    }
    posAttr.needsUpdate = true;
    const geoFront = geoBack.clone();

    this.backPhases = new Float32Array(MAX_BLADES_PER_LAYER * 3); // (worldX, worldY, phase)
    this.frontPhases = new Float32Array(MAX_BLADES_PER_LAYER * 3);
    geoBack.setAttribute('aAnchor', new InstancedBufferAttribute(this.backPhases, 3));
    geoFront.setAttribute('aAnchor', new InstancedBufferAttribute(this.frontPhases, 3));

    const makeMat = (shadeUniform: typeof this.uLayerShade) => {
      const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      const aAnchor = attribute('aAnchor', 'vec3');

      mat.positionNode = Fn(() => {
        // In Three.js r187 NodeMaterial, instancedMesh() already transformed positionLocal into world space!
        const pos = positionLocal.toVar();
        const tipWeight = clamp(uv().y, float(0.0), float(1.0));
        const bendSq = tipWeight.mul(tipWeight);

        const phase = aAnchor.z;
        const wx = aAnchor.x;
        const wy = aAnchor.y;

        // Wind + organic gust sway in world pixels (base stays planted, tips bend smoothly)
        const gust = sin(this.uTime.mul(2.4).add(wx.mul(0.025)).add(phase)).mul(2.8)
          .add(sin(this.uTime.mul(5.1).add(phase.mul(2.3))).mul(1.1));
        const windLean = clamp(this.uWind.mul(0.065), float(-6.5), float(6.5));
        const totalSway = gust.add(windLean).mul(this.uLush).mul(bendSq);

        // Reactive bend away from footsteps & blast shockwaves (in world pixels)
        const p0 = this.uPushers.element(0) as unknown as Node<'vec4'>;
        const p1 = this.uPushers.element(1) as unknown as Node<'vec4'>;
        const p2 = this.uPushers.element(2) as unknown as Node<'vec4'>;
        const p3 = this.uPushers.element(3) as unknown as Node<'vec4'>;
        const pushFrom = (p: Node<'vec4'>) => {
          const dx = wx.sub(p.x);
          const dy = wy.sub(p.y);
          const d = max(float(1.0), dx.mul(dx).add(dy.mul(dy)).sqrt());
          const fall = clamp(float(1.0).sub(d.div(max(float(1.0), p.z))), float(0.0), float(1.0));
          const dir = clamp(dx.div(max(float(6.0), d)), float(-1.0), float(1.0));
          return dir.mul(fall).mul(fall).mul(p.w).mul(7.0);
        };
        const react = pushFrom(p0).add(pushFrom(p1)).add(pushFrom(p2)).add(pushFrom(p3)).mul(bendSq);

        pos.x.addAssign(totalSway.add(react));
        return pos;
      })();

      mat.colorNode = Fn(() => {
        const vUv = uv();
        const col = mix(this.uBaseColor, this.uTipColor, smoothstep(0.15, 0.92, vUv.y))
          .mul(shadeUniform);
        const edgeHighlight = smoothstep(0.68, 0.96, vUv.y).mul(0.16);
        return col.add(this.uSunColor.mul(edgeHighlight));
      })();
      mat.opacityNode = Fn(() => {
        const vUv = uv();
        return smoothstep(0.0, 0.08, vUv.y).mul(smoothstep(1.0, 0.94, vUv.y)).mul(0.92);
      })();

      return mat;
    };

    this.backMesh = new InstancedMesh(geoBack, makeMat(this.uBackLayerShade), MAX_BLADES_PER_LAYER);
    this.frontMesh = new InstancedMesh(geoFront, makeMat(this.uLayerShade), MAX_BLADES_PER_LAYER);
    this.backMesh.count = 0;
    this.frontMesh.count = 0;
    this.backMesh.frustumCulled = false;
    this.frontMesh.frustumCulled = false;
    this.backMesh.renderOrder = 4;
    this.frontMesh.renderOrder = 18;

    this.backGroup.position.z = -6;
    this.backGroup.add(this.backMesh);
    this.frontGroup.position.z = 14;
    this.frontGroup.add(this.frontMesh);
  }

  /**
   * Populate double-layer terrain surface vegetation anchors from TerrainMask.
   * Grass only grows where the biome supports it (none on lava rock, snow or cavern stone), never
   * on indestructible rock, ice, wood or steep faces, and in clumps with bare ground between them.
   */
  rebuildFromMask(mask: TerrainMask, waterLevel: number, density: number): void {
    this.lastMask = mask;
    this.lastDensity = density;
    this.backAnchors.length = 0;
    this.frontAnchors.length = 0;
    const habitat = biomeHabitat(this.biome).grass;
    const growth = density * habitat.density;
    if (growth <= 0) {
      this.backMesh.count = 0;
      this.frontMesh.count = 0;
      return;
    }

    const stride = Math.max(8, Math.round(11 / Math.max(0.25, growth)));
    for (let x = 18; x < mask.width - 18; x += stride + (x % 7)) {
      const y = mask.findSurfaceY(x, 20, waterLevel - 14);
      if (y === null) continue;
      const mat = mask.get(x, y);
      if (mat === TERRAIN_WOOD || mat === TERRAIN_ROCK || mat === TERRAIN_ICE) continue;
      if (!mask.isSolid(x - 3, y + 4) || !mask.isSolid(x + 3, y + 4)) continue;
      // Steep faces and cliff lips stay bare: blades only stand on walkable ground.
      const yl = mask.findSurfaceY(x - 6, y - 14, y + 14);
      const yr = mask.findSurfaceY(x + 6, y - 14, y + 14);
      if (yl === null || yr === null || Math.abs(yl - yr) > 9) continue;
      // Clumps: skip bare stretches and shorten blades towards the edge of each patch.
      const patch = groundPatchNoise(x, this.seed);
      if (patch < habitat.bareness) continue;
      const edge = Math.min(1, (patch - habitat.bareness) / 0.18);
      const grow = habitat.height * (0.45 + 0.55 * edge);

      const hash = ((x * 2654435761) >>> 0) % 1000 / 1000;
      // Back tuft (2 blades)
      for (let b = 0; b < 2 && this.backAnchors.length < MAX_BLADES_PER_LAYER; b++) {
        this.backAnchors.push({
          x: x + (b === 0 ? -3 : 3),
          y: y + 2,
          height: (11 + ((x * 13 + b * 7) % 12)) * grow,
          width: 4.2 + (b * 0.8),
          lean: (b === 0 ? -0.18 : 0.16) + (hash - 0.5) * 0.14,
          phase: (x * 0.07 + b * 1.9) % 6.283,
          alive: true,
        });
      }
      // Front overlapping tuft (1-2 slightly shorter blades over characters' feet)
      if ((x % 2 === 0 || growth >= 0.9) && this.frontAnchors.length < MAX_BLADES_PER_LAYER) {
        this.frontAnchors.push({
          x: x + ((x % 5) - 2),
          y: y + 3,
          height: (7 + ((x * 17) % 8)) * grow,
          width: 3.4,
          lean: (hash - 0.5) * 0.28,
          phase: (x * 0.11 + 2.4) % 6.283,
          alive: true,
        });
      }
    }

    this.uploadLayer(this.backMesh, this.backAnchors, this.backPhases);
    this.uploadLayer(this.frontMesh, this.frontAnchors, this.frontPhases);
  }

  /** Remove vegetation anchors whose supporting ground was carved away in a DirtyRect. */
  pruneInRect(mask: TerrainMask, rect: DirtyRect): void {
    const check = (list: BladeAnchor[]) => {
      let dirty = false;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a.alive) continue;
        if (a.x < rect.minX - 6 || a.x > rect.maxX + 6 || a.y < rect.minY - 6 || a.y > rect.maxY + 6) continue;
        if (!mask.isSolid(a.x, a.y + 2)) {
          a.alive = false;
          dirty = true;
        }
      }
      return dirty;
    };
    const changedBack = check(this.backAnchors);
    const changedFront = check(this.frontAnchors);
    if (changedBack) this.uploadLayer(this.backMesh, this.backAnchors, this.backPhases);
    if (changedFront) this.uploadLayer(this.frontMesh, this.frontAnchors, this.frontPhases);
  }

  triggerBlastImpulse(x: number, y: number, radius: number): void {
    this.blastPulse.x = x;
    this.blastPulse.y = y;
    this.blastPulse.r = Math.max(120, radius * 3.4);
    this.blastPulse.strength = 1.85;
  }

  private uploadLayer(mesh: InstancedMesh, anchors: readonly BladeAnchor[], phaseBuf: Float32Array): void {
    let count = 0;
    for (let i = 0; i < anchors.length && count < MAX_BLADES_PER_LAYER; i++) {
      const a = anchors[i];
      if (!a.alive) continue;
      dummyPos.set(a.x, -a.y, 0);
      dummyScale.set(a.width, a.height, 1);
      dummyMat.makeRotationZ(a.lean);
      dummyMat.scale(dummyScale);
      dummyMat.setPosition(dummyPos);
      mesh.setMatrixAt(count, dummyMat);
      phaseBuf[count * 3] = a.x;
      phaseBuf[count * 3 + 1] = a.y;
      phaseBuf[count * 3 + 2] = a.phase;
      count++;
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    const attr = mesh.geometry.getAttribute('aAnchor') as InstancedBufferAttribute;
    attr.needsUpdate = true;
  }

  update(engine: GameEngine, config: BiomeGpuConfig, dt: number): void {
    if (engine.config.biome !== this.biome || engine.config.seed !== this.seed) {
      this.biome = engine.config.biome;
      this.seed = engine.config.seed;
      if (this.lastMask) this.rebuildFromMask(engine.terrain, engine.waterLevel, this.lastDensity);
    }
    this.uBaseColor.value.copy(config.vegBaseColor);
    this.uTipColor.value.copy(config.vegTipColor);
    this.uSunColor.value.copy(config.sunColor);
    this.uTime.value = engine.elapsedTime;
    this.uWind.value = engine.wind;
    this.uLush.value = config.vegLush ? 1.0 : 0.14;

    if (dt > 0 && this.blastPulse.strength > 0) {
      this.blastPulse.strength = Math.max(0, this.blastPulse.strength - dt * 3.2);
    }

    // Slot 0: active blast shockwave impulse; Slots 1..3: nearest moving/active worms
    let slot = 0;
    if (this.blastPulse.strength > 0.02) {
      this.pusherData[slot++].set(this.blastPulse.x, this.blastPulse.y, this.blastPulse.r, this.blastPulse.strength);
    }
    const activeId = engine.activeWormId;
    for (let i = 0; i < engine.worms.length && slot < MAX_PUSHERS; i++) {
      const w = engine.worms[i];
      if (!w.alive || !w.grounded) continue;
      if (w.id === activeId || Math.abs(w.vx) > 8) {
        this.pusherData[slot++].set(w.x, w.y + 10, 34, 0.95);
      }
    }
    while (slot < MAX_PUSHERS) {
      this.pusherData[slot++].set(-9999, -9999, 1, 0);
    }
  }

  dispose(): void {
    this.backMesh.geometry.dispose();
    (this.backMesh.material as MeshBasicNodeMaterial).dispose();
    this.frontMesh.geometry.dispose();
    (this.frontMesh.material as MeshBasicNodeMaterial).dispose();
  }
}
