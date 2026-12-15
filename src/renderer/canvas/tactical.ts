import type { GameEngine } from '../../engine/GameEngine';
import type { CrateKind, SurfaceZoneKind } from '../../engine/types';
import { TYPE_META } from '../../data/typeChart';

/**
 * Tactical view overlay (whole map on screen): big readable markers drawn in screen space on
 * top of the world, so long shots can be planned without scrolling blind. Worms as team discs
 * with their type colour and HP, the active one pulsing; mines, crates and elemental zones as
 * large glyphs. Presentation only.
 */

const ZONE_GLYPH: Partial<Record<SurfaceZoneKind, string>> = {
  fire: '🔥',
  toxic: '☠️',
  water: '💧',
  ice: '❄️',
  bush: '🌿',
  psychic: '🌀',
  mud: '🟤',
  cursed: '👻',
  smoke: '💨',
  steam: '♨️',
};

const CRATE_GLYPH: Partial<Record<CrateKind, string>> = {
  medkit: '➕',
  ammo: '📦',
  mine: '💣',
  berry: '🍓',
  rare_weapon: '⭐',
  trap: '📦',
  weather: '🌦️',
  held_item: '🎒',
};

export function drawTacticalOverlay(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  vw: number,
  vh: number,
  teamColors: ReadonlyMap<string, string>,
  nemesis: ReadonlySet<string>,
  t: number,
): void {
  const cam = engine.camera;
  const toScreen = (x: number, y: number) => ({
    x: vw * 0.5 + (x - cam.x) * cam.zoom,
    y: vh * 0.5 + (y - cam.y) * cam.zoom,
  });
  const ui = Math.max(0.85, Math.min(1.5, Math.min(vw, vh) / 620));
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Elemental zones first (under everything)
  for (const z of engine.surfaceZones.zones) {
    const g = ZONE_GLYPH[z.kind];
    if (!g) continue;
    const p = toScreen(z.x, z.y);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = 'rgba(15,23,42,0.55)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(11 * ui, z.radius * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.font = `${Math.round(15 * ui)}px system-ui, sans-serif`;
    ctx.fillText(g, p.x, p.y);
  }

  // Crates and mines
  for (const c of engine.crates) {
    if (!c.alive) continue;
    const p = toScreen(c.x, c.y);
    const mine = c.kind === 'mine';
    ctx.fillStyle = mine ? 'rgba(127,29,29,0.92)' : 'rgba(30,41,59,0.9)';
    ctx.strokeStyle = mine ? '#F87171' : '#FCD34D';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 12 * ui, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = `${Math.round(13 * ui)}px system-ui, sans-serif`;
    ctx.fillText(CRATE_GLYPH[c.kind] ?? '📦', p.x, p.y + 0.5);
  }

  // Worms
  const active = engine.getActiveWorm();
  for (const w of engine.worms) {
    if (!w.alive || w.hp <= 0) continue;
    const p = toScreen(w.x, w.y);
    const color = teamColors.get(w.teamId) ?? '#FACC15';
    const r = 15 * ui;
    if (w.id === active?.id) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 6);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.45 + pulse * 0.45;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 6 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = color;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Type ring
    ctx.strokeStyle = TYPE_META[w.type].color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r - 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(11 * ui)}px ui-rounded, system-ui, sans-serif`;
    ctx.fillText(String(Math.ceil(w.hp)), p.x, p.y + 0.5);
    const label = `${nemesis.has(w.id) ? '💢 ' : ''}${w.signatureGuard ? '🛡️ ' : ''}${w.name.slice(0, 10)}`;
    ctx.font = `800 ${Math.round(10 * ui)}px ui-rounded, system-ui, sans-serif`;
    const tw = ctx.measureText(label).width + 8;
    ctx.fillStyle = 'rgba(15,23,42,0.85)';
    ctx.beginPath();
    ctx.roundRect(p.x - tw / 2, p.y - r - 16 * ui, tw, 13 * ui, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(label, p.x, p.y - r - 9.5 * ui);
  }

  // Water line and the header hint
  const water = toScreen(0, engine.waterLevel).y;
  if (water > 0 && water < vh) {
    ctx.strokeStyle = 'rgba(56,189,248,0.7)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, water);
    ctx.lineTo(vw, water);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.font = `900 ${Math.round(12 * ui)}px ui-rounded, system-ui, sans-serif`;
  const head = 'VISTA TÁCTICA · M, rueda o pellizco para volver';
  const hw = ctx.measureText(head).width + 20;
  ctx.fillStyle = 'rgba(15,23,42,0.88)';
  ctx.beginPath();
  ctx.roundRect(vw / 2 - hw / 2, vh - 34 * ui, hw, 22 * ui, 8);
  ctx.fill();
  ctx.fillStyle = '#FCD34D';
  ctx.fillText(head, vw / 2, vh - 23 * ui);
  ctx.restore();
}
