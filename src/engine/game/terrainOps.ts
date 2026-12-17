/**
 * GameEngine system — Terrain carving, detached falling chunks, un-sticking worms and terrain resync.
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { getBiomeById } from '../../data/biomes';
import { CombatResolver } from '../CombatResolver';
import { TerrainGenerator } from '../TerrainGenerator';
import { decodeMaskRle, DetachedChunkDescriptor, DirtyRect, encodeMaskRle } from '../TerrainMask';
import { FallingTerrainChunk, GRAVITY, WORLD_WIDTH, WORM_HALF_H, WORM_HALF_W } from '../types';
import type { TerrainCarveOp } from '../../net/protocol';
import type { GameEngine } from '../GameEngine';
import * as combatSys from './combat';

/**
 * Repaints everything the last extractDetachedChunks call removed from the mask: every slab
 * that broke loose plus the crumbs it erased in place (otherwise they would linger on screen
 * with no collision).
 */
function repaintDetachedTerrain(engine: GameEngine, detached: readonly DetachedChunkDescriptor[]): void {
  // Before the repaint: the picture of each slab is still on screen to be lifted.
  if (detached.length > 0) engine.listeners.onTerrainSlabsCut?.(detached);
  const onDirty = engine.listeners.onTerrainRegionDirty;
  if (!onDirty) return;
  for (let i = 0; i < detached.length; i++) {
    const d = detached[i];
    onDirty({ minX: d.minX - 4, minY: d.minY - 4, maxX: d.minX + d.width + 4, maxY: d.minY + d.height + 4 }, false);
  }
  const crumbs = engine.terrain.lastVaporizedRect;
  if (crumbs) {
    onDirty({ minX: crumbs.minX - 2, minY: crumbs.minY - 2, maxX: crumbs.maxX + 2, maxY: crumbs.maxY + 2 }, false);
  }
}

export function spawnDetachedChunksFromBlast(
  engine: GameEngine,
  cx: number,
  cy: number,
  blastRadius: number,
): void {
  const maxCells = engine.config.topography === 'floating' ? 220 : 360;
  const detached = engine.terrain.extractDetachedChunks(cx, cy, blastRadius, maxCells, 8);
  // Repaint the detached slabs and erased crumbs immediately from mask.data (no ghost terrain!)
  repaintDetachedTerrain(engine, detached);
  if (detached.length === 0) return;
  engine.emitEvent({ type: 'terrain_collapse', x: cx, y: cy, value: detached.length });

  for (let i = 0; i < detached.length; i++) {
    const d = detached[i];
    // Wake any worms standing on top of this newly detached slab so they drop cleanly instead of hovering!
    for (let wIdx = 0; wIdx < engine.worms.length; wIdx++) {
      const w = engine.worms[wIdx];
      if (!w.alive) continue;
      if (
        w.x >= d.minX - WORM_HALF_W &&
        w.x <= d.minX + d.width + WORM_HALF_W &&
        w.y + WORM_HALF_H >= d.minY - 8 &&
        w.y - WORM_HALF_H <= d.minY + d.height + 8
      ) {
        w.grounded = false;
      }
    }

    const centerX = d.minX + d.width * 0.5;
    const centerY = d.minY + d.height * 0.5;
    const dx = centerX - cx;
    const pushX = Math.max(-65, Math.min(65, dx * 0.38));
    const chunk: FallingTerrainChunk = {
      id: engine.nextId('chunk'),
      originX: d.minX,
      originY: d.minY,
      x: centerX,
      y: centerY,
      prevX: centerX,
      prevY: centerY,
      vx: pushX,
      vy: -24 - (i % 2) * 14,
      angle: 0,
      vAngle: (dx >= 0 ? 1 : -1) * Math.min(0.65, 0.18 + 8 / Math.max(24, d.width)),
      width: d.width,
      height: d.height,
      pixelCount: d.pixelCount,
      dominantMaterial: d.dominantMaterial,
      pixels: d.pixels,
      age: 0,
      alive: true,
    };
    engine.fallingChunks.push(chunk);
    engine.listeners.onTerrainChunkDetached?.(chunk);
  }
  engine.surfaceZones.pruneUnsupportedZones(engine.terrain, engine.waterLevel);
}

export function unstuckWormsInRect(
  engine: GameEngine,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): void {
  for (let i = 0; i < engine.worms.length; i++) {
    const w = engine.worms[i];
    if (!w.alive) continue;
    if (
      w.x + WORM_HALF_W < minX ||
      w.x - WORM_HALF_W > maxX ||
      w.y + WORM_HALF_H < minY ||
      w.y - WORM_HALF_H > maxY
    ) {
      continue;
    }
    // Push overlapping worm upward out of newly welded terrain so it NEVER gets buried!
    if (engine.terrain.hasBodyCollision(w.x, w.y, WORM_HALF_W - 2, WORM_HALF_H - 2)) {
      for (let lift = 2; lift <= Math.max(48, maxY - minY + 24); lift += 2) {
        if (!engine.terrain.hasBodyCollision(w.x, w.y - lift, WORM_HALF_W - 2, WORM_HALF_H - 2)) {
          w.y -= lift;
          w.prevY = w.y;
          w.vy = Math.min(w.vy, -45);
          w.grounded = false;
          break;
        }
      }
    }
  }
}

export function updateFallingChunks(engine: GameEngine, dt: number): void {
  if (engine.remoteControlled) return;
  const biome = getBiomeById(engine.config.biome);
  for (let i = engine.fallingChunks.length - 1; i >= 0; i--) {
    const c = engine.fallingChunks[i];
    if (!c.alive) {
      engine.fallingChunks.splice(i, 1);
      continue;
    }
    c.prevX = c.x;
    c.prevY = c.y;
    c.age += dt;
    c.vy += GRAVITY * 0.92 * dt;

    // Horizontal wall/bridge collision check so falling slabs never phase through terrain!
    const nextX = c.x + c.vx * dt;
    const sideProbeX = nextX + Math.sign(c.vx) * (c.width * 0.45);
    if (
      sideProbeX <= 8 ||
      sideProbeX >= WORLD_WIDTH - 8 ||
      (c.vx !== 0 &&
        (engine.terrain.isSolid(sideProbeX, c.y) ||
          engine.terrain.isSolid(sideProbeX, c.y - c.height * 0.25)))
    ) {
      c.vx *= -0.3;
    } else {
      c.x = nextX;
    }

    c.y += c.vy * dt;
    // Keep large weldable slabs upright as they fall so re-welding never visually snaps angle!
    c.angle = c.pixelCount >= 220 ? c.angle * 0.92 : c.angle + c.vAngle * dt;

    // Drown in fluid (splash at exact fluid waterline)
    if (c.y + c.height * 0.25 >= engine.waterLevel) {
      c.alive = false;
      engine.listeners.onTerrainChunkLanded?.(c, false);
      engine.emitEvent({
        type: 'splash',
        x: c.x,
        y: engine.waterLevel,
        isLava: biome.isLavaLike,
        intensity: Math.min(1.3, 0.55 + c.pixelCount / 900),
      });
      engine.fallingChunks.splice(i, 1);
      continue;
    }

    // Interact with crates & mines in the falling chunk's path!
    for (let ci = 0; ci < engine.crates.length; ci++) {
      const cr = engine.crates[ci];
      if (!cr.alive) continue;
      if (
        Math.abs(cr.x - c.x) <= c.width * 0.48 + 14 &&
        Math.abs(cr.y - c.y) <= c.height * 0.48 + 14
      ) {
        if (cr.kind === 'mine') {
          cr.mineTriggered = true;
          cr.mineFuse = Math.min(cr.mineFuse ?? 0.3, 0.3);
        } else {
          cr.grounded = false;
          cr.vy = Math.max(cr.vy, c.vy * 0.6);
        }
      }
    }

    // Crush damage routed through full CombatResolver / applyHitToWorm pipeline (scales with worm weight!)
    if (c.vy > 75 && c.age > 0.08) {
      const halfW = c.width * 0.45 + WORM_HALF_W;
      const halfH = c.height * 0.45 + WORM_HALF_H;
      for (let wIdx = 0; wIdx < engine.worms.length; wIdx++) {
        const w = engine.worms[wIdx];
        if (!w.alive || w.hp <= 0) continue;
        if (Math.abs(w.x - c.x) <= halfW && Math.abs(w.y - c.y) <= halfH) {
          const weight = CombatResolver.getEffectiveWeight(w);
          const rawCrush = Math.max(6, Math.min(24, Math.round((5 + c.pixelCount / 110 + c.vy * 0.02) / Math.sqrt(weight))));
          const kbScale = 1 / weight;
          combatSys.applyHitToWorm(engine,
            {
              wormId: w.id,
              damage: rawCrush,
              knockbackVx: (c.vx * 0.7 + (w.x >= c.x ? 55 : -55)) * kbScale,
              knockbackVy: -95 * kbScale,
              typeMultiplier: 1,
              effectivenessCategory: 'neutral',
              effectivenessLabel: '🪨 Aplastamiento',
              appliedStatus: null,
              passiveTriggered: null,
            },
            undefined,
            engine.getActiveTeam()?.id,
            'neutral_mine',
          );
          c.alive = false;
          engine.listeners.onTerrainChunkLanded?.(c, false);
          break;
        }
      }
      if (!c.alive) {
        engine.fallingChunks.splice(i, 1);
        continue;
      }
    }

    // Check solid terrain impact below chunk bottom
    const footY = c.y + c.height * 0.46;
    const hitGround =
      c.age > 0.08 &&
      c.vy > 0 &&
      (engine.terrain.isSolid(c.x, footY) ||
        engine.terrain.isSolid(c.x - c.width * 0.3, footY) ||
        engine.terrain.isSolid(c.x + c.width * 0.3, footY));

    if (hitGround || c.age > 6.0) {
      c.alive = false;
      const shouldReweld = hitGround && c.pixelCount >= 220;
      if (shouldReweld) {
        const destX = Math.round(c.x - c.width * 0.5);
        const destY = Math.round(c.y - c.height * 0.5);
        const dirty = engine.terrain.stampChunkPixels(destX, destY, c.width, c.height, c.pixels);
        engine.terrainVersion++;
        unstuckWormsInRect(engine, destX, destY, destX + c.width, destY + c.height);
        engine.listeners.onTerrainRegionDirty?.(dirty, false);
        engine.listeners.onTerrainChunkWelded?.({
          kind: 'weld',
          x: destX,
          y: destY,
          w: c.width,
          h: c.height,
          rle: encodeMaskRle(c.pixels),
        });
        engine.camera.triggerShake(Math.min(7, 2.5 + c.pixelCount / 350), 0.18);
      }
      engine.listeners.onTerrainChunkLanded?.(c, shouldReweld);
      engine.fallingChunks.splice(i, 1);
    }
  }
}

/**
 * Applies an authoritative terrain operation (circle, beam, or chunk re-weld)
 * on remote clients and emits the exact dirty rect for pixel-accurate TerrainVisuals repaint!
 */
export function applyCarveOp(
  engine: GameEngine,
  op: TerrainCarveOp,
  animateVisuals: boolean = true,
): DirtyRect {
  if (op.kind === 'circle') {
    const crater = engine.terrain.carveCircle(op.cx, op.cy, op.radius, Boolean(op.isFire));
    engine.terrainVersion++;
    if (animateVisuals) {
      engine.listeners.onTerrainRegionDirty?.(crater, true);
    }
    // Run identical deterministic detachment mask cleanup on remote clients (chunks themselves render via delta.fc!)
    if (op.radius >= 20 && crater.pixelsRemoved >= 24) {
      const maxCells = engine.config.topography === 'floating' ? 220 : 360;
      const detached = engine.terrain.extractDetachedChunks(op.cx, op.cy, op.radius, maxCells, 8);
      if (animateVisuals) repaintDetachedTerrain(engine, detached);
    }
    return crater;
  } else if (op.kind === 'beam') {
    if (op.seg) {
      // Dig: replay the authority's per-tick carves first (order-free: carving only removes pixels)
      const seg = op.seg;
      for (let i = 0; i + 3 < seg.length; i += 4) {
        engine.terrain.carveBeam(seg[i], seg[i + 1], seg[i + 2], seg[i + 3], op.radius, Boolean(op.isFire));
      }
    }
    const beam = engine.terrain.carveBeam(op.x0, op.y0, op.x1, op.y1, op.radius, Boolean(op.isFire));
    engine.terrainVersion++;
    if (animateVisuals) {
      engine.listeners.onTerrainRegionDirty?.(beam, true);
    }
    const maxCells = engine.config.topography === 'floating' ? 220 : 360;
    if (op.sup) {
      // Exactly the support check the server ran after this carve
      const detached = engine.terrain.extractDetachedChunks(op.sup[0], op.sup[1], op.sup[2], maxCells, 8);
      if (animateVisuals) repaintDetachedTerrain(engine, detached);
    } else if (beam.pixelsRemoved >= 24) {
      // Ops without `sup` (older servers): the beam weapon's own check (WeaponExecutor)
      const beamHalfLen = Math.hypot(op.x1 - op.x0, op.y1 - op.y0) * 0.5;
      const detached = engine.terrain.extractDetachedChunks(
        (op.x0 + op.x1) * 0.5,
        (op.y0 + op.y1) * 0.5,
        beamHalfLen + op.radius + 24,
        maxCells,
        8,
      );
      if (animateVisuals) repaintDetachedTerrain(engine, detached);
    }
    return beam;
  } else if (op.kind === 'girder') {
    const rect = engine.terrain.stampGirder(op.cx, op.cy, 46, 8, op.a);
    engine.terrainVersion++;
    if (animateVisuals) {
      engine.listeners.onTerrainRegionDirty?.(rect, false);
    }
    return rect;
  } else {
    // Authoritative chunk re-weld from server!
    const pixels = new Uint8Array(op.w * op.h);
    decodeMaskRle(op.rle, pixels);
    const dirty = engine.terrain.stampChunkPixels(op.x, op.y, op.w, op.h, pixels);
    engine.terrainVersion++;
    if (animateVisuals) {
      engine.listeners.onTerrainRegionDirty?.(dirty, false);
    }
    return dirty;
  }
}

/**
 * Restores the exact base terrain mask (before replaying carveHistory or decoding RLE)
 * so full resynchronization always repairs any diverged client mask cleanly!
 */
export function regenerateBaseTerrain(engine: GameEngine): void {
  TerrainGenerator.generate(
    engine.terrain,
    engine.config.biome,
    engine.config.topography,
    engine.config.seed ^ 0xa5a5a5a5,
  );
  engine.terrain.primeCoarseConnectivity();
  engine.fallingChunks = [];
}

export function applyFullTerrainRle(
  engine: GameEngine,
  rle: readonly number[],
  targetVersion: number,
): void {
  decodeMaskRle(rle, engine.terrain.data);
  engine.terrain.primeCoarseConnectivity();
  engine.terrainVersion = targetVersion;
  engine.fallingChunks = [];
}
