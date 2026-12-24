import { WeatherId } from '../../data/weather';
import { GameEngine } from '../../engine/GameEngine';
import { WORLD_WIDTH, WORM_HALF_H, WORM_HALF_W } from '../../engine/types';
import type { CanvasRenderer } from '../CanvasRenderer';
import { assetLoader } from '../AssetLoader';
type Haze = 'fog' | 'sun' | 'sandstorm';
const hazeCache = new Map<Haze, HTMLCanvasElement>();
function haze(kind: Haze): HTMLCanvasElement {
  const cached = hazeCache.get(kind);
  if (cached) return cached;
  const tile = document.createElement('canvas');
  tile.width = kind === 'sandstorm' ? 2 : 192;
  tile.height = 192;
  const g = tile.getContext('2d')!;
  const gradient = kind === 'sandstorm'
    ? g.createLinearGradient(0, 192, 0, 0)
    : g.createRadialGradient(96, 96, 0, 96, 96, 96);
  gradient.addColorStop(0, kind === 'fog' ? '#dbeafe60' : kind === 'sun' ? '#fff29c63' : '#d977063d');
  gradient.addColorStop(1, 'transparent');
  g.fillStyle = gradient;
  g.fillRect(0, 0, tile.width, tile.height);
  hazeCache.set(kind, tile);
  return tile;
}

export function drawWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  weather: WeatherId,
  wind: number,
  vw: number,
  vh: number,
  t: number,
): void {
  ctx.save();
  // The mist, dust and sun glow are small blurred pictures stretched over most of the screen.
  // Bicubic smoothing tripled the cost of the whole frame in fog and sandstorms for no detail.
  ctx.imageSmoothingQuality = 'low';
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
    ctx.drawImage(haze('sandstorm'), 0, vh * 0.62, vw, vh * 0.38);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.48)';
    ctx.beginPath();
    for (let i = 0; i < 36; i++) {
      const x = ((i * 107 + t * 440) % (vw + 40)) - 20;
      const y = ((i * 67 + ((i & 3) * 19)) % vh);
      ctx.rect(x, y, 6, 2);
    }
    ctx.fill();
  } else if (weather === 'fog') {
    const mist = haze('fog');
    for (let b = 0; b < 2; b++) {
      const bw = vw * 0.9;
      const bx = (b * vw + t * (16 + b * 7)) % (vw + bw) - bw;
      ctx.drawImage(mist, bx, vh * (0.08 + b * 0.36), bw, vh * 0.42);
    }
  } else if (weather === 'sun') {
    const radius = Math.min(vw, vh) * (0.32 + Math.sin(t * 0.75) * 0.012);
    ctx.drawImage(haze('sun'), vw * 0.32 - radius, vh * 0.18 - radius, radius * 2, radius * 2);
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

export function drawTargetOverlay(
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
    const strikeImg = assetLoader.getUiSprite('thunder_target');
    if (strikeImg) {
      const size = 42 * pulse;
      ctx.drawImage(strikeImg, 0, 1, 236, 236, -size / 2, -size / 2, size, size);
    } else {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 18 * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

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
    // Match WeaponExecutor exactly. A stationary cursor can still become
    // blocked by an opponent, a terrain edit, or rising water between turns.
    const valid = wy <= engine.waterLevel - 22 &&
      engine.terrain.isAreaClear(wx, wy, WORM_HALF_W - 1, WORM_HALF_H - 1) &&
      !engine.worms.some((w) => w.alive && w.hp > 0 && w.id !== engine.activeWormId &&
        Math.hypot(w.x - wx, w.y - wy) < WORM_HALF_W * 2 + 4);
    ctx.strokeStyle = valid ? '#4ADE80' : '#EF4444';
    ctx.fillStyle = valid ? 'rgba(74, 222, 128, 0.22)' : 'rgba(239, 68, 68, 0.22)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 16 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const portalImg = assetLoader.getUiSprite('teleport_target');
    if (portalImg) {
      // Swirling portal on top; the green/red disc underneath still says whether the spot is valid
      ctx.save();
      ctx.rotate(t * 1.6);
      ctx.globalAlpha = valid ? 1 : 0.45;
      const size = 40 * pulse;
      ctx.drawImage(portalImg, 0, 1, 240, 240, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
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
    const valid = !overlapsWorm && wy <= engine.waterLevel - 16 && wy >= 40;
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

export function drawAimBlastPreview(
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

const edgeRows = new Uint32Array(8);

export function drawOffscreenWormArrows(
  canvasRenderer: CanvasRenderer,
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  vw: number,
  vh: number,
  cam: GameEngine['camera'],
): void {
  const margin = 30;
  const minSx = margin;
  const maxSx = vw - margin;
  // Phones stack two rows of HUD at the top: 66 px left the badges half hidden under them
  const minSy = vh <= 520 ? 82 : 66;
  const maxSy = vh - 76;
  // A camera return can send the entire opposing team off the same edge.
  // Reserve one bit per row on each side, above the touch controls.
  const sideBottom = vh <= 520 ? Math.max(minSy, vh - 164) : maxSy;
  const rows = Math.max(1, Math.min(31, 1 + Math.floor((sideBottom - minSy) / 34)));
  const spacing = Math.max(34, (sideBottom - minSy) / 30);
  const screenX = vw * .5 + cam.shakeOffsetX;
  const screenY = vh * .5 + cam.shakeOffsetY;
  const radius = 18 / cam.zoom;
  // Four columns cover a crowded side even on short landscape screens.
  edgeRows.fill(0);
  ctx.save();
  for (let i = 0; i < engine.worms.length; i++) {
    const w = engine.worms[i];
    if (!w.alive || w.hp <= 0) continue;
    const sx = screenX + (w.x - cam.x) * cam.zoom;
    const sy = screenY + (w.y - cam.y) * cam.zoom;
    // Keep the distance badge off a visible worm as the camera slides
    // past it. The top and bottom have fixed HUD bands, the sides don't.
    if (sx >= 0 && sx <= vw && sy >= 46 && sy <= vh - 56) continue;
    // Feet behind the bottom HUD but name plate still in view: the plate already says who and where
    if (sx >= 0 && sx <= vw && sy > vh - 56 && sy - 60 * cam.zoom < maxSy) continue;
    let clampedX = Math.max(minSx, Math.min(maxSx, sx));
    let clampedY = Math.max(minSy, Math.min(maxSy, sy));
    if (sx < 0 || sx > vw) {
      const side = sx < 0 ? 0 : 4;
      let slot = side;
      let best = -1;
      let nearest = Infinity;
      // Try the edge first, then move inwards around an occupied name plate.
      // Reusing a row would paint two distances on top of each other.
      for (let column = 0; column < 4 && best < 0; column++) {
        const x = sx < 0 ? minSx + 36 * column : maxSx - 36 * column;
        if (Math.abs(x - vw * .5) < vw * .2) break;
        slot = side + column;
        const used = edgeRows[slot];
        const worldX = cam.x + (x - screenX) / cam.zoom;
        for (let row = 0; row < rows; row++) {
          if (used & (1 << row)) continue;
          const y = sideBottom - spacing * row;
          const distance = Math.abs(sy - y);
          if (distance >= nearest) continue;
          if (canvasRenderer.particles.overlapsLabel(worldX, cam.y + (y - screenY) / cam.zoom, radius)) continue;
          nearest = distance;
          best = row;
          clampedX = x;
          clampedY = y;
        }
      }
      if (best < 0) continue;
      edgeRows[slot] |= 1 << best;
    }
    const angle = Math.atan2(sy - clampedY, sx - clampedX);
    const distMeters = Math.max(1, Math.round(Math.hypot(w.x - cam.x, w.y - cam.y) / 24));
    const color = canvasRenderer.teamColorMap.get(w.teamId) ?? '#FACC15';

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
