import { BiomeId, getBiomeById } from '../data/biomes';
import { getTypeEffectiveness } from '../data/typeChart';
import { getWeaponById } from '../data/weapons';
import { getWeatherById } from '../data/weather';
import { GameEngine } from '../engine/GameEngine';
import { EngineEvent, FallingTerrainChunk, TimeOfDay, WORLD_HEIGHT, WORLD_WIDTH } from '../engine/types';
import { DirtyRect, TerrainMask } from '../engine/TerrainMask';
import { assetLoader } from './AssetLoader';
import { ParticleSystem } from './ParticleSystem';
import { TerrainVisuals } from './TerrainVisuals';
import { WeaponRenderer } from './WeaponRenderer';
import { TombstoneStyle, WormDrawOptions, WormRenderer } from './WormRenderer';
import { OUTLINE, TEAM_SHAPES, PhotoFilterId, EFF_HINTS } from './canvas/rendererShared';
import * as skySys from './canvas/skyLayers';
import * as worldDraw from './canvas/worldDrawing';
import * as overlayDraw from './canvas/overlays';
import * as minimapDraw from './canvas/minimap';
import * as eventSys from './canvas/rendererEvents';
export type { PhotoFilterId } from './canvas/rendererShared';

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
  lightFlashes: { x: number; y: number; r: number; life: number; maxLife: number; color: string }[] = [];
  bgTimeOfDay: TimeOfDay = 'day';
  private lastTrailEmit = new Map<string, number>();
  teamColorMap = new Map<string, string>();
  private teamShapeMap = new Map<string, '▲' | '●' | '■' | '◆'>();
  skidEmitCooldown = new Map<string, number>();
  private mutedPlayerIds = new Set<string>();
  chunkSprites = new Map<string, HTMLCanvasElement>();

  setMutedPlayerIds(ids: readonly string[]): void {
    this.mutedPlayerIds.clear();
    for (let i = 0; i < ids.length; i++) {
      this.mutedPlayerIds.add(ids[i]);
    }
  }

  // Cached sky & parallax layers (zero per-frame gradient or sin/cos hill allocations!)
  bgCanvas: HTMLCanvasElement | null = null;
  bgBiomeId: BiomeId | null = null;
  bgWidth: number = 0;
  bgHeight: number = 0;
  bgDpr: number = 1;
  bgHasSkySprite: boolean = false;
  farHillCanvas: HTMLCanvasElement | null = null;
  midHillCanvas: HTMLCanvasElement | null = null;
  hillHasFarSprite: boolean = false;
  hillHasMidSprite: boolean = false;
  hillTimeOfDay: TimeOfDay = 'day';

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
  hillBiomeId: BiomeId | null = null;
  hillBandH: number = 0;

  // Cached downscaled minimap terrain (rebuilt ONLY when terrain visuals change!)
  minimapTerrainCanvas: HTMLCanvasElement | null = null;
  minimapTerrainVersion: number = -1;
  minimapW: number = 0;
  minimapH: number = 0;
  private lastTrailPruneAt: number = 0;

  // Cached teleport validity (only recompute when cursor moves >= 3px!)
  lastTeleCheckX: number = -9999;
  lastTeleCheckY: number = -9999;
  lastTeleValid: boolean = false;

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
    return eventSys.handleTerrainChunkLanded(this, chunk, rewelded);
  }

  handleEngineEvent(event: EngineEvent): void {
    return eventSys.handleEngineEvent(this, event);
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
    skySys.ensureCachedSkyAndHills(this, vw, vh, biome, curDpr, engine.timeOfDay);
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
      skySys.drawAurora(ctx, vw, vh, t);
    }
    const hillTopY = vh - this.hillBandH;
    skySys.drawTiledStrip(ctx, this.farHillCanvas, vw, hillTopY, cam.x * 0.12);
    skySys.drawTiledStrip(ctx, this.midHillCanvas, vw, hillTopY, cam.x * 0.26);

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
      worldDraw.drawSurfaceZone(ctx, z, t);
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
        const pal = eventSys.getMaterialDebrisPalette(this, c.dominantMaterial);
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
        worldDraw.drawGhostShot(ctx, ghost);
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
          overlayDraw.drawAimBlastPreview(ctx, engine, worm, selectedWeaponDef.blastRadius, t);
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
          overlayDraw.drawTargetOverlay(this, ctx, wDef.id, tx, ty, engine, t);
        }
      }
    }

    // 10. Animated Water / Lava / Mist Fluid Layer (clipped to visible camera X!)
    worldDraw.drawFluid(ctx, biome, engine.waterLevel, t, viewMinX, viewMaxX);

    // 10b. Interactive weather splashes/snow glints on terrain surfaces
    if (engine.weather === 'rain' || engine.weather === 'hail') {
      worldDraw.drawTerrainWeatherImpacts(ctx, engine, viewMinX, viewMaxX, t);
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
      // Layout pass: place every visible bubble, then nudge overlapping ones apart so
      // two worms talking side by side never cover each other's text.
      const placed: { b: (typeof engine.speechBubbles)[number]; x: number; y: number; w: number; h: number }[] = [];
      for (let i = 0; i < engine.speechBubbles.length; i++) {
        const b = engine.speechBubbles[i];
        if (b.ownerPlayerId && this.mutedPlayerIds.has(b.ownerPlayerId)) continue;
        if (WormRenderer.speechBubbleAlpha(b) <= 0.02) continue;
        const bx = b.prevX !== undefined ? b.prevX + (b.x - b.prevX) * clampedAlpha : b.x;
        const by = b.prevY !== undefined ? b.prevY + (b.y - b.prevY) * clampedAlpha : b.y;
        if (bx < viewMinX - 120 || bx > viewMaxX + 120) continue;
        const sxScreen = vw * 0.5 + cam.shakeOffsetX + (bx - cam.x) * cam.zoom;
        const syScreen = vh * 0.5 + cam.shakeOffsetY + (by - 58 - cam.y) * cam.zoom;
        const rect = WormRenderer.layoutSpeechBubble(b, sxScreen, syScreen, this.speechBubbleScale, vw, vh);
        if (rect) placed.push({ b, ...rect });
      }
      resolveSpeechBubbleOverlaps(placed, vh);
      for (const p of placed) {
        WormRenderer.drawSpeechBubble(ctx, p.b, p.x, p.y, this.speechBubbleScale);
      }
    }

    // 11c. Off-screen worm edge arrows (team color + distance in meters!)
    if (!engine.config.demoMode) {
      overlayDraw.drawOffscreenWormArrows(this, ctx, engine, vw, vh, cam);
    }

    // 12. Screen-space Weather Visual Overlay (rain, hail, fog, sandstorm, gale, sun glow)
    if (engine.weather !== 'clear') {
      overlayDraw.drawWeatherOverlay(ctx, engine.weather, engine.wind, vw, vh, t);
    }
    if (hasFilter) {
      ctx.restore();
    }
  }

  renderMinimap(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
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
        const minY = r.h * 0.5 + 58;
        r.y = above >= minY ? above : Math.min(below, viewportH - r.h * 0.5 - 86);
        moved = true;
      }
      if (!moved) break;
    }
  }
}
