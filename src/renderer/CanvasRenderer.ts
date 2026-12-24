import { characterLight, type CharacterFlash } from './characterLight';
import { usesCharacterLight, usesRelief, wantsTerrainDetail } from './graphicsQuality';
import { HdSprites } from './hdSprites';
import { sharedSpritePixels } from './characterRig';
import { drawChargeGauge } from './canvas/chargeGauge';
import { drawAimAssistArc, drawPracticeArc } from './canvas/practiceArc';
import { isArmed } from '../engine/game/signatures';
import { buildBiomeProps, disturbBiomeProps, drawBiomeProps, drawBiomePropGrounding, type PlacedBiomeProp } from './canvas/biomeProps';
import { drawStoryDarkness, drawStoryLayer } from './canvas/storyProps';
import { WaterWaves } from './canvas/waterWaves';
import { UltraScene } from './canvas/ultraScene';
import { Reflection } from './canvas/reflection';
import { BiomeId, getBiomeById } from '../data/biomes';
import { getTypeEffectiveness, TYPE_META } from '../data/typeChart';
import { getWeaponById, type WeaponId } from '../data/weapons';
import { getWeatherById } from '../data/weather';
import { GameEngine } from '../engine/GameEngine';
import { EngineEvent, FallingTerrainChunk, MatchConfig, TimeOfDay, WORLD_HEIGHT, WORLD_WIDTH } from '../engine/types';
import { DirtyRect, TerrainMask } from '../engine/TerrainMask';
import { assetLoader } from './AssetLoader';
import { ParticleSystem } from './ParticleSystem';
import { TerrainVisuals } from './TerrainVisuals';
import { WeaponRenderer } from './WeaponRenderer';
import { getUiPixelScale } from './uiPixelScale';
import { TombstoneStyle, WormDrawOptions, WormRenderer } from './WormRenderer';
import type { CosmeticPreferences } from '../data/progression';
import { drawTacticalOverlay } from './canvas/tactical';
import { OUTLINE, TEAM_SHAPES, PhotoFilterId, EFF_HINTS } from './canvas/rendererShared';
import * as skySys from './canvas/skyLayers';
import { RANK_TIERS } from '../net/protocol';
import * as worldDraw from './canvas/worldDrawing';
import * as overlayDraw from './canvas/overlays';
import * as minimapDraw from './canvas/minimap';
import * as eventSys from './canvas/rendererEvents';
import * as lightingSys from './canvas/lighting';
import type { SceneArt } from './gpu/sceneArt';
import { drawChunkSprite, liftSlabSprite, type SlabShape } from './canvas/chunkSprites';
export type { PhotoFilterId } from './canvas/rendererShared';

/** Owner player id → rank colour, per match config (built once: the config never changes mid-match). */
const rankColorCache = new WeakMap<MatchConfig, Map<string, string>>();

function rankColorFor(config: MatchConfig, ownerPlayerId: string): string | undefined {
  let map = rankColorCache.get(config);
  if (!map) {
    map = new Map();
    for (const team of config.teams) {
      for (const m of team.members) {
        const tier = m.rankTierId ? RANK_TIERS.find((t) => t.id === m.rankTierId) : undefined;
        if (tier && m.ownerPlayerId) map.set(m.ownerPlayerId, tier.color);
      }
    }
    rankColorCache.set(config, map);
  }
  return map.get(ownerPlayerId);
}

const TRAIL_COLORS: Partial<Record<WeaponId, string>> = {
  flamethrower: '#FB923C',
  hydro_pump: '#7DD3FC',
  shadow_ball: '#A855F7',
  draco_meteor: '#818CF8',
  sludge_bomb: eventSys.POISON_TINT,
  thunder: '#FEF08A',
  seed_bomb: '#91DC59',
};

export class CanvasRenderer {
  readonly terrainVisuals: TerrainVisuals;
  /** Fires when async WebGL shaders or HD sprites finish loading so a paused frame can repaint. */
  onAsyncVisualReady?: () => void;
  private pendingTerrain?: GameEngine;
  private terrainDetail = false;
  private ultraScene?: UltraScene;
  private readonly hd: HdSprites;
  // An HD sprite is drawn once its GPU maps are baked; without the GPU pass it is drawn at once.
  private readonly hdUsable = (sprite: HTMLCanvasElement) => {
    const shader = this.wormDrawOpts.shader;
    const pixels = sharedSpritePixels(sprite);
    return !shader || !pixels || shader.ready(sprite, pixels);
  };
  private waves?: WaterWaves;
  private readonly reflection = new Reflection();
  readonly particles: ParticleSystem;
  hoverWorldX: number | null = null;
  hoverWorldY: number | null = null;
  speechBubbleScale: number = 1.0;
  colorblindMode: boolean = false;
  cleanFrame = false;
  photoFilter: PhotoFilterId = 'none';
  overheadMode: 'always' | 'aiming' = 'always';
  tombstoneStyle: TombstoneStyle = 'pokeball';
  shotTrailStyle: CosmeticPreferences['shotTrailStyle'] = 'classic';
  lightFlashes: CharacterFlash[] = [];
  bgTimeOfDay: TimeOfDay = 'day';
  private lastTrailEmit = new Map<string, number>();
  teamColorMap = new Map<string, string>();
  /** Poké-Worms with their shiny palette on (local player's own worms only; cosmetic). */
  shinySkins: ReadonlySet<string> = new Set();
  /** Poké-Worms at Silver mastery or above: a ★ after the name on the local player's own worms. */
  masteryStarSkins: ReadonlySet<string> = new Set();
  /** Enemy worms that are the player's Nemesis (marked 💢 over their name). */
  nemesisWormIds: ReadonlySet<string> = new Set();
  private teamShapeMap = new Map<string, '▲' | '●' | '■' | '◆'>();
  skidEmitCooldown = new Map<string, number>();
  private mutedPlayerIds = new Set<string>();
  chunkSprites = new Map<string, HTMLCanvasElement>();
  /** The terrain picture drawn last frame (relief / 2x detail when on); null on the GPU overlay path. */
  private terrainPicture: HTMLCanvasElement | null = null;
  /** Slab pictures lifted at the cut, waiting for their falling chunk (online ones come later). */
  private liftedSlabs: { slab: SlabShape; sprite: HTMLCanvasElement; at: number }[] = [];
  private biomeProps: PlacedBiomeProp[] = [];

  getBiomeProps(): readonly PlacedBiomeProp[] {
    return this.biomeProps;
  }

  disturbProps(x: number, y: number, radius: number): void {
    disturbBiomeProps(this.biomeProps, x, y, radius);
  }

  setMutedPlayerIds(ids: readonly string[]): void {
    this.mutedPlayerIds.clear();
    for (let i = 0; i < ids.length; i++) {
      this.mutedPlayerIds.add(ids[i]);
    }
  }

  // Cached sky & parallax layers (zero per-frame gradient or sin/cos hill allocations!)
  bgUltra = false;
  bgCanvas: HTMLCanvasElement | null = null;
  bgBiomeId: BiomeId | null = null;
  bgWidth: number = 0;
  bgHeight: number = 0;
  bgDpr: number = 1;
  bgHasSkySprite: boolean = false;
  /** Repaints of bgCanvas, so Ultra knows when to upload it again. */
  skyVersion: number = 0;
  farHillCanvas: HTMLCanvasElement | null = null;
  midHillCanvas: HTMLCanvasElement | null = null;
  hillPanorama: boolean = false;
  /** Strip pixels per CSS pixel. */
  hillScale: number = 1;
  hillHasFarSprite: boolean = false;
  hillHasMidSprite: boolean = false;
  hillTimeOfDay: TimeOfDay = 'day';

  dispose(): void {
    this.releaseUltra();
    if (this.minimapTerrainCanvas) this.minimapTerrainCanvas.width = 0;
    this.minimapTerrainCanvas = null;
    this.pendingTerrain = undefined;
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
    this.biomeProps = [];
  }
  hillBiomeId: BiomeId | null = null;
  hillBandH: number = 0;

  // Cached downscaled minimap terrain (rebuilt ONLY when terrain visuals change!)
  minimapTerrainCanvas: HTMLCanvasElement | null = null;
  minimapTerrainVersion: number = -1;
  minimapW: number = 0;
  minimapH: number = 0;
  private lastTrailPruneAt: number = 0;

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
    this.terrainVisuals.finish.onReady = () => this.onAsyncVisualReady?.();
    this.hd = new HdSprites(() => this.onAsyncVisualReady?.());
    this.particles = new ParticleSystem();
  }

  private ensureTerrain() {
    const engine = this.pendingTerrain;
    if (!engine) return;
    this.terrainVisuals.rebuildFromMask(engine.terrain, engine.config.biome, engine.config.seed);
    const storyXs = engine.story ? engine.story.props.map((p) => p.x) : [];
    this.biomeProps = buildBiomeProps(
      engine.terrain,
      engine.config.biome,
      engine.config.seed,
      engine.waterLevel,
      storyXs,
    );
    this.pendingTerrain = undefined;
  }

  /** Prepare one expensive layer at a time under the local match intro. */
  warmUp(vw: number, vh: number, dpr: number): boolean {
    const engine = this.pendingTerrain;
    if (!engine) return false;
    const biome = engine.config.biome;
    if (usesCharacterLight(this.particles.graphicsQuality)) {
      this.terrainVisuals.finish.prepare(this.terrainVisuals.canvas);
    }
    const pack = assetLoader.getBiomeTextures(biome);
    if (pack.soil && pack.rock && pack.soft && pack.hard && pack.crust) {
      this.ensureTerrain();
    } else if (!this.bgCanvas && assetLoader.getBiomeBackgroundLayer(biome, 'sky')) {
      skySys.ensureCachedSkyAndHills(this, vw, vh, getBiomeById(biome), dpr, engine.timeOfDay);
    }
    return true;
  }

  syncTerrain(engine: GameEngine, deferPaint = false): void {
    assetLoader.preloadMatchAssets(engine.config.biome);
    this.pendingTerrain = engine;
    if (!deferPaint) this.ensureTerrain();
    this.particles.clear();
    this.particles.initAmbient(engine.config.biome);
    this.particles.setTerrainCollisionCheck((x, y) => engine.terrain.isSolid(x, y));
    this.lastTrailEmit.clear();
    this.skidEmitCooldown.clear();
    for (const sprite of this.chunkSprites.values()) this.terrainVisuals.releaseChunkSprite(sprite);
    this.chunkSprites.clear();
    this.dropLiftedSlabs(Number.POSITIVE_INFINITY);
    this.terrainPicture = null;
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
    this.ensureTerrain();
    this.terrainVisuals.syncRegionFromMask(mask, rect, applyScorch);
  }

  /** Lifts each slab's picture before the engine repaints the hole (see liftSlabSprite). */
  handleTerrainSlabsCut(slabs: readonly SlabShape[]): void {
    if (typeof document === 'undefined') return;
    this.ensureTerrain();
    const now = performance.now();
    this.dropLiftedSlabs(now - 3000);
    const picture = this.terrainPicture ?? this.terrainVisuals.canvas;
    for (const slab of slabs) {
      const sprite = this.terrainVisuals.takeChunkCanvas();
      if (liftSlabSprite(picture, slab, sprite)) this.liftedSlabs.push({ slab, sprite, at: now });
      else this.terrainVisuals.releaseChunkSprite(sprite);
    }
  }

  /** Releases lifted slabs older than `before` that no chunk claimed. */
  private dropLiftedSlabs(before: number) {
    this.liftedSlabs = this.liftedSlabs.filter((e) => {
      if (e.at > before) return true;
      this.terrainVisuals.releaseChunkSprite(e.sprite);
      return false;
    });
  }

  /**
   * The lifted picture of this chunk: same size, nearest centre. Local chunks start exactly on
   * their slab; online ones arrive without pixels, a few packets later and already moving.
   */
  private claimLiftedSlab(chunk: FallingTerrainChunk): HTMLCanvasElement | undefined {
    let best = -1;
    let bestDist = 260 * 260;
    for (let i = 0; i < this.liftedSlabs.length; i++) {
      const { slab } = this.liftedSlabs[i];
      if (slab.width !== chunk.width || slab.height !== chunk.height) continue;
      const dx = slab.minX + slab.width * 0.5 - chunk.x;
      const dy = slab.minY + slab.height * 0.5 - chunk.y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    if (best < 0) return undefined;
    const [entry] = this.liftedSlabs.splice(best, 1);
    this.chunkSprites.set(chunk.id, entry.sprite);
    return entry.sprite;
  }

  handleTerrainChunkDetached(chunk: FallingTerrainChunk): void {
    this.ensureTerrain();
    if (this.claimLiftedSlab(chunk)) return;
    const sprite = this.terrainVisuals.buildChunkSprite(chunk);
    if (sprite) {
      this.chunkSprites.set(chunk.id, sprite);
    }
  }

  /** Falling slabs, sprite or (no picture at all) a plain slab in the material's colour. */
  private drawFallingChunks(ctx: CanvasRenderingContext2D, engine: GameEngine, alpha: number,
    viewMinX: number, viewMaxX: number, viewMinY: number, viewMaxY: number, soilBase: string) {
    for (let i = 0; i < engine.fallingChunks.length; i++) {
      const c = engine.fallingChunks[i];
      if (!c.alive) continue;
      const drawX = c.prevX + (c.x - c.prevX) * Math.min(1, alpha);
      const drawY = c.prevY + (c.y - c.prevY) * Math.min(1, alpha);
      if (drawX + c.width < viewMinX || drawX - c.width > viewMaxX || drawY + c.height < viewMinY || drawY - c.height > viewMaxY) continue;
      const sprite = this.chunkSprites.get(c.id) ?? this.claimLiftedSlab(c);
      ctx.save();
      ctx.translate(drawX, drawY);
      ctx.rotate(c.angle);
      if (sprite) {
        drawChunkSprite(ctx, sprite, c.width, c.height);
      } else {
        const pal = eventSys.getMaterialDebrisPalette(this, c.dominantMaterial);
        ctx.fillStyle = pal ? pal[0] : soilBase;
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-c.width * 0.44, -c.height * 0.44, c.width * 0.88, c.height * 0.88, 6);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  handleTerrainChunkLanded(chunk: FallingTerrainChunk, rewelded: boolean): void {
    return eventSys.handleTerrainChunkLanded(this, chunk, rewelded);
  }

  private releaseUltra() {
    this.reflection.dispose();
    // Only the HD sprites go away: the regular sprites' maps stay valid on High and Medium,
    // and rebuilding all of them at once stalled the first frame after leaving Ultra.
    this.terrainVisuals.finish.clearCharacterMaps(this.hd.sprites());
    this.hd.clear();
    this.wormDrawOpts.shader = undefined;
    this.wormDrawOpts.hdSprite = undefined;
    this.ultraScene?.dispose();
    this.ultraScene = undefined;
    this.waves = undefined;
  }

  handleEngineEvent(event: EngineEvent): void {
    if (event.type === 'splash' && event.x !== undefined) this.waves?.add(event.x, event.intensity ?? 1);
    return eventSys.handleEngineEvent(this, event);
  }

  render(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    dt: number,
    logicalWidth?: number,
    logicalHeight?: number,
  ): void {
    this.ensureTerrain();
    const ultra = this.particles.graphicsQuality === 'ultra';
    if (ultra) {
      this.ultraScene ??= new UltraScene();
      this.waves ??= new WaterWaves();
      this.waves.advance(dt);
      // On paused local quality-switch repaints, upgrade visible worms in one frame;
      // during live play (including online pause), keep staggering to 1/frame to avoid hitches.
      this.hd.beginFrame(engine.paused && dt === 0 ? 6 : 1);
    } else if (this.ultraScene) {
      this.releaseUltra();
    }
    const vw = logicalWidth ?? ctx.canvas.width;
    const vh = logicalHeight ?? ctx.canvas.height;
    const biome = getBiomeById(engine.config.biome);
    const cam = engine.camera;
    const t = engine.elapsedTime;
    const alpha = engine.renderAlpha;
    // Canvas-drawn UI follows the HTML UI size (big monitors) and the "Text size" setting.
    // Bubbles live in screen space; plates & damage numbers live in the world, which the camera
    // already enlarges by viewScale, so they only get what's missing to match the interface.
    const uiScale = getUiPixelScale();
    const bubbleScale = this.speechBubbleScale * uiScale;
    const overheadScale = Math.min(
      1.8,
      Math.max(1, uiScale / Math.max(0.01, cam.viewScale)) * this.speechBubbleScale,
    );

    // Emit projectile trails without allocating a new Set every frame
    for (let i = 0; i < engine.projectiles.length; i++) {
      const proj = engine.projectiles[i];
      if (!proj.alive) continue;
      const last = this.lastTrailEmit.get(proj.id) ?? -1;
      if (t - last >= 0.035) {
        this.lastTrailEmit.set(proj.id, t);
        let trailColor = proj.weaponId === 'draco_meteor' && proj.kind === 'cluster_child'
          ? '#FF923D'
          : TRAIL_COLORS[proj.weaponId] ?? '#CBD5E1';
        if (this.shotTrailStyle === 'rainbow') {
          const hue = Math.round((t * 320 + i * 65) % 360);
          trailColor = `hsl(${hue}, 95%, 65%)`;
        } else if (this.shotTrailStyle === 'ember') {
          trailColor = (Math.floor(t * 20) % 2 === 0) ? '#F97316' : '#FDE047';
        } else if (this.shotTrailStyle === 'plasma') {
          trailColor = (Math.floor(t * 20) % 2 === 0) ? '#22D3EE' : '#C084FC';
        } else if (this.shotTrailStyle === 'aurora') {
          // Ranked (Plata+): slow green-to-violet aurora sweep
          const hue = Math.round(150 + 120 * (0.5 + 0.5 * Math.sin(t * 3.1 + i)));
          trailColor = `hsl(${hue}, 85%, 62%)`;
        } else if (this.shotTrailStyle === 'comet') {
          // Ranked (Oro+): white-hot head with gold sparks
          const k = Math.floor(t * 28) % 3;
          trailColor = k === 0 ? '#FFFBEB' : k === 1 ? '#FCD34D' : '#F59E0B';
        } else if (this.shotTrailStyle === 'galaxy') {
          // Ranked (Platino+): deep blue/magenta with star-white flecks
          const k = Math.floor(t * 30 + i) % 4;
          trailColor = k === 0 ? '#F8FAFC' : k === 1 ? '#6366F1' : k === 2 ? '#C026D3' : '#1E3A8A';
        } else if (this.shotTrailStyle === 'supernova') {
          // Ranked (Maestro Liga): pulsing white-crimson-gold
          const k = Math.floor(t * 34) % 3;
          trailColor = k === 0 ? '#FFFFFF' : k === 1 ? '#F43F5E' : '#FBBF24';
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
    skySys.ensureCachedSkyAndHills(this, vw, vh, biome, curDpr, engine.timeOfDay);
    const hasFilter = this.photoFilter !== 'none';
    if (this.bgCanvas) {
      // Small overscan lets the horizon follow the camera without wrapping or exposing seams.
      const panX = Math.max(0, Math.min(1, cam.x / WORLD_WIDTH));
      const panY = Math.max(0, Math.min(1, cam.y / WORLD_HEIGHT));
      // A dolly on the distant plane follows cinematic/manual zoom at a fraction of world speed.
      const push = Math.min(.09, Math.max(0, (cam.zoom / cam.viewScale - .55) * .075));
      // The cached sky is baked at screen resolution from a 1254 px painting, then enlarged
      // only 4-15 %. A bicubic pass over every pixel ('high') looked the same and was the
      // largest GPU cost on Ultra: at 3200 x 1631 it held the frame rate at about 48 FPS.
      const smoothing = ctx.imageSmoothingQuality;
      ctx.imageSmoothingQuality = 'medium';
      ctx.drawImage(this.bgCanvas, -vw * (.064 * panX + push * .5), -vh * (.04 * panY + push * .5),
        vw * (1.064 + push), vh * (1.04 + push));
      ctx.imageSmoothingQuality = smoothing;
    }
    if (biome.celestialType === 'aurora') {
      skySys.drawAurora(ctx, vw, vh, t);
    }
    const hillTopY = vh - this.hillBandH;
    skySys.drawTiledStrip(ctx, this.farHillCanvas, vw, vh - (this.farHillCanvas?.height ?? 0), cam.x * 0.12, 1, curDpr);
    skySys.drawTiledStrip(ctx, this.midHillCanvas, vw, hillTopY, cam.x * 0.26, this.hillScale, curDpr);

    // 2. Enter Camera World Transform
    ctx.save();
    ctx.translate(
      vw * 0.5 + cam.shakeOffsetX,
      vh * 0.5 + cam.shakeOffsetY,
    );
    if (cam.shakeRoll !== 0) ctx.rotate(cam.shakeRoll);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // Ambient biome particles (frustum culled)
    this.particles.renderAmbient(ctx, viewMinX, viewMaxX, viewMinY, viewMaxY);

    // 3. Destructible Offscreen Terrain (seamlessly refresh when HD biome textures decode!)
    if (this.terrainVisuals.needsTextureRefresh()) {
      this.terrainVisuals.repaintWithTextures(engine.terrain);
    }
    // Illustrated biome surface props tucked behind the terrain edge (zero occlusion of worms/crates)
    drawBiomeProps(
      ctx,
      engine,
      this.biomeProps,
      viewMinX,
      viewMaxX,
      this.particles.graphicsQuality,
      engine.timeOfDay,
      dt,
    );
    const sx = Math.max(0, Math.floor(viewMinX));
    const sy = Math.max(0, Math.floor(viewMinY));
    const sw = Math.min(WORLD_WIDTH - sx, Math.ceil(viewMaxX - sx));
    const sh = Math.min(WORLD_HEIGHT - sy, Math.ceil(viewMaxY - sy));
    let terrain = this.terrainVisuals.canvas;
    if (sw > 0 && sh > 0) {
      const demo = engine.config.demoMode;
      this.terrainDetail = wantsTerrainDetail(cam.viewScale * curDpr, this.terrainDetail);
      terrain = this.terrainVisuals.finish.source(terrain,
        usesRelief(this.particles.graphicsQuality) && !demo, engine.timeOfDay, biome.id, ultra,
        usesCharacterLight(this.particles.graphicsQuality) && !demo,
        this.terrainDetail ? this.terrainVisuals.detailSource : null);
      this.terrainPicture = terrain;
      this.ultraScene?.shore(ctx, engine, terrain, this.terrainVisuals.visualVersion, sx, sy, sw, sh);
      // The terrain is enlarged about 2-3x on Retina and 4K. Chrome's 'high' quality
      // runs a bicubic filter over every screen pixel (about 20 ms of GPU per frame at
      // 4K) yet looked no sharper than bilinear on the painted ground; it shrinks
      // through mipmaps with either setting.
      const smoothing = ctx.imageSmoothingQuality;
      ctx.imageSmoothingQuality = 'medium';
      const k = terrain.width / WORLD_WIDTH;
      ctx.drawImage(terrain, sx * k, sy * k, sw * k, sh * k, sx, sy, sw, sh);
      ctx.imageSmoothingQuality = smoothing;
    }
    // Seat the props into the ground the terrain just covered: contact shadow + ground dressing
    drawBiomePropGrounding(ctx, engine, this.biomeProps, viewMinX, viewMaxX, this.particles.graphicsQuality);

    const visibleBottom = cam.y + (vh * .5 - cam.shakeOffsetY) / cam.zoom;
    // The thin strip between the calm crest and the maximum splash used to
    // trigger a full screen copy plus dozens of reflection slices in Ultra.
    const visibleDepth = visibleBottom - engine.waterLevel;
    const showFluid = visibleDepth >= -(this.waves?.crestMargin ?? 10);
    if (biome.isLavaLike && visibleDepth >= -90) {
      worldDraw.drawLavaHeat(ctx, engine.waterLevel, viewMinX, viewMaxX);
    }
    const reflect = visibleDepth > 0 && viewMinY < engine.waterLevel && !biome.isLavaLike
      && biome.id !== 'lavender_tower' && usesRelief(this.particles.graphicsQuality);
    if (reflect) {
      this.reflection.capture(ctx, engine.waterLevel, viewMinX, viewMaxX,
        terrain, this.terrainVisuals.visualVersion, t, ultra);
    } else {
      this.reflection.reset();
    }

    // Grade the scenery before the actors. Their lights already incorporate
    // the biome and time of day. A second night wash hid dark skins, health
    // meters and even the trajectory in caverns. Story darkness stays on top.
    ctx.save();
    ctx.setTransform(ctx.canvas.width / vw, 0, 0, ctx.canvas.height / vh, 0, 0);
    const darkness = lightingSys.drawAmbientDarkness(ctx, engine, vw, vh);
    ctx.restore();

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
      worldDraw.drawSurfaceZone(ctx, z, t, engine.terrain, biome.id);
    }

    // 3c. Collapsing floating terrain chunks (tumbling & falling)
    this.drawFallingChunks(ctx, engine, alpha, viewMinX, viewMaxX, viewMinY, viewMaxY, biome.soilBase);

    // 4. Physical Tombstones (frustum culled + slope tilted!)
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

    // Tactical symbols replace the detailed sprites. Keep photo mode and the
    // opening camera move fully rendered until the complete map comes into view.
    const tactical = cam.overview && !this.cleanFrame && cam.zoom <= cam.overviewZoom * 1.05;

    // 5. Crates & Mines (interpolated + frustum culled!)
    for (let i = 0; !tactical && i < engine.crates.length; i++) {
      const crate = engine.crates[i];
      if (!crate.alive) continue;
      const cx =
        crate.prevX !== undefined ? crate.prevX + (crate.x - crate.prevX) * Math.min(1, alpha) : crate.x;
      const cy =
        crate.prevY !== undefined ? crate.prevY + (crate.y - crate.prevY) * Math.min(1, alpha) : crate.y;
      if (cx < viewMinX || cx > viewMaxX || cy < viewMinY || cy > viewMaxY) {
        continue;
      }
      worldDraw.drawCrate(ctx, crate, t, cx, cy);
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
    const showAim = !this.cleanFrame && (
      engine.turnMachine.phase === 'PLAYER_CONTROL' || engine.turnMachine.phase === 'CHARGING'
    );
    const selectedWeaponDef = activeTeam ? getWeaponById(activeTeam.selectedWeapon) : null;
    const weatherDef = getWeatherById(engine.weather);
    // «Ojo de Halcón» (signature move) sees through the fog and shows the full arc
    const hawkEye = isArmed(activeWorm, 'hawk_eye');
    const fogHidesGuide =
      weatherDef.hidesTrajectory && activeWorm?.type !== 'ghost' && !hawkEye;

    // 6b. Ghost Shot (Tiro Fantasma): draw previous shot trajectory in translucent grey!
    if (showAim && activeTeam && activeTeam.controller === 'human' && !fogHidesGuide) {
      const charging = Boolean(activeWorm?.isCharging && selectedWeaponDef?.chargeable);
      const preview = (engine.config.practice || hawkEye) && charging;
      if (preview) drawPracticeArc(ctx, engine, activeWorm!, activeTeam);
      // Short launch guide (Quick match / Casual): only for the worm this screen controls
      else if (
        engine.config.aimAssistArc && charging && !engine.config.normalizeStats &&
        engine.canPlayerControl(engine.localPlayerId)
      ) {
        drawAimAssistArc(ctx, engine, activeWorm!, activeTeam);
      }
      const ghost = preview ? null : activeWorm?.lastShot ?? activeTeam.lastShot;
      if (ghost && ghost.points.length >= 2) {
        worldDraw.drawGhostShot(ctx, ghost);
      }
    }

    const opts = this.wormDrawOpts;
    const leftEdge = cam.x - (vw * .5 + cam.shakeOffsetX) / cam.zoom;
    const rightEdge = leftEdge + vw / cam.zoom;
    opts.viewLeft = leftEdge + 3;
    opts.viewRight = rightEdge - 3;
    const showEdges = !this.cleanFrame && !engine.config.demoMode && !cam.overview;
    opts.reservePlate = this.particles.beginTextLayout(showEdges);
    const lit = !tactical && usesCharacterLight(this.particles.graphicsQuality) && !engine.config.demoMode;
    opts.biome = lit ? biome.id : undefined;
    opts.daylight = engine.timeOfDay;
    opts.flashes = this.lightFlashes;
    opts.shader = lit ? this.terrainVisuals.finish.characterPass() : undefined;
    for (let i = 0; i < engine.worms.length; i++) {
      const worm = engine.worms[i];
      if (!worm.alive) continue;
      if (tactical && worm.hp > 0 && !engine.story?.isBenched(worm.id) && !worm.isCharging) continue;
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
        !engine.hideMatchupHints &&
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

      if (!worm.grounded && worm.dyingPhase === 'none' && this.particles.graphicsQuality !== 'low') {
        lightingSys.drawLandingShadow(ctx, engine, drawX, drawY);
      }
      opts.x = drawX;
      opts.y = drawY;
      // Story guardian: drawn larger, feet kept on the ground
      const storyScale = engine.story ? engine.story.visualScale(worm.id) : 1;
      opts.scale = storyScale;
      if (storyScale !== 1) opts.y = drawY - (storyScale - 1) * 16;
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
      opts.chargeRatio = worm.chargeRatio;
      opts.wormId = worm.id;
      opts.grounded = worm.grounded;
      opts.vx = worm.vx;
      opts.vy = worm.vy;
      opts.airSpinAngle = worm.airSpinAngle;
      opts.hurtTimer = worm.hurtTimer;
      opts.skidding = worm.skidding;
      opts.tumbling = worm.tumbling;
      // Ultra: 60 Hz for whoever moves, 30 Hz breathing for the rest (each tick is a GPU deform pass)
      opts.motionFps = ultra ? (isActive || worm.isCharging || !worm.grounded ? 60 : 30)
        : this.particles.graphicsQuality === 'low' ? (isActive ? 24 : 12) : undefined;
      opts.dyingPhase = worm.dyingPhase;
      opts.dyingTimer = worm.dyingTimer;
      opts.status = worm.status;
      opts.time = t;
      opts.teamColor = this.teamColorMap.get(worm.teamId) ?? '#FACC15';
      opts.teamShape = this.colorblindMode ? this.teamShapeMap.get(worm.teamId) : undefined;
      const isOwnWorm = engine.localPlayerId
        ? worm.ownerPlayerId === engine.localPlayerId
        : engine.teamById.get(worm.teamId)?.controller === 'human';
      opts.shiny = isOwnWorm && this.shinySkins.has(worm.skinId);
      const detail = cam.zoom * curDpr;
      opts.hdSprite = ultra && (isActive || detail >= 1.65)
        ? this.hd.get(worm.skinId, opts.shiny, detail >= (isActive ? 2.1 : 3.8), this.hdUsable) : undefined;
      opts.name = isOwnWorm && this.masteryStarSkins.has(worm.skinId) ? `${worm.name} ★` : worm.name;
      // Your Nemesis wears a vendetta mark; a Baluarte (tank signature) shows its shield
      if (!isOwnWorm && this.nemesisWormIds.has(worm.id)) opts.name = `💢 ${opts.name}`;
      if (worm.signatureGuard) opts.name = `🛡️ ${opts.name}`;
      if (engine.config.practice && !isOwnWorm) opts.name = TYPE_META[worm.type].label;
      opts.ownerName = worm.ownerName;
      opts.rankColor = worm.ownerPlayerId ? rankColorFor(engine.config, worm.ownerPlayerId) : undefined;
      opts.botControlled = Boolean(worm.botControlled);
      opts.disconnected = Boolean(worm.disconnected);
      opts.showOverhead =
        !this.cleanFrame && !engine.config.demoMode && !cam.overview &&
        drawX >= leftEdge && drawX <= rightEdge &&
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
      opts.overheadScale = overheadScale;
      opts.effectivenessHint = effHint && engine.config.practice
        ? { ...effHint, label: effHint.label.split(' ')[0] } : effHint;

      WormRenderer.drawWorm(ctx, opts);

      if (
        isActive &&
        activeTeam &&
        worm.dyingPhase !== 'countdown' &&
        (showAim || engine.turnMachine.phase === 'ACTION_ACTIVE')
      ) {
        const weaponLight = lit
          ? characterLight(
            biome.id,
            engine.timeOfDay,
            drawX,
            drawY,
            worm.facing,
            worm.slopeAngle,
            this.lightFlashes,
            worm.isCharging ? worm.chargeRatio : 0,
          )
          : undefined;
        WeaponRenderer.drawEquippedWeaponAndAim(
          ctx,
          worm,
          activeTeam.selectedWeapon,
          showAim && activeTeam.controller === 'human' && !fogHidesGuide,
          t,
          drawX,
          drawY,
          weaponLight,
        );
        // Blast radius preview along aim ray for straight/low-gravity weapons!
        if (
          showAim &&
          activeTeam.controller === 'human' &&
          !fogHidesGuide &&
          selectedWeaponDef &&
          !((engine.config.practice || hawkEye) && worm.isCharging) &&
          selectedWeaponDef.blastRadius >= 24 &&
          !selectedWeaponDef.requiresTargetClick &&
          (selectedWeaponDef.gravityScale ?? 1) <= 0.35
        ) {
          overlayDraw.drawAimBlastPreview(ctx, engine, worm, selectedWeaponDef.blastRadius, t);
        }
      }
    }

    // 7b. Story props over the worms (cage bars cover their prisoner), boss leaf armour
    if (engine.story) drawStoryLayer(ctx, engine, t, alpha, viewMinX, viewMaxX, viewMaxY);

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
          overlayDraw.drawTargetOverlay(ctx, wDef.id, tx, ty, engine, t);
        }
      }
    }

    // 10. Animated Water / Lava / Mist Fluid Layer (clipped to visible camera X!)
    if (showFluid) {
      worldDraw.drawFluid(ctx, biome, engine.waterLevel, t, viewMinX, viewMaxX,
        reflect ? this.reflection : undefined, this.waves, visibleDepth);
    }

    // 10b. Interactive weather splashes/snow glints on terrain surfaces
    if (engine.weather === 'rain' || engine.weather === 'hail') {
      worldDraw.drawTerrainWeatherImpacts(ctx, engine, viewMinX, viewMaxX, t);
    }

    // 10c. Story dark rooms: only your worms, lit candles and fresh shots light the view
    if (engine.story && engine.story.darkness > 0) {
      drawStoryDarkness(ctx, engine, viewMinX, viewMinY, viewMaxX, viewMaxY);
    }

    // 11. Explosions, splashes, debris, stars & floating texts
    this.particles.renderParticles(ctx, viewMinX, viewMaxX, viewMinY, viewMaxY);
    if (!this.cleanFrame) this.particles.renderFloatingTexts(ctx, overheadScale);

    ctx.restore();

    // 11a. Add flashes and local highlights over the finished action.
    if (this.lightFlashes.length > 0 || darkness > 0.05 || ultra) {
      ctx.save();
      ctx.translate(vw * 0.5 + cam.shakeOffsetX, vh * 0.5 + cam.shakeOffsetY);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);
      lightingSys.drawWorldLights(this, ctx, engine, dt, darkness, {
        vw,
        vh,
        minX: viewMinX,
        maxX: viewMaxX,
        minY: viewMinY,
        maxY: viewMaxY,
      });
      ctx.restore();
    }

    // 11b. Screen-space crisp HiDPI Comic Speech Bubbles (1:1 Retina sharp at any zoom level!)
    const clampedAlpha = Math.min(1, alpha);
    const showSpeechLod = cam.zoom >= 0.48 * cam.viewScale;
    if (!this.cleanFrame && !tactical && showSpeechLod && engine.turnMachine.phase !== 'TURN_INTRO' && engine.speechBubbles.length > 0) {
      // On phones, reserve the space above fighters for aim, labels and real chat.
      const hideBanter = vh <= 520 || engine.config.practice;
      // Layout pass: place every visible bubble, then nudge overlapping ones apart so
      // two worms talking side by side never cover each other's text.
      const placed: { b: (typeof engine.speechBubbles)[number]; x: number; y: number; w: number; h: number }[] = [];
      for (let i = 0; i < engine.speechBubbles.length; i++) {
        const b = engine.speechBubbles[i];
        if (hideBanter && !b.playerEmote) continue;
        if (b.ownerPlayerId && this.mutedPlayerIds.has(b.ownerPlayerId)) continue;
        if (WormRenderer.speechBubbleAlpha(b) <= 0.02) continue;
        const bx = b.prevX !== undefined ? b.prevX + (b.x - b.prevX) * clampedAlpha : b.x;
        const by = b.prevY !== undefined ? b.prevY + (b.y - b.prevY) * clampedAlpha : b.y;
        if (bx < viewMinX - 120 || bx > viewMaxX + 120) continue;
        const sxScreen = vw * 0.5 + cam.shakeOffsetX + (bx - cam.x) * cam.zoom;
        const syScreen = vh * 0.5 + cam.shakeOffsetY + (by - 75 - cam.y) * cam.zoom;
        const rect = WormRenderer.layoutSpeechBubble(b, sxScreen, syScreen, bubbleScale, vw, vh, uiScale);
        if (rect) placed.push({ b, ...rect });
      }
      resolveSpeechBubbleOverlaps(placed, vh, uiScale);
      for (const p of placed) {
        // Preserve player messages. Hold back automatic banter while its final
        // position would hide the impact readout or another fighter's health.
        if (!p.b.playerEmote && this.particles.overlapsLabel(
          cam.x + (p.x - vw * .5 - cam.shakeOffsetX) / cam.zoom,
          cam.y + (p.y - vh * .5 - cam.shakeOffsetY) / cam.zoom,
          p.w * .5 / cam.zoom, p.h * .5 / cam.zoom,
        )) continue;
        WormRenderer.drawSpeechBubble(ctx, p.b, p.x, p.y, bubbleScale);
      }
    }

    // 11c. Off-screen worm edge arrows (team color + distance in meters!)
    if (showEdges) {
      overlayDraw.drawOffscreenWormArrows(this, ctx, engine, vw, vh, cam);
    }

    // 12. Screen-space Weather Visual Overlay (rain, hail, fog, sandstorm, gale, sun glow)
    if (engine.weather !== 'clear') {
      overlayDraw.drawWeatherOverlay(ctx, engine.weather, engine.wind, vw, vh, t);
    }
    // Readable over fog and rain, like the rest of the interface.
    if (tactical) drawTacticalOverlay(ctx, engine, vw, vh, this, t);
    if (showAim && activeWorm?.isCharging && !engine.config.demoMode && engine.canPlayerControl(engine.localPlayerId)) {
      drawChargeGauge(ctx, engine, activeWorm, vw, vh, uiScale);
    }
    if (hasFilter) {
      // Grade the composed frame once, including additive lights and transparent layers.
      ctx.save();
      ctx.resetTransform();
      ctx.filter =
        this.photoFilter === 'noir'
          ? 'grayscale(1) contrast(1.25)'
          : this.photoFilter === 'retro'
            ? 'sepia(0.85) hue-rotate(48deg) contrast(1.15) saturate(1.3)'
            : this.photoFilter === 'comic'
              ? 'contrast(1.32) saturate(1.45)'
              : 'sepia(0.38) saturate(1.5) hue-rotate(-14deg)';
      ctx.drawImage(ctx.canvas, 0, 0);
      ctx.restore();
    }
  }

  /** The pictures Ultra's compositor draws with: the same ground, sky and hills as High. */
  sceneArt(engine: GameEngine, vw: number, vh: number, dpr: number): SceneArt {
    this.ensureTerrain();
    const biome = getBiomeById(engine.config.biome);
    if (this.terrainVisuals.needsTextureRefresh()) this.terrainVisuals.repaintWithTextures(engine.terrain);
    skySys.ensureCachedSkyAndHills(this, vw, vh, biome, dpr, engine.timeOfDay, false);
    this.terrainDetail = wantsTerrainDetail(engine.camera.viewScale * dpr, this.terrainDetail);
    const terrain = this.terrainVisuals.finish.source(this.terrainVisuals.canvas, true, engine.timeOfDay, biome.id,
      false, false, this.terrainDetail ? this.terrainVisuals.detailSource : null);
    // Slabs are lifted from the ground on screen, as in the Canvas path
    this.terrainPicture = terrain;
    const hills = this.midHillCanvas;
    return {
      terrain,
      terrainVersion: this.terrainVisuals.visualVersion,
      sky: this.bgCanvas,
      skyVersion: this.skyVersion,
      hills,
      hillWidth: (hills?.width ?? 0) / this.hillScale,
      hillHeight: (hills?.height ?? 0) / this.hillScale,
    };
  }

  /**
   * Transparent 1:1 Retina 2D overlay pass used when MatchGpuRenderer owns the 2.5D world scene.
   * Zero sky/terrain/water/reflection/2D-particle work — draws ONLY crisp HUD-world markers,
   * eyes/visors, held weapons, aim guides, tombstones, ropes, story props, floating numbers & speech bubbles!
   */
  renderOverlay(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    dt: number,
    logicalWidth?: number,
    logicalHeight?: number,
  ): void {
    this.ensureTerrain();
    // Release legacy 2D UltraScene/WebGL2 passes so we never keep duplicate offscreen backing stores
    if (this.ultraScene) this.releaseUltra();

    const vw = logicalWidth ?? ctx.canvas.width;
    const vh = logicalHeight ?? ctx.canvas.height;
    ctx.clearRect(0, 0, vw, vh);
    lightingSys.drawStoryAtmosphere(ctx, engine, vw, vh);

    const biome = getBiomeById(engine.config.biome);
    const cam = engine.camera;
    const t = engine.elapsedTime;
    const alpha = engine.renderAlpha;
    const uiScale = getUiPixelScale();
    const bubbleScale = this.speechBubbleScale * uiScale;
    const overheadScale = Math.min(
      1.8,
      Math.max(1, uiScale / Math.max(0.01, cam.viewScale)) * this.speechBubbleScale,
    );

    // Age flash lights (shared with GpuLightManager) and floating damage numbers
    for (let i = this.lightFlashes.length - 1; i >= 0; i--) {
      this.lightFlashes[i].life -= dt;
      if (this.lightFlashes[i].life <= 0) this.lightFlashes.splice(i, 1);
    }
    const halfW = (vw * 0.5) / cam.zoom + 80;
    const halfH = (vh * 0.5) / cam.zoom + 80;
    const viewMinX = cam.x - halfW;
    const viewMaxX = cam.x + halfW;
    const viewMinY = cam.y - halfH;
    const viewMaxY = cam.y + halfH;
    this.particles.update(dt, engine.wind, viewMinX, viewMaxX);

    ctx.save();
    ctx.translate(vw * 0.5 + cam.shakeOffsetX, vh * 0.5 + cam.shakeOffsetY);
    if (cam.shakeRoll !== 0) ctx.rotate(cam.shakeRoll);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // Leaves, snow, embers and wisps in the air
    this.particles.renderAmbient(ctx, viewMinX, viewMaxX, viewMinY, viewMaxY);

    // Falling terrain chunks
    this.drawFallingChunks(ctx, engine, alpha, viewMinX, viewMaxX, viewMinY, viewMaxY, biome.soilBase);

    // Physical Tombstones
    for (let i = 0; i < engine.worms.length; i++) {
      const worm = engine.worms[i];
      if (!worm.alive && !worm.drowned && worm.tombstoneX !== undefined && worm.tombstoneY !== undefined) {
        if (worm.tombstoneX < viewMinX || worm.tombstoneX > viewMaxX || worm.tombstoneY < viewMinY || worm.tombstoneY > viewMaxY) continue;
        WormRenderer.drawTombstone(ctx, worm.tombstoneX, worm.tombstoneY, worm.name, worm.tombstoneAngle ?? 0, this.tombstoneStyle);
      }
    }

    // Active Vine Whip ropes
    for (let i = 0; i < engine.worms.length; i++) {
      const worm = engine.worms[i];
      if (worm.alive && worm.rope.active) {
        const wx = worm.prevX + (worm.x - worm.prevX) * alpha;
        const wy = worm.prevY + (worm.y - worm.prevY) * alpha;
        WeaponRenderer.drawVineRope(ctx, worm, wx, wy);
      }
    }

    // Aim trajectory guides & Ghost Shot
    const activeTeam = engine.getActiveTeam();
    const activeWorm = engine.getActiveWorm();
    const showAim = !this.cleanFrame && (
      engine.turnMachine.phase === 'PLAYER_CONTROL' || engine.turnMachine.phase === 'CHARGING'
    );
    const selectedWeaponDef = activeTeam ? getWeaponById(activeTeam.selectedWeapon) : null;
    const weatherDef = getWeatherById(engine.weather);
    const hawkEye = isArmed(activeWorm, 'hawk_eye');
    const fogHidesGuide = weatherDef.hidesTrajectory && activeWorm?.type !== 'ghost' && !hawkEye;

    if (showAim && activeTeam && activeTeam.controller === 'human' && !fogHidesGuide) {
      const charging = Boolean(activeWorm?.isCharging && selectedWeaponDef?.chargeable);
      const preview = (engine.config.practice || hawkEye) && charging;
      if (preview) drawPracticeArc(ctx, engine, activeWorm!, activeTeam);
      else if (engine.config.aimAssistArc && charging && !engine.config.normalizeStats && engine.canPlayerControl(engine.localPlayerId)) {
        drawAimAssistArc(ctx, engine, activeWorm!, activeTeam);
      }
      const ghost = preview ? null : activeWorm?.lastShot ?? activeTeam.lastShot;
      if (ghost && ghost.points.length >= 2) worldDraw.drawGhostShot(ctx, ghost);
    }

    // Tactical symbols replace the detailed markers once the complete map is in view (same rule as render()).
    const tactical = cam.overview && !this.cleanFrame && cam.zoom <= cam.overviewZoom * 1.05;

    // Crisp worm overlays (eyes/visors, overhead HP/nameplates, held items, shields, active weapon + aim)
    const opts = this.wormDrawOpts;
    const leftEdge = cam.x - (vw * .5 + cam.shakeOffsetX) / cam.zoom;
    const rightEdge = leftEdge + vw / cam.zoom;
    opts.viewLeft = leftEdge + 3;
    opts.viewRight = rightEdge - 3;
    const showEdges = !this.cleanFrame && !engine.config.demoMode && !cam.overview;
    opts.reservePlate = this.particles.beginTextLayout(showEdges);
    opts.skipBody = true;
    opts.shader = undefined;
    opts.hdSprite = undefined;
    opts.biome = biome.id;
    opts.daylight = engine.timeOfDay;
    opts.flashes = this.lightFlashes;
    for (let i = 0; i < engine.worms.length; i++) {
      const worm = engine.worms[i];
      if (!worm.alive) continue;
      if (tactical && worm.hp > 0 && !engine.story?.isBenched(worm.id) && !worm.isCharging) continue;
      const drawX = worm.prevX + (worm.x - worm.prevX) * alpha;
      const drawY = worm.prevY + (worm.y - worm.prevY) * alpha;
      if (drawX < viewMinX || drawX > viewMaxX || drawY < viewMinY || drawY > viewMaxY) continue;

      const isActive = worm.id === activeWorm?.id;
      let effHint: WormDrawOptions['effectivenessHint'] = null;
      if (
        showAim && !engine.config.demoMode && !engine.hideMatchupHints && activeWorm && activeTeam &&
        activeTeam.controller === 'human' && selectedWeaponDef && selectedWeaponDef.baseDamage > 0 &&
        worm.teamId !== activeWorm.teamId
      ) {
        const eff = getTypeEffectiveness(selectedWeaponDef.type, worm.type);
        const hi = Boolean(worm.aimedAt);
        if (eff.category === 'super') effHint = hi ? EFF_HINTS.superOn : EFF_HINTS.superOff;
        else if (eff.category === 'weak') effHint = hi ? EFF_HINTS.weakOn : EFF_HINTS.weakOff;
        else if (eff.category === 'immune') effHint = hi ? EFF_HINTS.immuneOn : EFF_HINTS.immuneOff;
      }

      const storyScale = engine.story ? engine.story.visualScale(worm.id) : 1;
      opts.x = drawX;
      opts.y = storyScale !== 1 ? drawY - (storyScale - 1) * 16 : drawY;
      opts.scale = storyScale;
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
      opts.teamColor = this.teamColorMap.get(worm.teamId) ?? '#FACC15';
      opts.teamShape = this.colorblindMode ? this.teamShapeMap.get(worm.teamId) : undefined;
      const isOwnWorm = engine.localPlayerId
        ? worm.ownerPlayerId === engine.localPlayerId
        : engine.teamById.get(worm.teamId)?.controller === 'human';
      opts.shiny = isOwnWorm && this.shinySkins.has(worm.skinId);
      opts.name = isOwnWorm && this.masteryStarSkins.has(worm.skinId) ? `${worm.name} ★` : worm.name;
      if (!isOwnWorm && this.nemesisWormIds.has(worm.id)) opts.name = `💢 ${opts.name}`;
      if (worm.signatureGuard) opts.name = `🛡️ ${opts.name}`;
      if (engine.config.practice && !isOwnWorm) opts.name = TYPE_META[worm.type].label;
      opts.ownerName = worm.ownerName;
      opts.rankColor = worm.ownerPlayerId ? rankColorFor(engine.config, worm.ownerPlayerId) : undefined;
      opts.botControlled = Boolean(worm.botControlled);
      opts.disconnected = Boolean(worm.disconnected);
      opts.showOverhead = !this.cleanFrame && !engine.config.demoMode && !cam.overview &&
        drawX >= leftEdge && drawX <= rightEdge &&
        (this.overheadMode === 'always' || isActive || Boolean(worm.aimedAt) || worm.hurtTimer > 0);
      opts.isActive = isActive && !engine.config.demoMode;
      opts.evolved = Boolean(worm.evolved);
      opts.stamina = worm.stamina;
      opts.maxStamina = worm.maxStamina;
      opts.heldItem = worm.heldItem;
      opts.heldItemUsed = Boolean(worm.heldItemUsed);
      opts.hasGrudge = Boolean(worm.grudgeTargetWormId || (activeWorm?.grudgeTargetWormId && activeWorm.grudgeTargetWormId === worm.id));
      opts.aimedAt = Boolean(worm.aimedAt);
      opts.overheadScale = overheadScale;
      opts.effectivenessHint = effHint && engine.config.practice ? { ...effHint, label: effHint.label.split(' ')[0] } : effHint;

      WormRenderer.drawWorm(ctx, opts);

      if (isActive && activeTeam && worm.dyingPhase !== 'countdown' && (showAim || engine.turnMachine.phase === 'ACTION_ACTIVE')) {
        const weaponLight = characterLight(
          biome.id, engine.timeOfDay, drawX, drawY, worm.facing, worm.slopeAngle,
          this.lightFlashes, worm.isCharging ? worm.chargeRatio : 0,
        );
        WeaponRenderer.drawEquippedWeaponAndAim(
          ctx, worm, activeTeam.selectedWeapon,
          showAim && activeTeam.controller === 'human' && !fogHidesGuide,
          t, drawX, drawY, weaponLight,
        );
        if (
          showAim && activeTeam.controller === 'human' && !fogHidesGuide && selectedWeaponDef &&
          !((engine.config.practice || hawkEye) && worm.isCharging) && selectedWeaponDef.blastRadius >= 24 &&
          !selectedWeaponDef.requiresTargetClick && (selectedWeaponDef.gravityScale ?? 1) <= 0.35
        ) {
          overlayDraw.drawAimBlastPreview(ctx, engine, worm, selectedWeaponDef.blastRadius, t);
        }
      }
    }
    opts.skipBody = false;

    if (engine.story) drawStoryLayer(ctx, engine, t, alpha, viewMinX, viewMaxX, viewMaxY);
    // Crates and shots are GPU sprites: only their warnings go on this layer
    const lerp = Math.min(1, alpha);
    for (const c of tactical ? [] : engine.crates) {
      if (!c.alive) continue;
      const x = c.prevX !== undefined ? c.prevX + (c.x - c.prevX) * lerp : c.x;
      const y = c.prevY !== undefined ? c.prevY + (c.y - c.prevY) * lerp : c.y;
      worldDraw.drawCrateMarkers(ctx, c, t, x, y);
      if (c.parachute) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(c.bobPhase) * 0.14);
        worldDraw.drawChuteCords(ctx);
        ctx.restore();
      }
    }
    for (const p of engine.projectiles) {
      if (!p.alive) continue;
      WeaponRenderer.drawProjectileMarkers(ctx, p, t,
        p.prevX !== undefined ? p.prevX + (p.x - p.prevX) * alpha : p.x,
        p.prevY !== undefined ? p.prevY + (p.y - p.prevY) * alpha : p.y);
    }
    if (engine.hyperBeam?.active) WeaponRenderer.drawHyperBeam(ctx, engine.hyperBeam, t);

    if (showAim && activeTeam && activeTeam.controller === 'human') {
      const wDef = getWeaponById(activeTeam.selectedWeapon);
      if (wDef.requiresTargetClick) {
        const tx = engine.usingKeyboardTarget ? engine.targetCursorX : this.hoverWorldX;
        const ty = engine.usingKeyboardTarget ? engine.targetCursorY : this.hoverWorldY;
        if (tx !== null && ty !== null) overlayDraw.drawTargetOverlay(ctx, wDef.id, tx, ty, engine, t);
      }
    }

    if (engine.story && engine.story.darkness > 0) {
      drawStoryDarkness(ctx, engine, viewMinX, viewMinY, viewMaxX, viewMaxY);
    }

    if (!this.cleanFrame) this.particles.renderFloatingTexts(ctx, overheadScale);
    ctx.restore();

    // Screen-space 1:1 Retina Speech Bubbles
    const clampedAlpha = Math.min(1, alpha);
    const showSpeechLod = cam.zoom >= 0.48 * cam.viewScale;
    if (!this.cleanFrame && !tactical && showSpeechLod && engine.turnMachine.phase !== 'TURN_INTRO' && engine.speechBubbles.length > 0) {
      const hideBanter = vh <= 520 || engine.config.practice;
      const placed: { b: (typeof engine.speechBubbles)[number]; x: number; y: number; w: number; h: number }[] = [];
      for (let i = 0; i < engine.speechBubbles.length; i++) {
        const b = engine.speechBubbles[i];
        if (hideBanter && !b.playerEmote) continue;
        if (b.ownerPlayerId && this.mutedPlayerIds.has(b.ownerPlayerId)) continue;
        if (WormRenderer.speechBubbleAlpha(b) <= 0.02) continue;
        const bx = b.prevX !== undefined ? b.prevX + (b.x - b.prevX) * clampedAlpha : b.x;
        const by = b.prevY !== undefined ? b.prevY + (b.y - b.prevY) * clampedAlpha : b.y;
        if (bx < viewMinX - 120 || bx > viewMaxX + 120) continue;
        const sxScreen = vw * 0.5 + cam.shakeOffsetX + (bx - cam.x) * cam.zoom;
        const syScreen = vh * 0.5 + cam.shakeOffsetY + (by - 75 - cam.y) * cam.zoom;
        const rect = WormRenderer.layoutSpeechBubble(b, sxScreen, syScreen, bubbleScale, vw, vh, uiScale);
        if (rect) placed.push({ b, ...rect });
      }
      resolveSpeechBubbleOverlaps(placed, vh, uiScale);
      for (const p of placed) {
        // Automatic banter yields to the impact readout and other fighters' health (player messages stay).
        if (!p.b.playerEmote && this.particles.overlapsLabel(
          cam.x + (p.x - vw * .5 - cam.shakeOffsetX) / cam.zoom,
          cam.y + (p.y - vh * .5 - cam.shakeOffsetY) / cam.zoom,
          p.w * .5 / cam.zoom, p.h * .5 / cam.zoom,
        )) continue;
        WormRenderer.drawSpeechBubble(ctx, p.b, p.x, p.y, bubbleScale);
      }
    }

    if (showEdges) overlayDraw.drawOffscreenWormArrows(this, ctx, engine, vw, vh, cam);
    if (tactical) drawTacticalOverlay(ctx, engine, vw, vh, this, t);
    if (showAim && activeWorm?.isCharging && !engine.config.demoMode && engine.canPlayerControl(engine.localPlayerId)) {
      drawChargeGauge(ctx, engine, activeWorm, vw, vh, uiScale);
    }
  }

  renderMinimap(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    this.ensureTerrain();
    return minimapDraw.renderMinimap(this, ctx, engine);
  }
}

const BUBBLE_GAP = 6;

/**
 * Pushes overlapping speech bubbles apart vertically (oldest keeps its spot, newer ones
 * stack above it; if there is no room above, they go below instead).
 */
export function resolveSpeechBubbleOverlaps(
  rects: { x: number; y: number; w: number; h: number }[],
  viewportH: number,
  hudScale: number = 1,
): void {
  for (let i = 1; i < rects.length; i++) {
    const r = rects[i];
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      for (let j = 0; j < i; j++) {
        const o = rects[j];
        const overlapX = Math.abs(r.x - o.x) < (r.w + o.w) * 0.5 + BUBBLE_GAP;
        const overlapY = Math.abs(r.y - o.y) < (r.h + o.h) * 0.5 + BUBBLE_GAP;
        if (!overlapX || !overlapY) continue;
        const above = o.y - (o.h + r.h) * 0.5 - BUBBLE_GAP;
        const below = o.y + (o.h + r.h) * 0.5 + BUBBLE_GAP;
        const minY = r.h * 0.5 + 58 * hudScale;
        r.y = above >= minY ? above : Math.min(below, viewportH - r.h * 0.5 - 86 * hudScale);
        moved = true;
      }
      if (!moved) break;
    }
  }
}
