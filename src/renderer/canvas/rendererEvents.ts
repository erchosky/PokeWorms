import { ElementType, TYPE_META } from '../../data/typeChart';
import type { ExplosionSheetId } from '../AssetLoader';
import { getBiomeById } from '../../data/biomes';
import { EngineEvent, FallingTerrainChunk } from '../../engine/types';
import { TERRAIN_HARD, TERRAIN_ICE, TERRAIN_SOFT, TERRAIN_WOOD } from '../../engine/TerrainMask';
import type { CanvasRenderer } from '../CanvasRenderer';

export const POISON_TINT = '#C467F6';

/** Which animated explosion an impact uses: poison for Bomba Lodo, otherwise the attack's element. */
function explosionSheetFor(weaponId: string | undefined, attackType: ElementType | undefined): ExplosionSheetId {
  if (weaponId === 'sludge_bomb') return 'poison';
  switch (attackType) {
    case 'water':
    case 'electric':
    case 'grass':
    case 'ghost':
    case 'psychic':
    case 'rock':
      return attackType;
    case 'fighting':
      return 'rock';
    default:
      // fire, normal, dragon (flaming meteors) and mines
      return 'fire';
  }
}

export function handleEngineEvent(canvasRenderer: CanvasRenderer, event: EngineEvent): void {
  switch (event.type) {
    case 'explosion':
      if (event.x !== undefined && event.y !== undefined) {
        const r = event.radius ?? 40;
        const sheet = explosionSheetFor(event.weaponId, event.attackType);
        const tint = sheet === 'poison' ? POISON_TINT
          : event.weaponId === 'super_pokeball' ? '#FDE047'
          : sheet === 'fire' ? undefined : TYPE_META[sheet].color;
        canvasRenderer.particles.spawnExplosion(
          event.x,
          event.y,
          r,
          tint,
          getMaterialDebrisPalette(canvasRenderer, event.material),
          sheet,
        );
        canvasRenderer.disturbProps?.(event.x, event.y, r);
        canvasRenderer.lightFlashes.push({
          x: event.x,
          y: event.y,
          r: Math.max(95, r * 3.4),
          life: 0.34,
          maxLife: 0.34,
          color: tint ?? '#FB923C',
        });
      }
      break;
    case 'heal_pulse':
      if (event.x !== undefined && event.y !== undefined) {
        canvasRenderer.lightFlashes.push({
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
        canvasRenderer.lightFlashes.push({
          x: event.x,
          y: event.y,
          r: 85,
          life: 0.32,
          maxLife: 0.32,
          color: '#38BDF8',
        });
      }
      break;
    case 'story_prop_break':
      if (event.x !== undefined && event.y !== undefined) {
        const color = event.text === 'effigy' ? '#FACC15' : event.text === 'sprout' ? '#4ADE80' : '#D6D3D1';
        canvasRenderer.particles.spawnExplosion(event.x, event.y, 30, color);
        canvasRenderer.particles.spawnBounceStars(event.x, event.y - 10);
        canvasRenderer.lightFlashes.push({ x: event.x, y: event.y, r: 120, life: 0.4, maxLife: 0.4, color: '#A3E635' });
      }
      break;
    case 'story_twist':
      if (event.x !== undefined && event.y !== undefined) {
        canvasRenderer.particles.spawnExplosion(event.x, event.y, 26, '#4ADE80');
      }
      break;
    case 'evolution':
    case 'combo':
    case 'legendary_event':
      if (event.x !== undefined && event.y !== undefined) {
        canvasRenderer.particles.spawnExplosion(event.x, event.y, 34, event.color ?? '#FACC15');
      }
      break;
    case 'floating_text':
      if (event.x !== undefined && event.y !== undefined && event.text) {
        canvasRenderer.particles.spawnFloatingText(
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
        canvasRenderer.particles.spawnSplash(
          event.x,
          event.y,
          Boolean(event.isLava),
          event.intensity ?? 1,
        );
      }
      break;
    case 'teleport':
      if (event.x !== undefined && event.y !== undefined) {
        canvasRenderer.particles.spawnTeleportBurst(event.x, event.y);
      }
      if (event.endX !== undefined && event.endY !== undefined) {
        canvasRenderer.particles.spawnTeleportBurst(event.endX, event.endY);
      }
      break;
    case 'melee_hit':
      if (event.x !== undefined && event.y !== undefined) {
        canvasRenderer.particles.spawnExplosion(event.x, event.y, 18, '#FACC15');
      }
      break;
    case 'dig_tick':
      if (event.x !== undefined && event.y !== undefined) {
        canvasRenderer.particles.spawnTrail(event.x, event.y, '#B45309', 5);
      }
      break;
    case 'hyper_beam_fire':
      if (event.endX !== undefined && event.endY !== undefined) {
        canvasRenderer.particles.spawnExplosion(event.endX, event.endY, 65, '#FDE047', undefined, 'fire');
      }
      break;
    case 'worm_bounce':
      if (event.x !== undefined && event.y !== undefined) {
        canvasRenderer.particles.spawnBounceStars(event.x, event.y);
      }
      break;
    case 'worm_skid':
      if (event.x !== undefined && event.y !== undefined) {
        const key = `${Math.round(event.x / 20)}`;
        const now = performance.now();
        if (now - (canvasRenderer.skidEmitCooldown.get(key) ?? 0) > 65) {
          canvasRenderer.skidEmitCooldown.set(key, now);
          canvasRenderer.particles.spawnSkidDust(event.x, event.y);
        }
      }
      break;
    default:
      break;
  }
}

export function getMaterialDebrisPalette(
  canvasRenderer: CanvasRenderer,
  material?: number,
): readonly string[] | undefined {
  switch (material) {
    case TERRAIN_SOFT:
      return canvasRenderer.bgBiomeId === 'seafoam_islands'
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

export function handleTerrainChunkLanded(
  canvasRenderer: CanvasRenderer,
  chunk: FallingTerrainChunk,
  rewelded: boolean,
): void {
  const sprite = canvasRenderer.chunkSprites.get(chunk.id);
  if (sprite) {
    canvasRenderer.terrainVisuals.releaseChunkSprite(sprite);
    canvasRenderer.chunkSprites.delete(chunk.id);
  }
  const palette = getMaterialDebrisPalette(canvasRenderer, chunk.dominantMaterial);
  const biome = getBiomeById(canvasRenderer.bgBiomeId ?? 'kanto_meadow');
  canvasRenderer.particles.spawnDebrisBurst(
    chunk.x,
    chunk.y,
    palette ? palette[0] : biome.soilBase,
    rewelded ? 6 : 12,
  );
}
