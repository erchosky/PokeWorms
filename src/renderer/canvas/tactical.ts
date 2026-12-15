import type { GameEngine } from '../../engine/GameEngine';
import type { CrateKind, SurfaceZoneKind, WormEntity } from '../../engine/types';
import { TYPE_META } from '../../data/typeChart';

import type { CanvasRenderer } from '../CanvasRenderer';
import { spriteLoader } from '../SpriteLoader';
import { assetLoader } from '../AssetLoader';
import { getUiBakeScale } from '../wormUiBitmaps';
import { TEAM_SHAPES } from './rendererShared';
import { placeMapLabels, type MapLabel } from './tacticalLayout';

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

const WIDTH = 100;
const HEIGHT = 38;
const ink = '#06112b';

// One bitmap per live entity. A moving or pulsing marker never repaints its portrait or text.
// A new match releases the old cards along with the worms, including rematches.
const portraits = new WeakMap<WormEntity, { key: string; canvas: HTMLCanvasElement }>();

function getCard(w: WormEntity, label: string, color: string, active: boolean, shiny: boolean) {
  const sprite = (shiny && spriteLoader.getShiny(w.skinId)) || spriteLoader.getSprite(w.skinId);
  const typeIcon = assetLoader.getTypeIcon(w.type);
  const hp = Math.ceil(w.hp);
  const scale = getUiBakeScale();
  const key = [label, color, active, hp, w.maxHp, w.type, w.skinId, shiny, !!sprite, !!typeIcon, scale].join('|');
  const cached = portraits.get(w);
  if (cached?.key === key) return cached.canvas;
  const canvas = cached?.canvas ?? document.createElement('canvas');
  canvas.width = Math.ceil(WIDTH * scale);
  canvas.height = Math.ceil(HEIGHT * scale);
  const g = canvas.getContext('2d');
  if (!g) return;
  g.scale(scale, scale);
  const gradient = g.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, active ? '#7e521d' : '#304e7b');
  gradient.addColorStop(.52, active ? '#40281b' : '#152449');
  gradient.addColorStop(1, ink);
  g.fillStyle = gradient;
  g.beginPath();
  g.roundRect(2, 2, WIDTH - 4, HEIGHT - 4, [15, 8, 8, 15]);
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = ink;
  g.stroke();
  g.strokeStyle = active ? '#ffdb35' : color;
  g.lineWidth = 1.6;
  g.stroke();
  g.beginPath();
  g.arc(19, 19, 14, 0, 2 * Math.PI);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = ink;
  g.stroke();
  if (sprite) g.drawImage(sprite, 3, 3, 32, 32);
  g.textBaseline = 'middle';
  g.font = '1000 11px Nunito, system-ui, sans-serif';
  g.fillStyle = active ? '#ffec9d' : '#fff';
  g.fillText(label, 36, 11, 58);
  const ratio = Math.min(1, hp / Math.max(1, w.maxHp));
  g.fillStyle = ratio <= .25 ? '#fda4af' : '#fff';
  g.font = '1000 12px Nunito, system-ui, sans-serif';
  g.fillText(String(hp), 36, 23, 35);
  g.fillStyle = '#020919';
  g.fillRect(35, 29, 42, 4);
  g.fillStyle = ratio > .5 ? '#4ade80' : ratio > .25 ? '#facc15' : '#fb7185';
  g.fillRect(36, 30, 40 * ratio, 2);
  if (typeIcon) g.drawImage(typeIcon, 78, 16, 16, 16);
  else {
    g.fillStyle = TYPE_META[w.type].color;
    g.beginPath();
    g.arc(86, 24, 6, 0, Math.PI * 2);
    g.fill();
  }
  portraits.set(w, { key, canvas });
  return canvas;
}

interface UnitPin extends MapLabel {
  worm: WormEntity;
  color: string;
}

export function drawTacticalOverlay(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  vw: number,
  vh: number,
  renderer: CanvasRenderer,
  t: number,
): void {
  const cam = engine.camera;
  const toScreen = (x: number, y: number) => ({
    x: vw * 0.5 + cam.shakeOffsetX + (x - cam.x) * cam.zoom,
    y: vh * 0.5 + cam.shakeOffsetY + (y - cam.y) * cam.zoom,
  });
  const ui = Math.max(0.89, Math.min(1.45, vh / 680, vw / 1080));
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

  // Mark the actual water level before the labels, including on rising-water turns.
  const water = toScreen(0, engine.waterLevel).y;
  if (water > 0 && water < vh) {
    ctx.strokeStyle = 'rgba(125,211,252,0.8)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, water);
    ctx.lineTo(vw, water);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const pins: UnitPin[] = [];
  const active = engine.getActiveWorm();
  const alpha = engine.renderAlpha;
  for (const w of engine.worms) {
    if (!w.alive || w.hp <= 0 || engine.story?.isBenched(w.id)) continue;
    const p = toScreen(w.prevX + (w.x - w.prevX) * alpha, w.prevY + (w.y - w.prevY) * alpha);
    // The camera is still travelling when the overview first opens.
    if (p.x < -8 || p.x > vw + 8 || p.y < -8 || p.y > vh + 8) continue;
    pins.push({ ...p, left: 0, top: 0, worm: w, color: renderer.teamColorMap.get(w.teamId) ?? '#facc15' });
  }
  const width = Math.round(WIDTH * ui);
  const height = Math.round(HEIGHT * ui);
  const compact = vh <= 520;
  placeMapLabels(pins, width, height, vw, engine.config.practice ? (compact ? 100 : 126) : (compact ? 60 : 94),
    vh - (compact ? 65 : 106));

  ctx.lineCap = 'round';
  for (const pin of pins) {
    const { x, y, top, left, color, worm } = pin;
    const current = worm === active;
    const rim = current ? '#ffdb35' : '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(left + width / 2, top + height / 2);
    ctx.lineTo(x, y);
    ctx.lineWidth = 4;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = rim;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, current ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (current) {
      ctx.beginPath();
      ctx.arc(x, y, 11 + 2 * Math.sin(t * 5), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  for (const { worm: w, color, left, top } of pins) {
    const own = engine.localPlayerId ? w.ownerPlayerId === engine.localPlayerId
      : engine.teamById.get(w.teamId)?.controller === 'human';
    const name = engine.config.practice && !own ? TYPE_META[w.type].label : w.name;
    const shape = renderer.colorblindMode ? TEAM_SHAPES[engine.teams.findIndex(team => team.id === w.teamId)] : '';
    const label = (shape ? shape + ' ' : '') + (renderer.nemesisWormIds.has(w.id) ? '💢' : '') +
      (w.signatureGuard || w.shieldActive ? '🛡️' : '') + (name.length > 11 ? name.slice(0, 10) + '…' : name);
    const card = getCard(w, label, color, w === active, own && renderer.shinySkins.has(w.skinId));
    if (card) ctx.drawImage(card, left, top, width, height);
  }
  ctx.restore();
}
