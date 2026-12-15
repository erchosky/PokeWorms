import type { GameEngine } from '../../engine/GameEngine';
import { Physics } from '../../engine/Physics';
import { CHARGE_PER_SECOND, FIXED_DT, TeamState, WormEntity } from '../../engine/types';
import { WeaponExecutor } from '../../engine/WeaponExecutor';

/** Full practice preview: four seconds cover normal fuses. */
export const PRACTICE_ARC_TICKS = 240;
/**
 * Aim assist (Quick match / Casual, never Ranked): only the first ~0.45 s of the flight, so the
 * player sees the launch direction and power but still has to read the wind and the drop.
 */
export const AIM_ASSIST_ARC_TICKS = 27;

/** Simulate release on the next tick against the current scene. Moving targets may change the result. */
export function practiceArc(engine: GameEngine, worm: WormEntity, team: TeamState, maxTicks: number = PRACTICE_ARC_TICKS) {
  const power = Math.max(0.15, Math.min(1, worm.chargeRatio + FIXED_DT * CHARGE_PER_SECOND));
  const shot = WeaponExecutor.createChargedProjectile(worm, team, power, 'preview');
  const env = { wind: engine.wind, weather: engine.weather, surfaceZones: engine.surfaceZones };
  const points = [{ x: shot.x, y: shot.y }];
  let impact = false;
  // Never mark the cutoff or a lost shot as a hit.
  for (let i = 1; i <= maxTicks; i++) {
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

/** Short launch guide: a fading dotted stub along the start of the flight, no impact marker. */
export function drawAimAssistArc(ctx: CanvasRenderingContext2D, engine: GameEngine, worm: WormEntity, team: TeamState) {
  const { points, shot } = practiceArc(engine, worm, team, AIM_ASSIST_ARC_TICKS);
  if (points.length < 2) return;
  const color = shot.perfectShot ? '#fde047' : '#e0f2fe';
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 1; i < points.length; i++) {
    const fade = 1 - (i - 1) / points.length;
    ctx.globalAlpha = 0.15 + 0.75 * fade;
    ctx.beginPath();
    ctx.arc(points[i].x, points[i].y, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = '#0c183d';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(points[i].x, points[i].y, 2.1, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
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
