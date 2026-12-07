import { BiomeDef, BiomeId, getBiomeById } from '../data/biomes';
import { getTypeEffectiveness } from '../data/typeChart';
import { getWeaponById } from '../data/weapons';
import { getWeatherById, WeatherId } from '../data/weather';
import { GameEngine } from '../engine/GameEngine';
import { SURFACE_ZONE_META } from '../engine/SurfaceZoneManager';
import {
  CrateEntity,
  EngineEvent,
  FallingTerrainChunk,
  LastShotRecord,
  SurfaceZoneEntity,
  TimeOfDay,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WORM_HALF_H,
  WORM_HALF_W,
} from '../engine/types';
import {
  DirtyRect,
  TERRAIN_HARD,
  TERRAIN_ICE,
  TERRAIN_SOFT,
  TERRAIN_WOOD,
  TerrainMask,
} from '../engine/TerrainMask';
import { assetLoader } from './AssetLoader';
import { ParticleSystem } from './ParticleSystem';
import { TerrainVisuals } from './TerrainVisuals';
import { WeaponRenderer } from './WeaponRenderer';
import { TombstoneStyle, WormDrawOptions, WormRenderer } from './WormRenderer';

const OUTLINE = '#141416';
const TEAM_SHAPES: readonly ('▲' | '●' | '■' | '◆')[] = ['▲', '●', '■', '◆'];

export type PhotoFilterId = 'none' | 'comic' | 'retro' | 'noir' | 'sunset';

// Static pre-allocated effectiveness hints (zero heap allocations per enemy per frame!)
const EFF_HINTS = {
  superOff: { label: '×1.75 SÚPER', color: '#FACC15', highlight: false },
  superOn: { label: '×1.75 SÚPER', color: '#FACC15', highlight: true },
  weakOff: { label: '×0.6 POCO', color: '#94A3B8', highlight: false },
  weakOn: { label: '×0.6 POCO', color: '#94A3B8', highlight: true },
  immuneOff: { label: '×0.35 RESISTE', color: '#F87171', highlight: false },
  immuneOn: { label: '×0.35 RESISTE', color: '#F87171', highlight: true },
} as const;

export class CanvasRenderer {
  readonly terrainVisuals: TerrainVisuals;
  readonly particles: ParticleSystem;
  hoverWorldX: number | null = null;
  hoverWorldY: number | null = null;
  speechBubbleScale: number = 1.0;
  colorblindMode: boolean = false;
  photoFilter: PhotoFilterId = 'none';
  overheadMode: 'always' | 'aiming' = 'always';
  tombstoneStyle: TombstoneStyle = 'pokeball';
  shotTrailStyle: 'classic' | 'rainbow' | 'ember' | 'plasma' = 'classic';
  private lightFlashes: { x: number; y: number; r: number; life: number; maxLife: number; color: string }[] = [];
  private bgTimeOfDay: TimeOfDay = 'day';
  private lastTrailEmit = new Map<string, number>();
  private teamColorMap = new Map<string, string>();
  private teamShapeMap = new Map<string, '▲' | '●' | '■' | '◆'>();
  private skidEmitCooldown = new Map<string, number>();
  private mutedPlayerIds = new Set<string>();
  private chunkSprites = new Map<string, HTMLCanvasElement>();

  setMutedPlayerIds(ids: readonly string[]): void {
    this.mutedPlayerIds.clear();
    for (let i = 0; i < ids.length; i++) {
      this.mutedPlayerIds.add(ids[i]);
    }
  }

  // Cached sky & parallax layers (zero per-frame gradient or sin/cos hill allocations!)
  private bgCanvas: HTMLCanvasElement | null = null;
  private bgBiomeId: BiomeId | null = null;
  private bgWidth: number = 0;
  private bgHeight: number = 0;
  private bgDpr: number = 1;
  private farHillCanvas: HTMLCanvasElement | null = null;
  private midHillCanvas: HTMLCanvasElement | null = null;

  dispose(): void {
    this.terrainVisuals.dispose();
    if (this.bgCanvas) {
      this.bgCanvas.width = 0;
      this.bgCanvas.height = 0;
      this.bgCanvas = null;
    }
    if (this.farHillCanvas) {
      this.farHillCanvas.width = 0;
      this.farHillCanvas.height = 0;
      this.farHillCanvas = null;
    }
    if (this.midHillCanvas) {
      this.midHillCanvas.width = 0;
      this.midHillCanvas.height = 0;
      this.midHillCanvas = null;
    }
    for (const c of this.chunkSprites.values()) {
      c.width = 0;
      c.height = 0;
    }
    this.chunkSprites.clear();
  }
  private hillBiomeId: BiomeId | null = null;
  private hillBandH: number = 0;

  // Cached downscaled minimap terrain (rebuilt ONLY when terrain visuals change!)
  private minimapTerrainCanvas: HTMLCanvasElement | null = null;
  private minimapTerrainVersion: number = -1;
  private minimapW: number = 0;
  private minimapH: number = 0;
  private lastTrailPruneAt: number = 0;

  // Cached teleport validity (only recompute when cursor moves >= 3px!)
  private lastTeleCheckX: number = -9999;
  private lastTeleCheckY: number = -9999;
  private lastTeleValid: boolean = false;

  // Reusable options object so we never allocate per-worm per-frame
  private readonly wormDrawOpts: WormDrawOptions = {
    x: 0,
    y: 0,
    facing: 1,
    aimAngle: 0,
    skinId: 'charizorm',
    animState: 'idle',
    walkCycle: 0,
    slopeAngle: 0,
    hp: 100,
    maxHp: 100,
    isCharging: false,
    airSpinAngle: 0,
    hurtTimer: 0,
    skidding: false,
    dyingPhase: 'none',
    dyingTimer: 0,
    status: undefined,
    time: 0,
    teamColor: '#FACC15',
    name: '',
    ownerName: undefined,
    botControlled: false,
    disconnected: false,
    showOverhead: true,
    isActive: false,
  };

  constructor() {
    this.terrainVisuals = new TerrainVisuals(WORLD_WIDTH, WORLD_HEIGHT);
    this.particles = new ParticleSystem();
  }

  syncTerrain(engine: GameEngine): void {
    assetLoader.preloadMatchAssets(engine.config.biome);
    this.terrainVisuals.rebuildFromMask(
      engine.terrain,
      engine.config.biome,
      engine.config.seed,
    );
    this.particles.clear();
    this.particles.initAmbient(engine.config.biome);
    this.particles.setTerrainCollisionCheck((x, y) => engine.terrain.isSolid(x, y));
    this.lastTrailEmit.clear();
    this.skidEmitCooldown.clear();
    this.chunkSprites.clear();
    this.lightFlashes.length = 0;
    this.teamColorMap.clear();
    this.teamShapeMap.clear();
    for (let i = 0; i < engine.teams.length; i++) {
      const tm = engine.teams[i];
      this.teamColorMap.set(tm.id, tm.color);
      this.teamShapeMap.set(tm.id, TEAM_SHAPES[i % TEAM_SHAPES.length]);
    }
  }

  handleTerrainRegionDirty(mask: TerrainMask, rect: DirtyRect, applyScorch: boolean = false): void {
    this.terrainVisuals.syncRegionFromMask(mask, rect, applyScorch);
  }

  handleTerrainChunkDetached(chunk: FallingTerrainChunk): void {
    const sprite = this.terrainVisuals.buildChunkSprite(chunk);
    if (sprite) {
      this.chunkSprites.set(chunk.id, sprite);
    }
  }

  handleTerrainChunkLanded(chunk: FallingTerrainChunk, rewelded: boolean): void {
    const sprite = this.chunkSprites.get(chunk.id);
    if (sprite) {
      this.terrainVisuals.releaseChunkSprite(sprite);
      this.chunkSprites.delete(chunk.id);
    }
    const palette = this.getMaterialDebrisPalette(chunk.dominantMaterial);
    const biome = getBiomeById(this.bgBiomeId ?? 'kanto_meadow');
    this.particles.spawnDebrisBurst(
      chunk.x,
      chunk.y,
      palette ? palette[0] : biome.soilBase,
      rewelded ? 6 : 12,
    );
  }

  private getMaterialDebrisPalette(material?: number): readonly string[] | undefined {
    switch (material) {
      case TERRAIN_SOFT:
        return this.bgBiomeId === 'seafoam_islands'
          ? ['#F8FAFC', '#E2E8F0', '#CBD5E1']
          : ['#D6B588', '#C29B6C', '#9A7B56'];
      case TERRAIN_HARD:
        return ['#475569', '#64748B', '#334155'];
      case TERRAIN_ICE:
        return ['#E0F2FE', '#7DD3FC', '#38BDF8'];
      case TERRAIN_WOOD:
        return ['#B45309', '#92400E', '#D97706'];
      default:
        return undefined;
    }
  }

  handleEngineEvent(event: EngineEvent): void {
    switch (event.type) {
      case 'explosion':
        if (event.x !== undefined && event.y !== undefined) {
          const r = event.radius ?? 40;
          this.particles.spawnExplosion(
            event.x,
            event.y,
            r,
            event.weaponId === 'super_pokeball' ? '#FDE047' : undefined,
            this.getMaterialDebrisPalette(event.material),
          );
          this.lightFlashes.push({
            x: event.x,
            y: event.y,
            r: Math.max(95, r * 3.4),
            life: 0.34,
            maxLife: 0.34,
            color: event.weaponId === 'super_pokeball' ? '#FEF08A' : '#FB923C',
          });
        }
        break;
      case 'heal_pulse':
        if (event.x !== undefined && event.y !== undefined) {
          this.lightFlashes.push({
            x: event.x,
            y: event.y,
            r: (event.radius ?? 160) * 1.15,
            life: 0.55,
            maxLife: 0.55,
            color: '#4ADE80',
          });
        }
        break;
      case 'shield_activate':
      case 'shield_block':
        if (event.x !== undefined && event.y !== undefined) {
          this.lightFlashes.push({
            x: event.x,
            y: event.y,
            r: 85,
            life: 0.32,
            maxLife: 0.32,
            color: '#38BDF8',
          });
        }
        break;
      case 'evolution':
      case 'combo':
      case 'legendary_event':
        if (event.x !== undefined && event.y !== undefined) {
          this.particles.spawnExplosion(event.x, event.y, 34, event.color ?? '#FACC15');
        }
        break;
      case 'floating_text':
        if (event.x !== undefined && event.y !== undefined && event.text) {
          this.particles.spawnFloatingText(
            event.x,
            event.y,
            event.text,
            event.color ?? '#FFFFFF',
            event.scale ?? 1,
          );
        }
        break;
      case 'splash':
        if (event.x !== undefined && event.y !== undefined) {
          this.particles.spawnSplash(
            event.x,
            event.y,
            Boolean(event.isLava),
            event.intensity ?? 1,
          );
        }
        break;
      case 'teleport':
        if (event.x !== undefined && event.y !== undefined) {
          this.particles.spawnTeleportBurst(event.x, event.y);
        }
        if (event.endX !== undefined && event.endY !== undefined) {
          this.particles.spawnTeleportBurst(event.endX, event.endY);
        }
        break;
      case 'melee_hit':
        if (event.x !== undefined && event.y !== undefined) {
          this.particles.spawnExplosion(event.x, event.y, 18, '#FACC15');
        }
        break;
      case 'dig_tick':
        if (event.x !== undefined && event.y !== undefined) {
          this.particles.spawnTrail(event.x, event.y, '#B45309', 5);
        }
        break;
      case 'hyper_beam_fire':
        if (event.endX !== undefined && event.endY !== undefined) {
          this.particles.spawnExplosion(event.endX, event.endY, 65, '#FDE047');
        }
        break;
      case 'worm_bounce':
        if (event.x !== undefined && event.y !== undefined) {
          this.particles.spawnBounceStars(event.x, event.y);
        }
        break;
      case 'worm_skid':
        if (event.x !== undefined && event.y !== undefined) {
          const key = `${Math.round(event.x / 20)}`;
          const now = performance.now();
          if (now - (this.skidEmitCooldown.get(key) ?? 0) > 65) {
            this.skidEmitCooldown.set(key, now);
            this.particles.spawnSkidDust(event.x, event.y);
          }
        }
        break;
      default:
        break;
    }
  }

  private ensureCachedSkyAndHills(
    vw: number,
    vh: number,
    biome: BiomeDef,
    dpr: number = 1,
    timeOfDay: TimeOfDay = 'day',
  ): void {
    // Bucket sky dimensions to 64px increments so dragging window edges doesn't rebake every resize pixel!
    const rw = Math.max(128, Math.ceil(vw / 64) * 64);
    const rh = Math.max(128, Math.ceil(vh / 64) * 64);
    const effDpr = Math.max(1, Math.min(2, dpr));

    if (
      !this.bgCanvas ||
      this.bgBiomeId !== biome.id ||
      this.bgTimeOfDay !== timeOfDay ||
      this.bgWidth !== rw ||
      this.bgHeight !== rh ||
      Math.abs(this.bgDpr - effDpr) > 0.25
    ) {
      if (!this.bgCanvas) this.bgCanvas = document.createElement('canvas');
      this.bgCanvas.width = Math.round(rw * effDpr);
      this.bgCanvas.height = Math.round(rh * effDpr);
      this.bgBiomeId = biome.id;
      this.bgTimeOfDay = timeOfDay;
      this.bgWidth = rw;
      this.bgHeight = rh;
      this.bgDpr = effDpr;
      const bctx = this.bgCanvas.getContext('2d');
      if (bctx) {
        bctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
        const skyGrad = bctx.createLinearGradient(0, 0, 0, rh);
        if (timeOfDay === 'night') {
          skyGrad.addColorStop(0, '#070B1E');
          skyGrad.addColorStop(1, '#1E1B4B');
        } else if (timeOfDay === 'dawn') {
          skyGrad.addColorStop(0, '#312E81');
          skyGrad.addColorStop(0.55, '#DB2777');
          skyGrad.addColorStop(1, '#FB923C');
        } else {
          skyGrad.addColorStop(0, biome.skyTop);
          skyGrad.addColorStop(1, biome.skyBottom);
        }
        bctx.fillStyle = skyGrad;
        bctx.fillRect(0, 0, rw, rh);

        if (timeOfDay === 'night') {
          bctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
          for (let s = 0; s < 55; s++) {
            const sx = ((s * 193 + 37) % rw);
            const sy = ((s * 89 + 19) % Math.round(rh * 0.62));
            const sr = (s % 3 === 0) ? 1.8 : 1.1;
            bctx.fillRect(sx, sy, sr, sr);
          }
        }

        if (biome.celestialType === 'sun') {
          const sx = rw * 0.82;
          const sy = rh * 0.18;
          const glow = bctx.createRadialGradient(sx, sy, 12, sx, sy, 90);
          glow.addColorStop(0, '#FEF08A');
          glow.addColorStop(0.45, 'rgba(253, 224, 71, 0.5)');
          glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
          bctx.fillStyle = glow;
          bctx.beginPath();
          bctx.arc(sx, sy, 90, 0, Math.PI * 2);
          bctx.fill();
          bctx.fillStyle = '#FEF9C3';
          bctx.beginPath();
          bctx.arc(sx, sy, 34, 0, Math.PI * 2);
          bctx.fill();
        } else if (biome.celestialType === 'moon') {
          const mx = rw * 0.78;
          const my = rh * 0.2;
          bctx.fillStyle = 'rgba(224, 231, 255, 0.15)';
          bctx.beginPath();
          bctx.arc(mx, my, 68, 0, Math.PI * 2);
          bctx.fill();
          bctx.fillStyle = '#F1F5F9';
          bctx.beginPath();
          bctx.arc(mx, my, 36, 0, Math.PI * 2);
          bctx.fill();
          bctx.fillStyle = '#CBD5E1';
          bctx.beginPath();
          bctx.arc(mx - 10, my - 8, 8, 0, Math.PI * 2);
          bctx.arc(mx + 12, my + 7, 6, 0, Math.PI * 2);
          bctx.arc(mx - 4, my + 12, 4, 0, Math.PI * 2);
          bctx.fill();
        } else if (biome.celestialType === 'smoke_glow') {
          const glow = bctx.createRadialGradient(rw * 0.5, rh * 0.75, 30, rw * 0.5, rh * 0.75, rw * 0.6);
          glow.addColorStop(0, 'rgba(251, 146, 60, 0.35)');
          glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
          bctx.fillStyle = glow;
          bctx.fillRect(0, 0, rw, rh);
        }
      }
    }

    // Compact hill band (~44% of screen height, bucketed to 64px so small resizes never rebake 2048px strips!)
    const targetBandH = Math.max(192, Math.ceil((rh * 0.48) / 64) * 64);
    if (!this.farHillCanvas || this.hillBiomeId !== biome.id || this.hillBandH !== targetBandH) {
      this.hillBiomeId = biome.id;
      this.hillBandH = targetBandH;
      const stripW = 2048;

      const bakeHill = (baseY: number, amp: number, cycles: number, color: string, alpha: number) => {
        const c = document.createElement('canvas');
        c.width = stripW;
        c.height = targetBandH;
        const hctx = c.getContext('2d');
        if (!hctx) return c;
        hctx.globalAlpha = alpha;
        hctx.fillStyle = color;
        hctx.beginPath();
        hctx.moveTo(0, targetBandH);
        for (let x = 0; x <= stripW; x += 24) {
          const theta = (x / stripW) * Math.PI * 2 * cycles;
          const y = baseY + Math.sin(theta) * amp + Math.cos(theta * 2) * (amp * 0.35);
          hctx.lineTo(x, y);
        }
        hctx.lineTo(stripW, targetBandH);
        hctx.closePath();
        hctx.fill();
        return c;
      };

      this.farHillCanvas = bakeHill(targetBandH * 0.32, 58, 2, biome.farHillsColor, 0.55);
      this.midHillCanvas = bakeHill(targetBandH * 0.56, 44, 3, biome.midHillsColor, 0.72);
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    dt: number,
    logicalWidth?: number,
    logicalHeight?: number,
  ): void {
    const vw = logicalWidth ?? ctx.canvas.width;
    const vh = logicalHeight ?? ctx.canvas.height;
    const biome = getBiomeById(engine.config.biome);
    const cam = engine.camera;
    const t = engine.elapsedTime;
    const alpha = engine.renderAlpha;

    // Emit projectile trails without allocating a new Set every frame
    for (let i = 0; i < engine.projectiles.length; i++) {
      const proj = engine.projectiles[i];
      if (!proj.alive) continue;
      const last = this.lastTrailEmit.get(proj.id) ?? -1;
      if (t - last >= 0.035) {
        this.lastTrailEmit.set(proj.id, t);
        let trailColor =
          proj.weaponId === 'flamethrower'
            ? '#FB923C'
            : proj.weaponId === 'hydro_pump'
              ? '#7DD3FC'
              : proj.weaponId === 'shadow_ball'
                ? '#A855F7'
                : proj.weaponId === 'draco_meteor'
                  ? '#818CF8'
                  : proj.weaponId === 'thunder'
                    ? '#FEF08A'
                    : '#CBD5E1';
        if (this.shotTrailStyle === 'rainbow') {
          const hue = Math.round((t * 320 + i * 65) % 360);
          trailColor = `hsl(${hue}, 95%, 65%)`;
        } else if (this.shotTrailStyle === 'ember') {
          trailColor = (Math.floor(t * 20) % 2 === 0) ? '#F97316' : '#FDE047';
        } else if (this.shotTrailStyle === 'plasma') {
          trailColor = (Math.floor(t * 20) % 2 === 0) ? '#22D3EE' : '#C084FC';
        }
        const pDrawX = proj.prevX !== undefined ? proj.prevX + (proj.x - proj.prevX) * alpha : proj.x;
        const pDrawY = proj.prevY !== undefined ? proj.prevY + (proj.y - proj.prevY) * alpha : proj.y;
        this.particles.spawnTrail(pDrawX, pDrawY, trailColor, proj.radius * 0.65);
      }
    }
    if (engine.projectiles.length === 0 && this.lastTrailEmit.size > 0) {
      this.lastTrailEmit.clear();
    } else if (this.lastTrailEmit.size > 16 && t - this.lastTrailPruneAt > 2) {
      this.lastTrailPruneAt = t;
      for (const [id, lastT] of this.lastTrailEmit.entries()) {
        if (t - lastT > 1.5) this.lastTrailEmit.delete(id);
      }
    }

    // Compute visible world frustum FIRST so ambient particle update skips off-screen particles!
    const halfW = (vw * 0.5) / cam.zoom + 80;
    const halfH = (vh * 0.5) / cam.zoom + 80;
    const viewMinX = cam.x - halfW;
    const viewMaxX = cam.x + halfW;
    const viewMinY = cam.y - halfH;
    const viewMaxY = cam.y + halfH;

    this.particles.update(dt, engine.wind, viewMinX, viewMaxX);

    // 1. Cached Sky & Parallax Background (device-resolution crisp + lower-band hill blits!)
    const curDpr = logicalWidth ? ctx.canvas.width / Math.max(1, logicalWidth) : 1;
    this.ensureCachedSkyAndHills(vw, vh, biome, curDpr, engine.timeOfDay);
    const hasFilter = this.photoFilter !== 'none';
    if (hasFilter) {
      ctx.save();
      ctx.filter =
        this.photoFilter === 'noir'
          ? 'grayscale(1) contrast(1.25)'
          : this.photoFilter === 'retro'
            ? 'sepia(0.85) hue-rotate(48deg) contrast(1.15) saturate(1.3)'
            : this.photoFilter === 'comic'
              ? 'contrast(1.32) saturate(1.45)'
              : 'sepia(0.38) saturate(1.5) hue-rotate(-14deg)';
    }
    if (this.bgCanvas) {
      ctx.drawImage(this.bgCanvas, 0, 0, vw, vh);
    }
    if (biome.celestialType === 'aurora') {
      this.drawAurora(ctx, vw, vh, t);
    }
    const hillTopY = vh - this.hillBandH;
    this.drawTiledStrip(ctx, this.farHillCanvas, vw, hillTopY, cam.x * 0.12);
    this.drawTiledStrip(ctx, this.midHillCanvas, vw, hillTopY, cam.x * 0.26);

    // 2. Enter Camera World Transform
    ctx.save();
    ctx.translate(
      vw * 0.5 + cam.shakeOffsetX,
      vh * 0.5 + cam.shakeOffsetY,
    );
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // Ambient biome particles (frustum culled)
    this.particles.renderAmbient(ctx, viewMinX, viewMaxX, viewMinY, viewMaxY);

    // 3. Destructible Offscreen Terrain (seamlessly refresh when HD biome textures decode!)
    if (this.terrainVisuals.needsTextureRefresh()) {
      this.terrainVisuals.repaintWithTextures(engine.terrain);
    }
    const sx = Math.max(0, Math.floor(viewMinX));
    const sy = Math.max(0, Math.floor(viewMinY));
    const sw = Math.min(WORLD_WIDTH - sx, Math.ceil(viewMaxX - sx));
    const sh = Math.min(WORLD_HEIGHT - sy, Math.ceil(viewMaxY - sy));
    if (sw > 0 && sh > 0) {
      ctx.drawImage(this.terrainVisuals.canvas, sx, sy, sw, sh, sx, sy, sw, sh);
    }

    // 3b. Surface Zones (fire, toxic, water, ice, bush, psychic, mud, cursed, smoke, steam)
    for (let i = 0; i < engine.surfaceZones.zones.length; i++) {
      const z = engine.surfaceZones.zones[i];
      if (
        z.x + z.radius < viewMinX ||
        z.x - z.radius > viewMaxX ||
        z.y + z.radius < viewMinY ||
        z.y - z.radius > viewMaxY
      ) {
        continue;
      }
      this.drawSurfaceZone(ctx, z, t);
    }

    // 4. Physical Tombstones (frustum culled + slope tilted!)
    // 3c. Collapsing floating terrain chunks (tumbling & falling — fallback vector slab if synced remotely!)
    for (let i = 0; i < engine.fallingChunks.length; i++) {
      const c = engine.fallingChunks[i];
      if (!c.alive) continue;
      const drawX = c.prevX + (c.x - c.prevX) * Math.min(1, alpha);
      const drawY = c.prevY + (c.y - c.prevY) * Math.min(1, alpha);
      if (
        drawX + c.width < viewMinX ||
        drawX - c.width > viewMaxX ||
        drawY + c.height < viewMinY ||
        drawY - c.height > viewMaxY
      ) {
        continue;
      }
      const sprite = this.chunkSprites.get(c.id);
      ctx.save();
      ctx.translate(drawX, drawY);
      ctx.rotate(c.angle);
      if (sprite) {
        ctx.drawImage(sprite, -sprite.width * 0.5, -sprite.height * 0.5);
      } else {
        const pal = this.getMaterialDebrisPalette(c.dominantMaterial);
        ctx.fillStyle = pal ? pal[0] : biome.soilBase;
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-c.width * 0.44, -c.height * 0.44, c.width * 0.88, c.height * 0.88, 6);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let i = 0; i < engine.worms.length; i++) {
      const worm = engine.worms[i];
      if (!worm.alive && !worm.drowned && worm.tombstoneX !== undefined && worm.tombstoneY !== undefined) {
        if (
          worm.tombstoneX < viewMinX ||
          worm.tombstoneX > viewMaxX ||
          worm.tombstoneY < viewMinY ||
          worm.tombstoneY > viewMaxY
        ) {
          continue;
        }
        WormRenderer.drawTombstone(
          ctx,
          worm.tombstoneX,
          worm.tombstoneY,
          worm.name,
          worm.tombstoneAngle ?? 0,
          this.tombstoneStyle,
        );
      }
    }

    // 5. Crates & Mines (interpolated + frustum culled!)
    for (let i = 0; i < engine.crates.length; i++) {
      const crate = engine.crates[i];
      if (!crate.alive) continue;
      const cx =
        crate.prevX !== undefined ? crate.prevX + (crate.x - crate.prevX) * Math.min(1, alpha) : crate.x;
      const cy =
        crate.prevY !== undefined ? crate.prevY + (crate.y - crate.prevY) * Math.min(1, alpha) : crate.y;
      if (cx < viewMinX || cx > viewMaxX || cy < viewMinY || cy > viewMaxY) {
        continue;
      }
      this.drawCrate(ctx, crate, t, cx, cy);
    }

    // 6. Active Vine Whip ropes (behind worms, using interpolated worm coords!)
    for (let i = 0; i < engine.worms.length; i++) {
      const worm = engine.worms[i];
      if (worm.alive && worm.rope.active) {
        const wx = worm.prevX + (worm.x - worm.prevX) * alpha;
        const wy = worm.prevY + (worm.y - worm.prevY) * alpha;
        WeaponRenderer.drawVineRope(ctx, worm, wx, wy);
      }
    }

    // 7. Poké-Worms & Equipped Weapon (interpolated + frustum culled!)
    const activeTeam = engine.getActiveTeam();
    const activeWorm = engine.getActiveWorm();
    const showAim =
      engine.turnMachine.phase === 'PLAYER_CONTROL' ||
      engine.turnMachine.phase === 'CHARGING';
    const selectedWeaponDef = activeTeam ? getWeaponById(activeTeam.selectedWeapon) : null;
    const weatherDef = getWeatherById(engine.weather);
    const fogHidesGuide =
      weatherDef.hidesTrajectory && activeWorm?.type !== 'ghost';

    // 6b. Ghost Shot (Tiro Fantasma): draw previous shot trajectory in translucent grey!
    if (showAim && activeTeam && activeTeam.controller === 'human' && !fogHidesGuide) {
      const ghost = activeWorm?.lastShot ?? activeTeam.lastShot;
      if (ghost && ghost.points.length >= 2) {
        this.drawGhostShot(ctx, ghost);
      }
    }

    const opts = this.wormDrawOpts;
    for (let i = 0; i < engine.worms.length; i++) {
      const worm = engine.worms[i];
      if (!worm.alive) continue;
      const drawX = worm.prevX + (worm.x - worm.prevX) * alpha;
      const drawY = worm.prevY + (worm.y - worm.prevY) * alpha;
      if (drawX < viewMinX || drawX > viewMaxX || drawY < viewMinY || drawY > viewMaxY) {
        continue;
      }

      const isActive = worm.id === activeWorm?.id;
      let effHint: WormDrawOptions['effectivenessHint'] = null;
      if (
        showAim &&
        !engine.config.demoMode &&
        activeWorm &&
        activeTeam &&
        activeTeam.controller === 'human' &&
        selectedWeaponDef &&
        selectedWeaponDef.baseDamage > 0 &&
        worm.teamId !== activeWorm.teamId
      ) {
        const eff = getTypeEffectiveness(selectedWeaponDef.type, worm.type);
        const hi = Boolean(worm.aimedAt);
        if (eff.category === 'super') {
          effHint = hi ? EFF_HINTS.superOn : EFF_HINTS.superOff;
        } else if (eff.category === 'weak') {
          effHint = hi ? EFF_HINTS.weakOn : EFF_HINTS.weakOff;
        } else if (eff.category === 'immune') {
          effHint = hi ? EFF_HINTS.immuneOn : EFF_HINTS.immuneOff;
        }
      }

      opts.x = drawX;
      opts.y = drawY;
      opts.facing = worm.facing;
      opts.aimAngle = worm.aimAngle;
      opts.skinId = worm.skinId;
      opts.animState = worm.animState;
      opts.walkCycle = worm.walkCycle;
      opts.slopeAngle = worm.slopeAngle;
      opts.hp = worm.hp;
      opts.maxHp = worm.maxHp;
      opts.displayHp = worm.displayHp ?? worm.hp;
      opts.recentDamageTaken = worm.recentDamageTaken ?? 0;
      opts.shieldActive = Boolean(worm.shieldActive);
      opts.isCharging = worm.isCharging;
      opts.airSpinAngle = worm.airSpinAngle;
      opts.hurtTimer = worm.hurtTimer;
      opts.skidding = worm.skidding;
      opts.dyingPhase = worm.dyingPhase;
      opts.dyingTimer = worm.dyingTimer;
      opts.status = worm.status;
      opts.time = t;
      opts.teamColor = this.teamColorMap.get(worm.teamId) ?? '#FACC15';
      opts.teamShape = this.colorblindMode ? this.teamShapeMap.get(worm.teamId) : undefined;
      opts.name = worm.name;
      opts.ownerName = worm.ownerName;
      opts.botControlled = Boolean(worm.botControlled);
      opts.disconnected = Boolean(worm.disconnected);
      opts.showOverhead =
        !engine.config.demoMode &&
        (this.overheadMode === 'always' || isActive || Boolean(worm.aimedAt) || worm.hurtTimer > 0);
      opts.isActive = isActive && !engine.config.demoMode;
      opts.evolved = Boolean(worm.evolved);
      opts.stamina = worm.stamina;
      opts.maxStamina = worm.maxStamina;
      opts.heldItem = worm.heldItem;
      opts.heldItemUsed = Boolean(worm.heldItemUsed);
      opts.hasGrudge = Boolean(
        worm.grudgeTargetWormId ||
          (activeWorm?.grudgeTargetWormId && activeWorm.grudgeTargetWormId === worm.id),
      );
      opts.aimedAt = Boolean(worm.aimedAt);
      opts.effectivenessHint = effHint;

      WormRenderer.drawWorm(ctx, opts);

      if (
        isActive &&
        activeTeam &&
        worm.dyingPhase !== 'countdown' &&
        (showAim || engine.turnMachine.phase === 'ACTION_ACTIVE')
      ) {
        WeaponRenderer.drawEquippedWeaponAndAim(
          ctx,
          worm,
          activeTeam.selectedWeapon,
          showAim && activeTeam.controller === 'human' && !fogHidesGuide,
          t,
          drawX,
          drawY,
        );
        // Blast radius preview along aim ray for straight/low-gravity weapons!
        if (
          showAim &&
          activeTeam.controller === 'human' &&
          !fogHidesGuide &&
          selectedWeaponDef &&
          selectedWeaponDef.blastRadius >= 24 &&
          !selectedWeaponDef.requiresTargetClick &&
          (selectedWeaponDef.gravityScale ?? 1) <= 0.35
        ) {
          this.drawAimBlastPreview(ctx, engine, worm, selectedWeaponDef.blastRadius, t);
        }
      }
    }

    // 8. Projectiles (interpolated WITHOUT mutating proj.x/proj.y, frustum culled using interpolated coords!)
    for (let i = 0; i < engine.projectiles.length; i++) {
      const proj = engine.projectiles[i];
      if (!proj.alive) continue;
      const drawX =
        proj.prevX !== undefined ? proj.prevX + (proj.x - proj.prevX) * alpha : proj.x;
      const drawY =
        proj.prevY !== undefined ? proj.prevY + (proj.y - proj.prevY) * alpha : proj.y;
      if (drawX < viewMinX || drawX > viewMaxX || drawY < viewMinY || drawY > viewMaxY) {
        continue;
      }
      WeaponRenderer.drawProjectile(ctx, proj, t, drawX, drawY);
    }
    if (engine.hyperBeam?.active) {
      WeaponRenderer.drawHyperBeam(ctx, engine.hyperBeam, t);
    }

    // 9. Click or keyboard-targeted weapon cursor overlay (Trueno / Teletransporte)
    if (showAim && activeTeam && activeTeam.controller === 'human') {
      const wDef = getWeaponById(activeTeam.selectedWeapon);
      if (wDef.requiresTargetClick) {
        const tx = engine.usingKeyboardTarget
          ? engine.targetCursorX
          : this.hoverWorldX;
        const ty = engine.usingKeyboardTarget
          ? engine.targetCursorY
          : this.hoverWorldY;
        if (tx !== null && ty !== null) {
          this.drawTargetOverlay(ctx, wDef.id, tx, ty, engine, t);
        }
      }
    }

    // 10. Animated Water / Lava / Mist Fluid Layer (clipped to visible camera X!)
    this.drawFluid(ctx, biome, engine.waterLevel, t, viewMinX, viewMaxX);

    // 10b. Interactive weather splashes/snow glints on terrain surfaces
    if (engine.weather === 'rain' || engine.weather === 'hail') {
      this.drawTerrainWeatherImpacts(ctx, engine, viewMinX, viewMaxX, t);
    }

    // 11. Explosions, splashes, debris, stars & floating texts
    this.particles.renderParticles(ctx, viewMinX, viewMaxX, viewMinY, viewMaxY);
    this.particles.renderFloatingTexts(ctx);

    // 11a. Dynamic explosion/ability radial light flashes (dramatic in Cavern, Lavender Tower & Night!)
    if (this.lightFlashes.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = this.lightFlashes.length - 1; i >= 0; i--) {
        const lf = this.lightFlashes[i];
        lf.life -= dt;
        if (lf.life <= 0) {
          this.lightFlashes.splice(i, 1);
          continue;
        }
        const ratio = lf.life / lf.maxLife;
        const grad = ctx.createRadialGradient(lf.x, lf.y, 4, lf.x, lf.y, lf.r);
        grad.addColorStop(0, lf.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = ratio * (engine.timeOfDay === 'night' || engine.config.topography === 'cavern' ? 0.65 : 0.36);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lf.x, lf.y, lf.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();

    // Subtle atmospheric tint for dawn / night
    if (engine.timeOfDay === 'night') {
      ctx.fillStyle = 'rgba(10, 16, 44, 0.18)';
      ctx.fillRect(0, 0, vw, vh);
    } else if (engine.timeOfDay === 'dawn') {
      ctx.fillStyle = 'rgba(251, 146, 60, 0.08)';
      ctx.fillRect(0, 0, vw, vh);
    }

    // 11b. Screen-space crisp HiDPI Comic Speech Bubbles (1:1 Retina sharp at any zoom level!)
    const clampedAlpha = Math.min(1, alpha);
    const showSpeechLod = cam.zoom >= 0.48 * cam.viewScale;
    if (showSpeechLod && engine.speechBubbles.length > 0) {
      for (let i = 0; i < engine.speechBubbles.length; i++) {
        const b = engine.speechBubbles[i];
        if (b.ownerPlayerId && this.mutedPlayerIds.has(b.ownerPlayerId)) continue;
        const bx = b.prevX !== undefined ? b.prevX + (b.x - b.prevX) * clampedAlpha : b.x;
        const by = b.prevY !== undefined ? b.prevY + (b.y - b.prevY) * clampedAlpha : b.y;
        if (bx >= viewMinX - 120 && bx <= viewMaxX + 120) {
          const sxScreen = vw * 0.5 + cam.shakeOffsetX + (bx - cam.x) * cam.zoom;
          const syScreen = vh * 0.5 + cam.shakeOffsetY + (by - 58 - cam.y) * cam.zoom;
          WormRenderer.drawSpeechBubble(
            ctx,
            b,
            sxScreen,
            syScreen,
            this.speechBubbleScale,
            vw,
            vh,
          );
        }
      }
    }

    // 11c. Off-screen worm edge arrows (team color + distance in meters!)
    if (!engine.config.demoMode) {
      this.drawOffscreenWormArrows(ctx, engine, vw, vh, cam);
    }

    // 12. Screen-space Weather Visual Overlay (rain, hail, fog, sandstorm, gale, sun glow)
    if (engine.weather !== 'clear') {
      this.drawWeatherOverlay(ctx, engine.weather, engine.wind, vw, vh, t);
    }
    if (hasFilter) {
      ctx.restore();
    }
  }

  private drawGhostShot(ctx: CanvasRenderingContext2D, shot: LastShotRecord): void {
    // Draw dotted guide path without setLineDash (avoids slow canvas dash tessellation)
    ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
    ctx.beginPath();
    for (let i = 0; i < shot.points.length; i += 2) {
      const p = shot.points[i];
      ctx.moveTo(p.x + 2.2, p.y);
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.58)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(shot.impactX, shot.impactY, 7.5, 0, Math.PI * 2);
    ctx.stroke();
    if (typeof shot.power === 'number') {
      const pct = Math.round(shot.power * 100);
      ctx.font = '800 10px ui-rounded, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.fillText(`Anterior ${pct}%`, shot.impactX, shot.impactY - 12);
    }
  }

  private drawSurfaceZone(ctx: CanvasRenderingContext2D, z: SurfaceZoneEntity, t: number): void {
    const meta = SURFACE_ZONE_META[z.kind];
    const zx = z.x;
    const zy = z.y;
    const pulse = 1 + Math.sin(t * 4.5 + zx * 0.05) * 0.06;

    if (z.kind === 'smoke' || z.kind === 'steam') {
      ctx.fillStyle = meta.color;
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) {
        const ox = zx + i * z.radius * 0.38;
        const oy = zy + Math.sin(t * 2 + i * 1.7) * 6 - 10;
        const r = z.radius * 0.56 * pulse;
        ctx.moveTo(ox + r, oy);
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
      }
      ctx.fill();
    } else if (z.kind === 'psychic') {
      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.arc(zx, zy, z.radius * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = meta.stroke;
      ctx.lineWidth = 2;
      const ringR = z.radius * (0.85 + Math.sin(t * 3) * 0.1);
      const baseA = t * 1.4;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a0 = baseA + (k * Math.PI) / 3;
        ctx.moveTo(zx + Math.cos(a0) * ringR, zy + Math.sin(a0) * ringR);
        ctx.arc(zx, zy, ringR, a0, a0 + Math.PI / 5);
      }
      ctx.stroke();
    } else if (z.kind === 'bush') {
      const h = z.grown ? z.radius * 0.65 : z.radius * 0.35;
      ctx.fillStyle = z.grown ? 'rgba(22, 163, 74, 0.62)' : 'rgba(134, 239, 172, 0.45)';
      ctx.strokeStyle = '#15803D';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(zx - z.radius * 0.3, zy - h * 0.3, h * 0.55, 0, Math.PI * 2);
      ctx.arc(zx, zy - h * 0.45, h * 0.7, 0, Math.PI * 2);
      ctx.arc(zx + z.radius * 0.3, zy - h * 0.3, h * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = meta.color;
      ctx.strokeStyle = meta.stroke;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(zx, zy + 2, z.radius * pulse, Math.max(12, z.radius * 0.32), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (z.kind === 'fire') {
        for (let i = -2; i <= 2; i++) {
          const fx = zx + i * (z.radius * 0.32);
          const fh = 12 + Math.abs(Math.sin(t * 11 + i * 2.1)) * 12;
          ctx.fillStyle = i % 2 === 0 ? '#F97316' : '#FACC15';
          ctx.beginPath();
          ctx.moveTo(fx - 5, zy + 2);
          ctx.lineTo(fx, zy - fh);
          ctx.lineTo(fx + 5, zy + 2);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  private drawWeatherOverlay(
    ctx: CanvasRenderingContext2D,
    weather: WeatherId,
    wind: number,
    vw: number,
    vh: number,
    t: number,
  ): void {
    ctx.save();
    if (weather === 'rain') {
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.45)';
      ctx.lineWidth = 1.4;
      const slant = wind * 0.14;
      ctx.beginPath();
      for (let i = 0; i < 65; i++) {
        const x = ((i * 97 + t * (280 + slant * 4)) % (vw + 80)) - 40;
        const y = ((i * 61 + t * 560) % (vh + 40)) - 20;
        ctx.moveTo(x, y);
        ctx.lineTo(x + slant * 0.45, y + 18);
      }
      ctx.stroke();
    // Batch all hail drops into ONE single path fill (48x fewer draw calls!)
    } else if (weather === 'hail') {
      ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.beginPath();
      for (let i = 0; i < 48; i++) {
        const x = ((i * 113 + t * (120 + wind * 0.8)) % (vw + 40)) - 20;
        const y = ((i * 73 + t * 340) % (vh + 30)) - 15;
        ctx.moveTo(x + 2.4, y);
        ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      }
      ctx.fill();
    } else if (weather === 'sandstorm') {
      // Batched streaming sand streaks + lower edge haze (1 fill call instead of 48 + no Math.sin!)
      ctx.fillStyle = 'rgba(217, 119, 6, 0.14)';
      ctx.fillRect(0, vh * 0.76, vw, vh * 0.24);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.48)';
      ctx.beginPath();
      for (let i = 0; i < 36; i++) {
        const x = ((i * 107 + t * 440) % (vw + 40)) - 20;
        const y = ((i * 67 + ((i & 3) * 19)) % vh);
        ctx.rect(x, y, 6, 2);
      }
      ctx.fill();
    } else if (weather === 'fog') {
      // Two lightweight drifting fog bands instead of 4 overlapping large ellipses
      ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
      for (let b = 0; b < 2; b++) {
        const bw = vw * 0.72;
        const bx = (((b * 520 + t * (16 + b * 7)) % (vw + bw)) + (vw + bw)) % (vw + bw) - bw;
        const by = vh * (0.24 + b * 0.36);
        ctx.beginPath();
        ctx.ellipse(bx + bw * 0.5, by, bw * 0.5, vh * 0.15, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (weather === 'sun') {
      // Upper-corner solar glow instead of full-screen fillRect
      ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
      ctx.beginPath();
      ctx.arc(vw * 0.88, vh * 0.1, Math.min(vw, vh) * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (weather === 'gale') {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
      ctx.lineWidth = 1.6;
      const dir = wind >= 0 ? 1 : -1;
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const x = ((((i * 173 + t * 520 * dir) % (vw + 120)) + (vw + 120)) % (vw + 120)) - 60;
        const y = (i * 47) % vh;
        ctx.moveTo(x, y);
        ctx.lineTo(x + dir * 48, y + Math.sin(t * 4 + i) * 4);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTiledStrip(
    ctx: CanvasRenderingContext2D,
    strip: HTMLCanvasElement | null,
    vw: number,
    topY: number,
    scrollX: number,
  ): void {
    if (!strip) return;
    const sw = strip.width;
    const offset = ((scrollX % sw) + sw) % sw;
    let drawX = -offset;
    while (drawX < vw) {
      ctx.drawImage(strip, drawX, topY);
      drawX += sw;
    }
  }

  private drawAurora(
    ctx: CanvasRenderingContext2D,
    vw: number,
    vh: number,
    t: number,
  ): void {
    // Lightweight 2-ribbon aurora (narrower stroke + 96px step vs 3x 36px thick strokes!)
    ctx.lineWidth = 18;
    for (let band = 0; band < 2; band++) {
      ctx.strokeStyle =
        band === 0 ? 'rgba(45, 212, 191, 0.24)' : 'rgba(129, 140, 248, 0.2)';
      ctx.beginPath();
      for (let x = 0; x <= vw + 96; x += 96) {
        const y =
          vh * (0.14 + band * 0.08) +
          Math.sin(x * 0.0075 + t * 0.65 + band * 2.1) * 24;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  private drawCrate(
    ctx: CanvasRenderingContext2D,
    crate: CrateEntity,
    t: number,
    drawX?: number,
    drawY?: number,
  ): void {
    ctx.save();
    ctx.translate(drawX ?? crate.x, drawY ?? crate.y);

    if (crate.parachute) {
      const sway = Math.sin(crate.bobPhase) * 0.14;
      ctx.save();
      ctx.rotate(sway);
      const chuteImg = assetLoader.getCrate('parachute');
      if (chuteImg) {
        // Harness cords connecting crate corners to Pokéball parachute canopy tabs
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-10, -8);
        ctx.lineTo(-21, -28);
        ctx.moveTo(-4, -8);
        ctx.lineTo(-8, -26);
        ctx.moveTo(4, -8);
        ctx.lineTo(8, -26);
        ctx.moveTo(10, -8);
        ctx.lineTo(21, -28);
        ctx.stroke();

        ctx.drawImage(chuteImg, -27, -64, 54, 46);
      } else {
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-10, -8);
        ctx.lineTo(-18, -32);
        ctx.moveTo(10, -8);
        ctx.lineTo(18, -32);
        ctx.moveTo(0, -8);
        ctx.lineTo(0, -34);
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -30, 20, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    } else {
      // Subtle grounded contact shadow so crates & mines anchor naturally on textured terrain
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 11, 13, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (crate.kind === 'mine') {
      const blinkSpeed = crate.mineTriggered ? 24 : 3.6;
      const lit = crate.mineTriggered
        ? Math.sin(t * blinkSpeed) > -0.15
        : crate.mineArmed && Math.sin(t * blinkSpeed) > 0.72;
      const mineImg = assetLoader.getCrate(lit ? 'mine_triggered' : 'mine_idle');

      if (mineImg) {
        if (crate.mineTriggered) {
          const warnR = 14 + Math.sin(t * 28) * 3;
          ctx.strokeStyle = lit ? 'rgba(239, 68, 68, 0.75)' : 'rgba(253, 224, 71, 0.65)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 2, warnR, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Pixel-locked bottom-anchored mine sprite (zero shift between idle & triggered!)
        const sz = 28;
        ctx.drawImage(mineImg, -sz * 0.5, 11.5 - sz, sz, sz);
      } else {
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2.2;
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(0, 2, 10, Math.PI, 0);
        ctx.lineTo(10, 10);
        ctx.lineTo(-10, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = crate.mineTriggered
          ? lit
            ? '#EF4444'
            : '#FEF08A'
          : crate.mineArmed && lit
            ? '#EF4444'
            : '#7F1D1D';
        ctx.beginPath();
        ctx.arc(0, -2, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (crate.kind === 'medkit') {
      const spr = assetLoader.getCrate('medkit');
      if (spr) {
        const sz = 29;
        ctx.drawImage(spr, -sz * 0.5, 12.5 - sz, sz, sz);
      } else {
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(-12, -11, 24, 22, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-3, -7, 6, 14);
        ctx.fillRect(-7, -3, 14, 6);
      }
    } else if (crate.kind === 'berry') {
      const spr = assetLoader.getCrate('berry');
      if (spr) {
        const pulse = 1 + Math.sin(t * 4.5 + crate.x * 0.1) * 0.04;
        const sz = 27 * pulse;
        ctx.drawImage(spr, -sz * 0.5, 12 - sz, sz, sz);
      } else {
        ctx.fillStyle = '#EC4899';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(-12, -11, 24, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#4ADE80';
        ctx.beginPath();
        ctx.ellipse(0, -8, 6, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FDF2F8';
        ctx.beginPath();
        ctx.arc(-4, 1, 2.2, 0, Math.PI * 2);
        ctx.arc(4, 1, 2.2, 0, Math.PI * 2);
        ctx.arc(0, 5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (crate.kind === 'rare_weapon') {
      const pulse = 1 + Math.sin(t * 5.5) * 0.06;
      ctx.save();
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#7E22CE';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-13, -12, 26, 23, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.font = '900 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', 0, 0);
      ctx.restore();
    } else if (crate.kind === 'weather') {
      ctx.fillStyle = '#0284C7';
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-12, -11, 24, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF08A';
      ctx.font = '900 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡', 0, 0);
    } else if (crate.kind === 'held_item') {
      ctx.fillStyle = '#0F766E';
      ctx.strokeStyle = '#5EEAD4';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-12, -11, 24, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '900 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🎒', 0, 0);
    } else if (crate.kind === 'trap') {
      const spr = assetLoader.getCrate('ammo');
      if (spr) {
        const sz = 28;
        ctx.drawImage(spr, -sz * 0.5, 12 - sz, sz, sz);
      } else {
        ctx.fillStyle = '#B45309';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(-12, -11, 24, 22, 4);
        ctx.fill();
        ctx.stroke();
      }
      if (Math.sin(t * 5) > 0.65) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.beginPath();
        ctx.arc(0, -1, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const spr = assetLoader.getCrate('ammo');
      if (spr) {
        const sz = 28;
        ctx.drawImage(spr, -sz * 0.5, 12 - sz, sz, sz);
      } else {
        ctx.fillStyle = '#D97706';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(-12, -11, 24, 22, 4);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#92400E';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-10, -9);
        ctx.lineTo(10, 9);
        ctx.moveTo(10, -9);
        ctx.lineTo(-10, 9);
        ctx.stroke();
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawTargetOverlay(
    ctx: CanvasRenderingContext2D,
    weaponId: string,
    wx: number,
    wy: number,
    engine: GameEngine,
    t: number,
  ): void {
    ctx.save();
    ctx.translate(wx, wy);
    const pulse = 1 + Math.sin(t * 10) * 0.1;

    if (weaponId === 'thunder') {
      const activeTeam = engine.getActiveTeam();
      const dir = activeTeam?.airstrikeDirection ?? 1;
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 18 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) {
        ctx.moveTo(i * 45 - dir * 120, -260);
        ctx.lineTo(i * 45, 0);
      }
      ctx.stroke();

      const arrow = dir === 1 ? 'TRUENO ↘' : '↙ TRUENO';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.fillRect(-44, -40, 88, 18);
      ctx.font = '900 12px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FEF08A';
      ctx.fillText(arrow, 0, -27);
    } else if (weaponId === 'teleport') {
      // Cache area check when pointer moves < 3px
      if (
        Math.abs(wx - this.lastTeleCheckX) >= 3 ||
        Math.abs(wy - this.lastTeleCheckY) >= 3
      ) {
        this.lastTeleCheckX = wx;
        this.lastTeleCheckY = wy;
        const activeId = engine.activeWormId;
        const overlapsWorm = engine.worms.some(
          (w) =>
            w.alive &&
            w.hp > 0 &&
            w.id !== activeId &&
            Math.hypot(w.x - wx, w.y - wy) < WORM_HALF_W * 2 + 4,
        );
        this.lastTeleValid =
          !overlapsWorm &&
          wy < engine.waterLevel - 22 &&
          engine.terrain.isAreaClear(wx, wy, 10, 14);
      }
      const valid = this.lastTeleValid;
      ctx.strokeStyle = valid ? '#4ADE80' : '#EF4444';
      ctx.fillStyle = valid ? 'rgba(74, 222, 128, 0.22)' : 'rgba(239, 68, 68, 0.22)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 16 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (weaponId === 'rock_girder') {
      const cos = Math.cos(engine.girderAngle);
      const sin = Math.sin(engine.girderAngle);
      const halfLen = 46 + WORM_HALF_W + 4;
      const halfThick = 8 + WORM_HALF_H + 4;
      const overlapsWorm = engine.worms.some((w) => {
        if (!w.alive || w.hp <= 0) return false;
        const dx = w.x - wx;
        const dy = w.y - wy;
        return Math.abs(dx * cos + dy * sin) <= halfLen && Math.abs(-dx * sin + dy * cos) <= halfThick;
      });
      const valid = !overlapsWorm && wy < engine.waterLevel - 16 && wy > 40;
      ctx.save();
      ctx.rotate(engine.girderAngle);
      ctx.fillStyle = valid ? 'rgba(148, 163, 184, 0.45)' : 'rgba(239, 68, 68, 0.35)';
      ctx.strokeStyle = valid ? '#E2E8F0' : '#EF4444';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-46, -8, 92, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.font = '800 11px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = valid ? '#E2E8F0' : '#FCA5A5';
      ctx.fillText('VIGA (, / . rotar · Clic colocar)', 0, -24);
    }
    ctx.restore();
  }

  private drawFluid(
    ctx: CanvasRenderingContext2D,
    biome: BiomeDef,
    waterLevel: number,
    t: number,
    viewMinX: number,
    viewMaxX: number,
  ): void {
    const startX = Math.max(-200, Math.floor(viewMinX / 28) * 28 - 28);
    const endX = Math.min(WORLD_WIDTH + 200, Math.ceil(viewMaxX / 28) * 28 + 28);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(startX, WORLD_HEIGHT + 240);
    ctx.lineTo(startX, waterLevel);
    for (let x = startX; x <= endX; x += 28) {
      const wave =
        Math.sin(x * 0.018 + t * 3.2) * 5 +
        Math.cos(x * 0.042 - t * 2.1) * 2.5;
      ctx.lineTo(x, waterLevel + wave);
    }
    ctx.lineTo(endX, WORLD_HEIGHT + 240);
    ctx.closePath();

    ctx.fillStyle = biome.fluidColor;
    ctx.fill();

    // Animated custom Fluid Textures (Acid for Lavender Tower, Abyssal Blue Water for water biomes!)
    const fluidKind: 'acid' | 'water' | null =
      biome.id === 'lavender_tower'
        ? 'acid'
        : biome.isLavaLike
          ? null
          : 'water';
    if (fluidKind) {
      const f0 = assetLoader.getFluidFrame(fluidKind, 0);
      const f1 = assetLoader.getFluidFrame(fluidKind, 1);
      if (f0) {
        ctx.save();
        ctx.clip();
        const tileW = 256;
        const tileH = 74;
        const scrollSpeed = fluidKind === 'acid' ? 18 : 34;
        const scrollX = (t * scrollSpeed) % tileW;
        const bobY = Math.sin(t * 2.6) * 3;
        const blend = (Math.sin(t * 3.8) + 1) * 0.5;
        const firstTileX = Math.floor((startX - tileW) / tileW) * tileW - scrollX;
        for (let tx = firstTileX; tx < endX + tileW; tx += tileW) {
          ctx.globalAlpha = 0.82;
          ctx.drawImage(f0, tx, waterLevel - 10 + bobY, tileW + 1, tileH);
          if (f1 && blend > 0.05) {
            ctx.globalAlpha = blend * 0.72;
            ctx.drawImage(f1, tx + 6, waterLevel - 10 - bobY * 0.7, tileW + 1, tileH);
          }
        }
        ctx.restore();
      }
    }

    // Glowing wave crest line (visible slice only!)
    ctx.strokeStyle = biome.fluidSurface;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += 28) {
      const wave =
        Math.sin(x * 0.018 + t * 3.2) * 5 +
        Math.cos(x * 0.042 - t * 2.1) * 2.5;
      if (x === startX) ctx.moveTo(x, waterLevel + wave);
      else ctx.lineTo(x, waterLevel + wave);
    }
    ctx.stroke();

    // Surface bubbles (single globalAlpha + frustum culled!)
    ctx.fillStyle = biome.fluidHighlight;
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 18; i++) {
      const bx = (i * 157 + t * (biome.isLavaLike ? 12 : 28)) % WORLD_WIDTH;
      if (bx < startX || bx > endX) continue;
      const by =
        waterLevel + 14 + ((i * 43) % 55) + Math.sin(t * 4 + i) * 4;
      const br = biome.isLavaLike ? 3 + Math.sin(t * 6 + i) * 2 : 2.5;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1, br), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawAimBlastPreview(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    worm: { x: number; y: number; facing: 1 | -1; aimAngle: number },
    blastRadius: number,
    t: number,
  ): void {
    const worldAngle = worm.facing === 1 ? -worm.aimAngle : Math.PI + worm.aimAngle;
    const dx = Math.cos(worldAngle);
    const dy = Math.sin(worldAngle);
    let hitX: number | null = null;
    let hitY: number | null = null;
    for (let d = 24; d <= 440; d += 8) {
      const px = worm.x + dx * d;
      const py = worm.y - 4 + dy * d;
      if (px < 0 || px > WORLD_WIDTH || py > engine.waterLevel || engine.terrain.isSolid(px, py)) {
        hitX = px;
        hitY = py;
        break;
      }
    }
    if (hitX === null || hitY === null) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    ctx.fillStyle = 'rgba(250, 204, 21, 0.09)';
    ctx.lineWidth = 1.6;
    const pulse = 1 + Math.sin(t * 7) * 0.04;
    ctx.beginPath();
    ctx.arc(hitX, hitY, blastRadius * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawTerrainWeatherImpacts(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    viewMinX: number,
    viewMaxX: number,
    t: number,
  ): void {
    const isRain = engine.weather === 'rain';
    ctx.save();
    ctx.strokeStyle = isRain ? 'rgba(186, 230, 253, 0.65)' : 'rgba(240, 249, 255, 0.85)';
    ctx.fillStyle = 'rgba(240, 249, 255, 0.8)';
    ctx.lineWidth = 1.3;
    const span = Math.max(200, viewMaxX - viewMinX);
    for (let i = 0; i < 14; i++) {
      const phase = (t * 2.4 + i * 0.41) % 1;
      const wx = Math.max(20, Math.min(WORLD_WIDTH - 20, viewMinX + ((i * 173 + Math.floor(t * 2) * 53) % span)));
      const surfY = engine.terrain.findSurfaceY(wx, 40, engine.waterLevel - 8);
      if (surfY === null) continue;
      if (isRain) {
        const rx = 2 + phase * 7;
        ctx.globalAlpha = 1 - phase;
        ctx.beginPath();
        ctx.ellipse(wx, surfY, rx, rx * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.globalAlpha = 0.65 + Math.sin(t * 6 + i) * 0.25;
        ctx.fillRect(wx - 2, surfY - 2, 4, 2.5);
      }
    }
    ctx.restore();
  }

  private drawOffscreenWormArrows(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    vw: number,
    vh: number,
    cam: GameEngine['camera'],
  ): void {
    const margin = 30;
    const minSx = margin;
    const maxSx = vw - margin;
    const minSy = 66;
    const maxSy = vh - 76;
    ctx.save();
    for (let i = 0; i < engine.worms.length; i++) {
      const w = engine.worms[i];
      if (!w.alive || w.hp <= 0) continue;
      const sx = vw * 0.5 + (w.x - cam.x) * cam.zoom;
      const sy = vh * 0.5 + (w.y - cam.y) * cam.zoom;
      if (sx >= 16 && sx <= vw - 16 && sy >= 46 && sy <= vh - 56) continue;
      const clampedX = Math.max(minSx, Math.min(maxSx, sx));
      const clampedY = Math.max(minSy, Math.min(maxSy, sy));
      const angle = Math.atan2(sy - clampedY, sx - clampedX);
      const distMeters = Math.max(1, Math.round(Math.hypot(w.x - cam.x, w.y - cam.y) / 24));
      const color = this.teamColorMap.get(w.teamId) ?? '#FACC15';

      ctx.save();
      ctx.translate(clampedX, clampedY);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(19, 0);
      ctx.lineTo(11, -5.5);
      ctx.lineTo(11, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.font = '900 9px ui-rounded, system-ui, sans-serif';
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${distMeters}m`, 0, 0.5);
      ctx.restore();
    }
    ctx.restore();
  }

  renderMinimap(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const mw = ctx.canvas.width;
    const mh = ctx.canvas.height;
    const sx = mw / WORLD_WIDTH;
    const sy = mh / WORLD_HEIGHT;
    const biome = getBiomeById(engine.config.biome);

    // Cache downscaled minimap terrain — NEVER reassign canvas.width/height when unchanged (avoids GPU realloc per carve!)
    const dimsChanged = !this.minimapTerrainCanvas || this.minimapW !== mw || this.minimapH !== mh;
    if (dimsChanged || this.minimapTerrainVersion !== this.terrainVisuals.visualVersion) {
      if (!this.minimapTerrainCanvas) {
        this.minimapTerrainCanvas = document.createElement('canvas');
      }
      if (dimsChanged) {
        this.minimapTerrainCanvas.width = mw;
        this.minimapTerrainCanvas.height = mh;
        this.minimapW = mw;
        this.minimapH = mh;
      }
      this.minimapTerrainVersion = this.terrainVisuals.visualVersion;
      const mctx = this.minimapTerrainCanvas.getContext('2d', { alpha: false });
      if (mctx) {
        mctx.fillStyle = '#0F172A';
        mctx.fillRect(0, 0, mw, mh);
        mctx.drawImage(this.terrainVisuals.canvas, 0, 0, mw, mh);
      }
    }

    if (this.minimapTerrainCanvas) {
      ctx.drawImage(this.minimapTerrainCanvas, 0, 0);
    }

    ctx.fillStyle = biome.fluidColor;
    ctx.fillRect(0, engine.waterLevel * sy, mw, mh - engine.waterLevel * sy);

    if (engine.fallingChunks.length > 0) {
      ctx.fillStyle = biome.soilBase;
      for (let i = 0; i < engine.fallingChunks.length; i++) {
        const fc = engine.fallingChunks[i];
        ctx.fillRect(
          fc.x * sx,
          fc.y * sy,
          Math.max(2, fc.width * sx),
          Math.max(2, fc.height * sy),
        );
      }
    }

    for (let i = 0; i < engine.crates.length; i++) {
      const c = engine.crates[i];
      if (!c.alive) continue;
      ctx.fillStyle =
        c.kind === 'medkit' ? '#4ADE80' : c.kind === 'ammo' ? '#FACC15' : '#EF4444';
      ctx.fillRect(c.x * sx - 2, c.y * sy - 2, 4, 4);
    }

    for (let i = 0; i < engine.worms.length; i++) {
      const w = engine.worms[i];
      if (!w.alive) continue;
      const isActive = w.id === engine.activeWormId;
      ctx.fillStyle = this.teamColorMap.get(w.teamId) ?? '#FFFFFF';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(w.x * sx, w.y * sy, isActive ? 4 : 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const cam = engine.camera;
    const viewW = (cam.viewportWidth / cam.zoom) * sx;
    const viewH = (cam.viewportHeight / cam.zoom) * sy;
    const viewX = cam.x * sx - viewW * 0.5;
    const viewY = cam.y * sy - viewH * 0.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(viewX, viewY, viewW, viewH);
  }
}
