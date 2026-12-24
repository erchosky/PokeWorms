import {
  Box2,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PlaneGeometry,
  RedFormat,
  RGFormat,
  SRGBColorSpace,
  type TextureNode,
  UnsignedByteType,
  Vector2,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  clamp,
  cos,
  dot,
  float,
  Fn,
  If,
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
import { type DirtyRect, TERRAIN_AIR, TERRAIN_WOOD, type TerrainMask } from '../../engine/TerrainMask';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import type { BiomeGpuConfig } from './BiomeAtmosphere';
import { MAX_GPU_LIGHTS, type GpuLightManager } from './LightManager';
import { blankTexture, type SceneGrade } from './sceneArt';

const DMG_SCALE = 4;
const DMG_W = Math.ceil(WORLD_WIDTH / DMG_SCALE);
const DMG_H = Math.ceil(WORLD_HEIGHT / DMG_SCALE);

/** World pixels per texel of the coarse coverage map (light occlusion, normals, god rays). */
const OCC_SCALE = 8;
const OCC_W = Math.ceil(WORLD_WIDTH / OCC_SCALE);
const OCC_H = Math.ceil(WORLD_HEIGHT / OCC_SCALE);

/** World pixels around an edit that the relief relights with it (reliefRegions.HALO plus filtering). */
const PAINT_HALO = 36;
/** Largest partial upload, in canvas pixels per side. Bigger edits upload the whole picture. */
const STAGING_MAX = 2048;

interface HotCrater {
  x: number;
  y: number;
  r: number;
  heat: number;
}

/**
 * The destructible ground of Ultra.
 *
 * It draws the very same picture as High (the painted, relief-lit canvas at two pixels per world
 * pixel) and the GPU adds what a flat canvas cannot have: moving lights with occlusion, cooling
 * crater rims, a recessed back wall behind excavations, rain sheen, lightning and caustics.
 *
 * It used to rebuild the ground procedurally from the 1x collision mask, with over fifty texture
 * reads per pixel: blocky edges, bridges without planks, murky colours, and most of the frame time.
 */
export class TerrainGpuLayer {
  readonly mesh: Mesh;
  /** The painted ground. Water samples it too, for its reflection. */
  readonly paintNode: TextureNode;
  /** Solid coverage per 8x8 block, filtered linearly: 41 kB that stay in the texture cache. */
  readonly occlusionTexture: DataTexture;
  private paintTexture: CanvasTexture | null = null;
  private paintVersion = -1;
  private paintWidth = 0;
  /** Union of the edits since the last upload, in world pixels. */
  private edited: DirtyRect | null = null;
  private staging: { ctx: CanvasRenderingContext2D; tex: CanvasTexture } | null = null;
  private readonly copyBox = new Box2();
  private readonly copyTo = new Vector2();
  private readonly blank = blankTexture();
  private readonly occlusionBytes = new Uint8Array(OCC_W * OCC_H);
  private occlusionDirty = true;

  /** R = heat of fresh craters, G = where the ground was at the start of the match. */
  private readonly damageTexture: DataTexture;
  private readonly damageBytes = new Uint8Array(DMG_W * DMG_H * 2);
  private damageDirty = true;
  private readonly hotCraters: HotCrater[] = [];

  private readonly uSunColor = uniform(new Color(0xfff1c9));
  private readonly uBackwallColor = uniform(new Color(0x2a1f18));
  private readonly uWetness = uniform(0.0);
  private readonly uTime = uniform(0.0);
  private readonly uWaterLevel = uniform(980.0);
  private readonly uHeatColor = uniform(new Color(0xff6b1a));

  constructor(lights: GpuLightManager, grade: SceneGrade) {
    const dataTexture = (bytes: Uint8Array, w: number, h: number, format: typeof RedFormat | typeof RGFormat) => {
      const tex = new DataTexture(bytes, w, h, format, UnsignedByteType);
      tex.minFilter = tex.magFilter = LinearFilter;
      tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
      tex.flipY = false;
      tex.needsUpdate = true;
      return tex;
    };
    this.occlusionTexture = dataTexture(this.occlusionBytes, OCC_W, OCC_H, RedFormat);
    this.damageTexture = dataTexture(this.damageBytes, DMG_W, DMG_H, RGFormat);
    this.paintNode = texture(this.blank);

    const occNode = texture(this.occlusionTexture);
    const dmgNode = texture(this.damageTexture);
    const texel = vec2(1.0 / WORLD_WIDTH, 1.0 / WORLD_HEIGHT);
    const lod0 = float(0);
    const solidNear = (p: Node<'vec2'>) =>
      vec4(occNode.sample(clamp(p, vec2(0.0), vec2(1.0))).level(lod0)).r;

    const terrainFrag = Fn(() => {
      // PlaneGeometry UV grows upwards; the world and the canvas grow downwards
      const wUv = vec2(uv().x, float(1.0).sub(uv().y));
      const wPos = wUv.mul(vec2(WORLD_WIDTH, WORLD_HEIGHT));
      const paint = vec4(this.paintNode.sample(wUv));
      const solid = paint.a;
      const dmg = vec4(dmgNode.sample(wUv));

      // Outward normal and exposure from the coarse coverage: enough to shape moving lights
      const west = solidNear(wUv.add(vec2(-10, 0).mul(texel)));
      const east = solidNear(wUv.add(vec2(10, 0).mul(texel)));
      const north = solidNear(wUv.add(vec2(0, -10).mul(texel)));
      const south = solidNear(wUv.add(vec2(0, 10).mul(texel)));
      const rim = clamp(float(4.0).sub(west.add(east).add(north).add(south)).mul(0.6), float(0.0), float(1.0));
      const normal = normalize(vec3(west.sub(east), south.sub(north), float(0.55)));
      const up = clamp(south.sub(north), float(0.0), float(1.0));

      const base = grade.apply(paint.rgb);
      let lit: Node<'vec3'> = base.mul(float(1.0).sub(this.uWetness.mul(0.14)));
      lit = lit.add(this.uSunColor.mul(this.uWetness.mul(up).mul(0.06)));
      lit = lit.add(vec3(0.75, 0.88, 1.0).mul(lights.uLightningFlash).mul(up.mul(0.4).add(0.08)));

      // Moving lights. Idle slots cost nothing: the branch reads a uniform.
      const dyn = vec3(0.0).toVar();
      Loop({ start: 0, end: MAX_GPU_LIGHTS, type: 'int', condition: '<' }, ({ i }) => {
        const lPos = lights.uLightPos.element(i) as unknown as Node<'vec4'>;
        const lCol = lights.uLightCol.element(i) as unknown as Node<'vec4'>;
        If(lPos.w.greaterThan(0.003), () => {
          const delta = vec2(lPos.x.sub(wPos.x), lPos.y.sub(wPos.y));
          const dist = max(float(1.0), delta.length());
          const atten = clamp(float(1.0).sub(dist.div(max(float(1.0), lPos.z))), float(0.0), float(1.0));
          If(atten.greaterThan(0.0), () => {
            // Hills block the glow of what burns behind them
            const step = delta.mul(texel);
            const blocked = clamp(
              solidNear(wUv.add(step.mul(0.25))).add(solidNear(wUv.add(step.mul(0.5)))).add(solidNear(wUv.add(step.mul(0.75)))).mul(0.34),
              float(0.0), float(0.94),
            );
            const visible = float(1.0).sub(blocked.mul(float(1.0).sub(rim.mul(0.55))));
            const dir = normalize(vec3(delta.x.div(dist), delta.y.negate().div(dist), float(0.5)));
            const facing = max(float(0.22), dot(normal, dir));
            dyn.addAssign(lCol.rgb.mul(atten.mul(atten).mul(lPos.w).mul(visible))
              .mul(paint.rgb.mul(facing.mul(1.9)).add(vec3(rim.mul(facing).mul(0.05)))));
          });
        });
      });
      lit = lit.add(dyn);

      // Fresh craters glow along their lip and cool down (above 1.05 it feeds the bloom)
      const glow = dmg.r.mul(smoothstep(0.06, 0.5, rim));
      const flicker = float(0.82).add(sin(this.uTime.mul(14.0).add(wPos.x.mul(0.17)).add(wPos.y.mul(0.11))).mul(0.18));
      lit = lit.add(mix(this.uHeatColor, vec3(1.85, 1.55, 0.72), smoothstep(0.55, 0.98, glow))
        .mul(glow.mul(glow).mul(1.7).mul(flicker)));

      // Caustics on the submerged ground
      const below = smoothstep(this.uWaterLevel.sub(2.0), this.uWaterLevel.add(24.0), wPos.y);
      const caustA = sin(wPos.x.mul(0.055).add(this.uTime.mul(2.3)).add(sin(wPos.y.mul(0.04).sub(this.uTime.mul(1.7))).mul(2.0)));
      const caustB = cos(wPos.x.mul(0.038).sub(this.uTime.mul(1.9)).add(wPos.y.mul(0.045)));
      const caustics = pow(max(0.0001, caustA.mul(caustB).mul(0.5).add(0.5)), 4.0);
      const depth = clamp(wPos.y.sub(this.uWaterLevel).div(180.0), 0.0, 1.0);
      lit = mix(lit,
        lit.mul(vec3(0.48, 0.76, 0.95)).add(vec3(0.16, 0.4, 0.52).mul(caustics).mul(float(1.0).sub(depth))),
        below.mul(0.72));

      // Recessed wall where the ground stood at the start of the match, shaded by the lip above it.
      // Only full texels count: at the edge of the original outline it drew a halo around every hill.
      const wall = smoothstep(0.8, 1.0, dmg.g).mul(float(1.0).sub(solid));
      const lip = clamp(solidNear(wUv.add(vec2(-8, -14).mul(texel))).mul(0.8), float(0.0), float(0.75));
      const wallColor = this.uBackwallColor.mul(float(1.0).sub(lip)).add(dyn.mul(0.3));
      return vec4(mix(wallColor, lit, smoothstep(0.05, 0.6, solid)), max(solid, wall.mul(0.5)));
    });

    const terrainOut = terrainFrag().toVar();
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.colorNode = terrainOut.rgb;
    material.opacityNode = terrainOut.a;

    // World (0,0) is the top left corner of the quad
    this.mesh = new Mesh(new PlaneGeometry(WORLD_WIDTH, WORLD_HEIGHT), material);
    this.mesh.position.set(WORLD_WIDTH * 0.5, -WORLD_HEIGHT * 0.5, 0);
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
  }

  /** Copies the edited part of the picture through a small canvas; false when it does not fit. */
  private uploadEdit(renderer: WebGPURenderer, canvas: HTMLCanvasElement, target: CanvasTexture, rect: DirtyRect): boolean {
    const k = canvas.width / WORLD_WIDTH;
    const x = Math.max(0, Math.floor((rect.minX - PAINT_HALO) * k));
    const y = Math.max(0, Math.floor((rect.minY - PAINT_HALO) * k));
    const w = Math.min(canvas.width, Math.ceil((rect.maxX + PAINT_HALO + 1) * k)) - x;
    const h = Math.min(canvas.height, Math.ceil((rect.maxY + PAINT_HALO + 1) * k)) - y;
    if (w <= 0 || h <= 0) return true;
    if (w > STAGING_MAX || h > STAGING_MAX) return false;
    const side = Math.max(w, h) <= 512 ? 512 : Math.max(w, h) <= 1024 ? 1024 : STAGING_MAX;
    if (!this.staging || this.staging.ctx.canvas.width < side) {
      this.staging?.tex.dispose();
      const c = document.createElement('canvas');
      c.width = c.height = side;
      const ctx = c.getContext('2d');
      if (!ctx) return false;
      this.staging = { ctx, tex: this.canvasTexture(c) };
    }
    const { ctx, tex } = this.staging;
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
    tex.needsUpdate = true;
    this.copyBox.min.set(0, 0);
    this.copyBox.max.set(w, h);
    renderer.copyTextureToTexture(tex, target, this.copyBox, this.copyTo.set(x, y));
    return true;
  }

  private canvasTexture(canvas: HTMLCanvasElement): CanvasTexture {
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    tex.minFilter = tex.magFilter = LinearFilter;
    tex.generateMipmaps = false;
    tex.flipY = false;
    return tex;
  }

  /**
   * Uploads the painted ground when it changed. An explosion only sends the piece around it: the
   * whole picture is 42 MB, and a chain of craters sent it every frame.
   */
  setPaint(renderer: WebGPURenderer, canvas: HTMLCanvasElement, version: number): void {
    if (canvas.width === 0) return;
    if (!this.paintTexture || this.paintTexture.image !== canvas || this.paintWidth !== canvas.width) {
      this.paintTexture?.dispose();
      this.paintTexture = this.canvasTexture(canvas);
      this.paintNode.value = this.paintTexture;
      this.paintWidth = canvas.width;
    } else if (version !== this.paintVersion) {
      if (!this.edited || !this.uploadEdit(renderer, canvas, this.paintTexture, this.edited)) this.paintTexture.needsUpdate = true;
    }
    this.edited = null;
    this.paintVersion = version;
  }

  /** Match start, biome switch or full restore. */
  syncFullMask(mask: TerrainMask): void {
    const src = mask.data;
    this.edited = null;
    this.rebuildOcclusion(src, 0, 0, OCC_W - 1, OCC_H - 1);
    this.damageBytes.fill(0);
    this.hotCraters.length = 0;
    for (let dy = 0; dy < DMG_H; dy++) {
      const row = Math.min(WORLD_HEIGHT - 1, dy * DMG_SCALE + 2) * WORLD_WIDTH;
      for (let dx = 0; dx < DMG_W; dx++) {
        // A broken bridge leaves open air, not a wall behind it
        const mat = src[row + Math.min(WORLD_WIDTH - 1, dx * DMG_SCALE + 2)];
        this.damageBytes[(dy * DMG_W + dx) * 2 + 1] = mat !== TERRAIN_AIR && mat !== TERRAIN_WOOD ? 255 : 0;
      }
    }
    this.damageDirty = true;
  }

  /** A crater, beam, dig, girder or chunk changed this part of the map. */
  syncDirtyRect(mask: TerrainMask, rect: DirtyRect, applyScorch: boolean): void {
    const x0 = Math.max(0, rect.minX | 0);
    const y0 = Math.max(0, rect.minY | 0);
    const x1 = Math.min(WORLD_WIDTH - 1, rect.maxX | 0);
    const y1 = Math.min(WORLD_HEIGHT - 1, rect.maxY | 0);
    if (x0 > x1 || y0 > y1) return;
    const e = this.edited;
    this.edited = e
      ? { minX: Math.min(e.minX, x0), minY: Math.min(e.minY, y0), maxX: Math.max(e.maxX, x1), maxY: Math.max(e.maxY, y1) }
      : { minX: x0, minY: y0, maxX: x1, maxY: y1 };
    this.rebuildOcclusion(
      mask.data,
      Math.floor(x0 / OCC_SCALE), Math.floor(y0 / OCC_SCALE),
      Math.floor(x1 / OCC_SCALE), Math.floor(y1 / OCC_SCALE),
    );
    if (applyScorch) {
      this.stampHeat((x0 + x1) * 0.5, (y0 + y1) * 0.5, Math.max(16, Math.hypot(x1 - x0, y1 - y0) * 0.42));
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

  private stampHeat(cx: number, cy: number, radius: number): void {
    const r = radius + 24;
    const dx0 = Math.max(0, Math.floor((cx - r) / DMG_SCALE));
    const dy0 = Math.max(0, Math.floor((cy - r) / DMG_SCALE));
    const dx1 = Math.min(DMG_W - 1, Math.ceil((cx + r) / DMG_SCALE));
    const dy1 = Math.min(DMG_H - 1, Math.ceil((cy + r) / DMG_SCALE));
    for (let dy = dy0; dy <= dy1; dy++) {
      const wy = dy * DMG_SCALE + 2 - cy;
      for (let dx = dx0; dx <= dx1; dx++) {
        const falloff = 1 - Math.hypot(dx * DMG_SCALE + 2 - cx, wy) / r;
        if (falloff <= 0) continue;
        const p = (dy * DMG_W + dx) * 2;
        this.damageBytes[p] = Math.max(this.damageBytes[p], Math.round(falloff * 255));
      }
    }
    this.hotCraters.push({ x: cx, y: cy, r, heat: 1.0 });
    if (this.hotCraters.length > 16) this.hotCraters.shift();
    this.damageDirty = true;
  }

  update(config: BiomeGpuConfig, time: number, dt: number, waterLevel: number, wetness: number): void {
    this.uSunColor.value.copy(config.sunColor);
    this.uBackwallColor.value.copy(config.backwallColor);
    this.uWetness.value = wetness;
    this.uTime.value = time;
    this.uWaterLevel.value = waterLevel;

    // Crater rims cool down over about 5 seconds
    if (dt > 0 && this.hotCraters.length > 0) {
      const step = Math.max(1, Math.round(dt * 48));
      for (let i = this.hotCraters.length - 1; i >= 0; i--) {
        const hc = this.hotCraters[i];
        hc.heat -= dt * 0.22;
        const dx0 = Math.max(0, Math.floor((hc.x - hc.r) / DMG_SCALE));
        const dy0 = Math.max(0, Math.floor((hc.y - hc.r) / DMG_SCALE));
        const dx1 = Math.min(DMG_W - 1, Math.ceil((hc.x + hc.r) / DMG_SCALE));
        const dy1 = Math.min(DMG_H - 1, Math.ceil((hc.y + hc.r) / DMG_SCALE));
        const cold = hc.heat <= 0;
        let anyHot = false;
        for (let dy = dy0; dy <= dy1; dy++) {
          for (let dx = dx0; dx <= dx1; dx++) {
            const p = (dy * DMG_W + dx) * 2;
            const cur = this.damageBytes[p];
            if (cur === 0) continue;
            const next = cold ? 0 : Math.max(0, cur - step);
            this.damageBytes[p] = next;
            if (next > 0) anyHot = true;
          }
        }
        if (!anyHot) this.hotCraters.splice(i, 1);
      }
      this.damageDirty = true;
    }

    if (this.occlusionDirty) this.occlusionTexture.needsUpdate = true;
    if (this.damageDirty) this.damageTexture.needsUpdate = true;
    this.occlusionDirty = this.damageDirty = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.damageTexture.dispose();
    this.occlusionTexture.dispose();
    this.paintTexture?.dispose();
    this.staging?.tex.dispose();
    this.blank.dispose();
  }
}
