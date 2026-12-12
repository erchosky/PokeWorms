import type { GameEngine } from '../../engine/GameEngine';
import { Physics } from '../../engine/Physics';
import { CHARGE_PER_SECOND, FIXED_DT, TeamState, WormEntity } from '../../engine/types';
import { WeaponExecutor } from '../../engine/WeaponExecutor';

/** Simulate release on the next tick against the current scene. Moving targets may change the result. */
export function practiceArc(engine: GameEngine, worm: WormEntity, team: TeamState) {
  const power = Math.max(0.15, Math.min(1, worm.chargeRatio + FIXED_DT * CHARGE_PER_SECOND));
  const shot = WeaponExecutor.createChargedProjectile(worm, team, power, 'preview');
  const env = { wind: engine.wind, weather: engine.weather, surfaceZones: engine.surfaceZones };
  const points = [{ x: shot.x, y: shot.y }];
  let impact = false;
  // Four seconds cover normal fuses. Never mark the cutoff or a lost shot as a hit.
  for (let i = 1; i <= 240; i++) {
    const result = Physics.stepProjectile(shot, FIXED_DT, engine.wind, engine.waterLevel,
      engine.terrain, engine.worms, env);
    if (result.drowned) break;
    if (result.exploded || result.bounced || i % 3 === 0) points.push({ x: shot.x, y: shot.y });
    if (result.exploded) {
      impact = true;
      break;
    }
  }
  return { points, impact, shot, power };
}

export function drawPracticeArc(ctx: CanvasRenderingContext2D, engine: GameEngine, worm: WormEntity, team: TeamState) {
  const { points, impact, shot, power } = practiceArc(engine, worm, team);
  const color = shot.perfectShot ? '#fde047' : '#67e8f9';
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const point of points) ctx.lineTo(point.x, point.y);
  ctx.setLineDash([2, 10]);
  ctx.strokeStyle = '#0c183dcc';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.setLineDash([]);
  if (impact) {
    ctx.beginPath();
    ctx.arc(shot.x, shot.y, shot.blastRadius, 0, Math.PI * 2);
    ctx.fillStyle = color + '23';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(shot.x, shot.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#101b39';
    ctx.fill();
    ctx.stroke();
  }
  ctx.translate(worm.x, worm.y + 35);
  ctx.scale(1 / engine.camera.zoom, 1 / engine.camera.zoom);
  ctx.fillStyle = '#101b39f2';
  ctx.beginPath();
  ctx.roundRect(-48, -11, 96, 22, 10);
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(worm.aimAngle * 180 / Math.PI)}°  ·  ${Math.round(power * 100)}%`, 0, 4);
  ctx.restore();
}
