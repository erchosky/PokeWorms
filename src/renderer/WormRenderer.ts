import { getHeldItemById, HeldItemId } from '../data/heldItems';
import { getSkinById, PokemonSkinId } from '../data/pokemonSkins';
import { SpeechBubbleEntity, WormEntity } from '../engine/types';
import { assetLoader } from './AssetLoader';
import { spriteLoader } from './SpriteLoader';

export interface WormDrawOptions {
  x: number;
  y: number;
  facing: 1 | -1;
  aimAngle: number;
  skinId: PokemonSkinId;
  animState: WormEntity['animState'];
  walkCycle: number;
  slopeAngle: number;
  hp: number;
  maxHp: number;
  displayHp?: number;
  recentDamageTaken?: number;
  shieldActive?: boolean;
  isCharging: boolean;
  airSpinAngle: number;
  hurtTimer?: number;
  skidding?: boolean;
  dyingPhase?: 'none' | 'countdown';
  dyingTimer?: number;
  status?: WormEntity['status'];
  time: number;
  scale?: number;
  teamColor?: string;
  name?: string;
  ownerName?: string;
  botControlled?: boolean;
  disconnected?: boolean;
  showOverhead?: boolean;
  isActive?: boolean;
  evolved?: boolean;
  stamina?: number;
  maxStamina?: number;
  heldItem?: HeldItemId;
  heldItemUsed?: boolean;
  hasGrudge?: boolean;
  aimedAt?: boolean;
  effectivenessHint?: { label: string; color: string; highlight: boolean } | null;
  teamShape?: '▲' | '●' | '■' | '◆';
}

const OUTLINE = '#141416';
const BASE_SPRITE_DRAW_SIZE = 44;

interface CachedUiBitmap {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

function getUiBakeScale(): number {
  if (typeof window === 'undefined') return 2;
  return Math.min(3, Math.max(2, window.devicePixelRatio || 2));
}

// Offscreen HiDPI supersampled sprite caches: razor-sharp Retina text with zero per-frame strokeText!
const overheadCache = new Map<string, CachedUiBitmap>();
const OVERHEAD_CACHE_MAX = 80;

const bubbleCache = new Map<string, CachedUiBitmap>();
const BUBBLE_CACHE_MAX = 48;

const tombstoneCache = new Map<string, CachedUiBitmap>();
const TOMBSTONE_CACHE_MAX = 32;

export type TombstoneStyle = 'pokeball' | 'crystal' | 'crown' | 'skull';

function getOrBakeTombstone(name: string, style: TombstoneStyle = 'pokeball'): CachedUiBitmap | null {
  if (typeof document === 'undefined') return null;
  const scale = getUiBakeScale();
  const label = name.slice(0, 8);
  const tombImg = style === 'pokeball' ? assetLoader.getWormFx('tombstone') : null;
  const cacheKey = `${label}|${style}|${tombImg ? 1 : 0}|${scale}`;
  const hit = tombstoneCache.get(cacheKey);
  if (hit) {
    // True LRU promotion on hit
    tombstoneCache.delete(cacheKey);
    tombstoneCache.set(cacheKey, hit);
    return hit;
  }
  if (tombstoneCache.size >= TOMBSTONE_CACHE_MAX) {
    const first = tombstoneCache.keys().next().value;
    if (first) tombstoneCache.delete(first);
  }
  const cw = 64;
  const ch = 52;
  const c = document.createElement('canvas');
  c.width = Math.ceil(cw * scale);
  c.height = Math.ceil(ch * scale);
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(scale, scale);

  g.translate(cw * 0.5, 35);
  if (tombImg) {
    // High-res carved mossy Pokéball gravestone sprite!
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    const drawSize = 36;
    g.drawImage(tombImg, -drawSize * 0.5, 13 - drawSize, drawSize, drawSize);
    g.font = '800 8.5px ui-rounded, system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillStyle = '#F8FAFC';
    g.strokeStyle = OUTLINE;
    g.lineWidth = 2.6;
    g.strokeText(label, 0, -24);
    g.fillText(label, 0, -24);
    const entry: CachedUiBitmap = { canvas: c, w: cw, h: ch };
    tombstoneCache.set(cacheKey, entry);
    return entry;
  }

  g.fillStyle = style === 'crown' ? '#92400E' : style === 'crystal' ? '#1E3A8A' : '#475569';
  g.strokeStyle = OUTLINE;
  g.lineWidth = 2.2;
  g.beginPath();
  g.roundRect(-13, 6, 26, 7, 3);
  g.fill();
  g.stroke();

  if (style === 'crystal') {
    g.fillStyle = '#38BDF8';
    g.beginPath();
    g.moveTo(0, -14);
    g.lineTo(10, -2);
    g.lineTo(7, 7);
    g.lineTo(-7, 7);
    g.lineTo(-10, -2);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(224, 242, 254, 0.55)';
    g.beginPath();
    g.moveTo(0, -12);
    g.lineTo(5, -2);
    g.lineTo(0, 5);
    g.closePath();
    g.fill();
  } else if (style === 'crown') {
    g.fillStyle = '#FACC15';
    g.beginPath();
    g.moveTo(-10, 7);
    g.lineTo(-11, -7);
    g.lineTo(-5, -1);
    g.lineTo(0, -11);
    g.lineTo(5, -1);
    g.lineTo(11, -7);
    g.lineTo(10, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#EF4444';
    g.beginPath();
    g.arc(0, 1, 2.5, 0, Math.PI * 2);
    g.fill();
  } else if (style === 'skull') {
    g.fillStyle = '#E2E8F0';
    g.beginPath();
    g.arc(0, -3, 10, Math.PI, 0);
    g.lineTo(8, 7);
    g.lineTo(-8, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#0F172A';
    g.beginPath();
    g.arc(-4, -2, 2.5, 0, Math.PI * 2);
    g.arc(4, -2, 2.5, 0, Math.PI * 2);
    g.fill();
  } else {
    g.fillStyle = '#CBD5E1';
    g.beginPath();
    g.rect(-11, -1, 22, 8);
    g.fill();

    g.fillStyle = '#B91C1C';
    g.beginPath();
    g.arc(0, -1, 11, Math.PI, 0);
    g.closePath();
    g.fill();

    g.fillStyle = '#1E293B';
    g.fillRect(-11, -2.5, 22, 3);

    g.strokeStyle = OUTLINE;
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(0, -1, 11, Math.PI, 0);
    g.lineTo(11, 7);
    g.lineTo(-11, 7);
    g.closePath();
    g.stroke();

    g.fillStyle = '#E2E8F0';
    g.beginPath();
    g.arc(0, -1, 3.2, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(-4, -10);
    g.lineTo(-1, -5);
    g.lineTo(-3, -2);
    g.stroke();
  }

  g.font = '800 8.5px ui-rounded, system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#E2E8F0';
  g.strokeStyle = OUTLINE;
  g.lineWidth = 2.4;
  g.strokeText(label, 0, -16);
  g.fillText(label, 0, -16);

  const entry: CachedUiBitmap = { canvas: c, w: cw, h: ch };
  tombstoneCache.set(cacheKey, entry);
  return entry;
}

const effBadgeCache = new Map<string, CachedUiBitmap>();
function getOrBakeEffBadge(label: string, color: string, highlight: boolean): CachedUiBitmap | null {
  if (typeof document === 'undefined') return null;
  const scale = getUiBakeScale();
  const key = `${label}|${color}|${highlight ? 1 : 0}|${scale}`;
  const hit = effBadgeCache.get(key);
  if (hit) return hit;
  const cw = 116;
  const ch = 26;
  const c = document.createElement('canvas');
  c.width = Math.ceil(cw * scale);
  c.height = Math.ceil(ch * scale);
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(scale, scale);
  g.font = highlight
    ? '900 11px ui-rounded, system-ui, sans-serif'
    : '800 9.5px ui-rounded, system-ui, sans-serif';
  const tw = Math.min(110, g.measureText(label).width + 12);
  const cx = cw * 0.5;
  const cy = ch * 0.5;
  g.fillStyle = 'rgba(15, 23, 42, 0.9)';
  g.strokeStyle = color;
  g.lineWidth = highlight ? 2.2 : 1.4;
  g.beginPath();
  g.roundRect(cx - tw * 0.5, cy - 9, tw, 18, 6);
  g.fill();
  g.stroke();
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, cx, cy + 0.5);
  const entry: CachedUiBitmap = { canvas: c, w: cw, h: ch };
  effBadgeCache.set(key, entry);
  return entry;
}

function getOrBakeOverhead(
  name: string,
  ownerName: string | undefined,
  hp: number,
  maxHp: number,
  teamColor: string,
  botControlled: boolean,
  disconnected: boolean,
  teamShape?: string,
): CachedUiBitmap | null {
  if (typeof document === 'undefined') return null;
  const scale = getUiBakeScale();
  const hpInt = Math.max(0, Math.ceil(hp));
  const low = hp / Math.max(1, maxHp) <= 0.25 ? 1 : 0;
  const badge = disconnected ? 'wifi' : botControlled ? 'bot' : '';
  const showOwner = ownerName && ownerName !== name ? ownerName : '';
  const shapePrefix = teamShape ? `${teamShape} ` : '';
  const key = `${shapePrefix}${name}|${showOwner}|${hpInt}|${low}|${teamColor}|${badge}|${scale}`;

  const cached = overheadCache.get(key);
  if (cached) {
    overheadCache.delete(key);
    overheadCache.set(key, cached);
    return cached;
  }

  if (overheadCache.size >= OVERHEAD_CACHE_MAX) {
    const firstKey = overheadCache.keys().next().value;
    if (firstKey) overheadCache.delete(firstKey);
  }

  const cw = 160;
  const ch = showOwner ? 58 : 44;
  const c = document.createElement('canvas');
  c.width = Math.ceil(cw * scale);
  c.height = Math.ceil(ch * scale);
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(scale, scale);

  const cx = cw * 0.5;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  let cursorY = 10;
  if (showOwner) {
    g.font = '800 9.5px ui-rounded, system-ui, sans-serif';
    g.lineWidth = 3;
    g.strokeStyle = OUTLINE;
    const ownerLabel = badge === 'wifi' ? `📵 ${showOwner}` : badge === 'bot' ? `🤖 ${showOwner}` : showOwner;
    g.strokeText(ownerLabel, cx, cursorY);
    g.fillStyle = '#E2E8F0';
    g.fillText(ownerLabel, cx, cursorY);
    cursorY += 13;
  }

  const displayName = !showOwner
    ? badge === 'wifi'
      ? `${shapePrefix}[OFF] ${name}`
      : badge === 'bot' && !name.startsWith('[CPU]')
        ? `${shapePrefix}[CPU] ${name}`
        : `${shapePrefix}${name}`
    : `${shapePrefix}${name}`;

  g.font = '900 11.5px ui-rounded, system-ui, sans-serif';
  g.lineWidth = 3.5;
  g.strokeStyle = OUTLINE;
  g.strokeText(displayName, cx, cursorY);
  g.fillStyle = teamColor;
  g.fillText(displayName, cx, cursorY);

  const hpText = `${hpInt}`;
  const boxW = hpText.length >= 3 ? 36 : 30;
  const boxH = 16;
  const boxY = cursorY + 17;
  g.fillStyle = '#0B1020';
  g.strokeStyle = teamColor;
  g.lineWidth = 2;
  g.fillRect(cx - boxW * 0.5, boxY - boxH * 0.5, boxW, boxH);
  g.strokeRect(cx - boxW * 0.5, boxY - boxH * 0.5, boxW, boxH);

  g.font = '900 12px ui-rounded, system-ui, sans-serif';
  g.fillStyle = low ? '#FCA5A5' : '#FFFFFF';
  g.fillText(hpText, cx, boxY + 0.5);

  const entry: CachedUiBitmap = { canvas: c, w: cw, h: ch };
  overheadCache.set(key, entry);
  return entry;
}

function wrapBubbleLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxLineWidth: number,
): string[] {
  if (ctx.measureText(text).width <= maxLineWidth) return [text];
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxLineWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= 2) break;
    }
  }
  if (current && lines.length < 3) lines.push(current);
  return lines;
}

function getOrBakeSpeechBubble(text: string, color: string, textScale: number = 1): CachedUiBitmap | null {
  if (typeof document === 'undefined') return null;
  const scale = getUiBakeScale();
  const scaleBucket = Math.round(textScale * 100);
  const key = `${text}|${color}|${scaleBucket}|${scale}`;
  const cached = bubbleCache.get(key);
  if (cached) {
    bubbleCache.delete(key);
    bubbleCache.set(key, cached);
    return cached;
  }

  if (bubbleCache.size >= BUBBLE_CACHE_MAX) {
    const firstKey = bubbleCache.keys().next().value;
    if (firstKey) bubbleCache.delete(firstKey);
  }

  const fontSize = Math.round(13.5 * textScale);
  const lineH = Math.round(fontSize * 1.32);
  const fontSpec = `800 ${fontSize}px ui-rounded, "SF Pro Rounded", system-ui, -apple-system, sans-serif`;

  const probe = document.createElement('canvas');
  const pctx = probe.getContext('2d');
  if (!pctx) return null;
  pctx.font = fontSpec;
  const maxTextW = Math.round(240 * textScale);
  const lines = wrapBubbleLines(pctx, text, maxTextW);
  const textW = Math.ceil(Math.max(...lines.map((l) => pctx.measureText(l).width)));
  const padX = Math.round(15 * textScale);
  const padY = Math.round(7 * textScale);
  const boxW = Math.max(Math.round(88 * textScale), textW + padX * 2 + 8);
  const boxH = lines.length * lineH + padY * 2;
  const tailH = Math.round(9 * textScale);
  const cw = boxW + 14;
  const ch = boxH + tailH + 10;

  // Bake at native Retina/HiDPI pixel density so dialogue text matches HTML/CSS crispness!
  probe.width = Math.ceil(cw * scale);
  probe.height = Math.ceil(ch * scale);
  const g = probe.getContext('2d');
  if (!g) return null;
  g.scale(scale, scale);

  const cx = cw * 0.5;
  const cy = boxH * 0.5 + 3;
  const radius = Math.round(11 * textScale);

  // Comic hard shadow
  g.fillStyle = OUTLINE;
  g.beginPath();
  g.roundRect(cx - boxW * 0.5 + 2.5, cy - boxH * 0.5 + 2.5, boxW, boxH, radius);
  g.fill();

  // Bubble body
  g.fillStyle = '#FFFDF5';
  g.strokeStyle = OUTLINE;
  g.lineWidth = 2.4;
  g.beginPath();
  g.roundRect(cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH, radius);
  g.fill();
  g.stroke();

  // Tail pointer
  g.beginPath();
  g.moveTo(cx - 6, cy + boxH * 0.5 - 1);
  g.lineTo(cx, cy + boxH * 0.5 + tailH);
  g.lineTo(cx + 6, cy + boxH * 0.5 - 1);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#FFFDF5';
  g.fillRect(cx - 5, cy + boxH * 0.5 - 3, 10, 4);

  // Team accent dot
  g.fillStyle = color;
  g.beginPath();
  g.arc(cx - boxW * 0.5 + 10, cy, 3.6 * textScale, 0, Math.PI * 2);
  g.fill();

  g.font = fontSpec;
  g.fillStyle = '#0F172A';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const startY = cy - ((lines.length - 1) * lineH) * 0.5;
  for (let i = 0; i < lines.length; i++) {
    g.fillText(lines[i], cx + 4, startY + i * lineH + 0.5);
  }

  const entry: CachedUiBitmap = { canvas: probe, w: cw, h: ch };
  bubbleCache.set(key, entry);
  return entry;
}

export class WormRenderer {
  static drawWorm(ctx: CanvasRenderingContext2D, opts: WormDrawOptions): void {
    const skin = getSkinById(opts.skinId);
    const scale = opts.scale ?? 1;
    const t = opts.time;
    const hurtTimer = opts.hurtTimer ?? 0;
    const isDying = opts.dyingPhase === 'countdown';

    ctx.save();
    ctx.translate(opts.x, opts.y);

    if (opts.evolved) {
      const pulse = 1 + Math.sin(t * 8) * 0.12;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 28 * pulse * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22 * pulse * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (skin.visuals.backFeature === 'psychic_aura') {
      const pulse = 1 + Math.sin(t * 6) * 0.1;
      ctx.fillStyle = 'rgba(192, 132, 252, 0.16)';
      ctx.beginPath();
      ctx.arc(0, 0, 26 * pulse * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(192, 132, 252, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 16 * pulse * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    const hasOwnerLine = Boolean(opts.ownerName && opts.ownerName !== opts.name);
    if (opts.isActive && opts.showOverhead && !isDying) {
      const ay = (hasOwnerLine ? -68 : -56) + Math.sin(t * 7) * 4;
      ctx.fillStyle = opts.teamColor ?? '#FACC15';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, ay + 8);
      ctx.lineTo(-6, ay - 2);
      ctx.lineTo(6, ay - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Cached offscreen overhead tag (Name + Owner + HP + 🤖/📵 badge, zero per-frame text stroke!)
    if (opts.showOverhead && opts.name && !isDying) {
      const displayName = opts.evolved ? `⭐ ${opts.name}` : opts.name;
      const tag = getOrBakeOverhead(
        displayName,
        opts.ownerName,
        opts.hp,
        opts.maxHp,
        opts.teamColor ?? '#FACC15',
        Boolean(opts.botControlled),
        Boolean(opts.disconnected),
        opts.teamShape,
      );
      if (tag) {
        ctx.drawImage(tag.canvas, -tag.w * 0.5, -tag.h - 17, tag.w, tag.h);
      }

      // Smooth draining HP micro-bar + cumulative recent damage badge (-35)
      if (opts.maxHp > 0) {
        const bw = 36;
        const bh = 3.5;
        const by = -20;
        const curRatio = Math.max(0, Math.min(1, opts.hp / opts.maxHp));
        const dispRatio = Math.max(curRatio, Math.min(1, (opts.displayHp ?? opts.hp) / opts.maxHp));
        ctx.fillStyle = 'rgba(11, 16, 32, 0.85)';
        ctx.fillRect(-bw * 0.5 - 1, by - 1, bw + 2, bh + 2);
        if (dispRatio > curRatio + 0.005) {
          ctx.fillStyle = '#F87171';
          ctx.fillRect(-bw * 0.5, by, bw * dispRatio, bh);
        }
        ctx.fillStyle = curRatio > 0.5 ? '#4ADE80' : curRatio > 0.25 ? '#FACC15' : '#EF4444';
        ctx.fillRect(-bw * 0.5, by, bw * curRatio, bh);

        if (opts.recentDamageTaken && opts.recentDamageTaken > 0) {
          ctx.font = '900 10px ui-rounded, system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = 2.8;
          const dmgTxt = `-${Math.round(opts.recentDamageTaken)}`;
          ctx.strokeText(dmgTxt, bw * 0.5 + 4, by + 3);
          ctx.fillStyle = '#FCA5A5';
          ctx.fillText(dmgTxt, bw * 0.5 + 4, by + 3);
        }
      }

      // Active worm Stamina mini-bar underneath feet (only during active turn!)
      if (opts.isActive && opts.maxStamina && opts.maxStamina > 0) {
        const ratio = Math.max(0, Math.min(1, (opts.stamina ?? opts.maxStamina) / opts.maxStamina));
        const bw = 34;
        const bh = 4;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(-bw * 0.5 - 1, 19, bw + 2, bh + 2);
        ctx.fillStyle = ratio > 0.3 ? '#38BDF8' : '#F97316';
        ctx.fillRect(-bw * 0.5, 20, bw * ratio, bh);
      }

      // Illustrated Held Item visual when equipped and unused!
      if (opts.heldItem === 'air_balloon' && !opts.heldItemUsed) {
        const bBob = Math.sin(t * 4.5 + opts.x) * 3;
        const bSway = Math.sin(t * 2.8 + opts.x * 0.2) * 0.14;
        const bX = 16 + Math.sin(t * 2.8 + opts.x * 0.2) * 2.5;
        const bY = -28 + bBob;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(7, -8);
        ctx.quadraticCurveTo(13, -16 + bBob * 0.4, bX, bY + 7);
        ctx.stroke();
        const balloonImg = assetLoader.getHeldItem('air_balloon');
        if (balloonImg) {
          ctx.save();
          ctx.translate(bX, bY);
          ctx.rotate(bSway);
          ctx.drawImage(balloonImg, -10, -11, 20, 20);
          ctx.restore();
        } else {
          ctx.fillStyle = '#EC4899';
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(bX, bY - 2, 6, 7.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (opts.heldItem && opts.heldItem !== 'none' && !opts.heldItemUsed) {
        const itemImg = assetLoader.getHeldItem(opts.heldItem);
        if (itemImg) {
          ctx.save();
          if (opts.heldItem === 'heavy_boots') {
            // Grounded heavy boots icon tucked cleanly beside the worm's base
            ctx.drawImage(itemImg, 10, 1, 18, 18);
          } else if (opts.heldItem === 'focus_sash') {
            // Fluttering red martial sash floating beside the worm
            const flutter = Math.sin(t * 6 + opts.x) * 0.1;
            ctx.translate(20, -11 + Math.sin(t * 4 + opts.x) * 1.4);
            ctx.rotate(flutter);
            ctx.drawImage(itemImg, -9.5, -9.5, 19, 19);
          } else {
            // Leftovers apple bobbing with subtle green heal glint when injured
            const bob = Math.sin(t * 3.8 + opts.x) * 1.8;
            if (opts.hp < opts.maxHp) {
              ctx.fillStyle = 'rgba(74, 222, 128, 0.28)';
              ctx.beginPath();
              ctx.arc(20, -11 + bob, 9.5 + Math.sin(t * 7) * 1.2, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.drawImage(itemImg, 11.5, -19.5 + bob, 17, 17);
          }
          ctx.restore();
        } else {
          const itemDef = getHeldItemById(opts.heldItem);
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(itemDef.emoji, 19, -12);
        }
      }

      // Grudge rivalry badge
      if (opts.hasGrudge) {
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('💢', -19, -14);
      }

      // Aim panic sweat drop when an enemy aims straight at this worm!
      if (opts.aimedAt) {
        const sweatY = -18 + ((t * 24) % 8);
        ctx.fillStyle = '#38BDF8';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(-14 * opts.facing, sweatY, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Cached offscreen contextual type-effectiveness badge (zero per-frame measureText / roundRect!)
      if (opts.effectivenessHint) {
        const h = opts.effectivenessHint;
        const badge = getOrBakeEffBadge(h.label, h.color, h.highlight);
        if (badge) {
          ctx.drawImage(badge.canvas, -badge.w * 0.5, -80 - (hasOwnerLine ? 12 : 0), badge.w, badge.h);
        }
      }
    }

    const lowHp = opts.hp > 0 && opts.hp < 30;
    const isFlying = opts.animState === 'flying';
    const isWalking = opts.animState === 'walk';
    const isVictory = opts.animState === 'victory';

    let scaleX = 1;
    let scaleY = 1;
    let bounceY = 0;
    let extraTilt = 0;

    if (isDying) {
      const shake = Math.sin(t * 55) * 2.5;
      bounceY = -Math.abs(Math.sin(t * 18)) * 3;
      scaleX = 1 + Math.sin(t * 28) * 0.1;
      scaleY = 1 - Math.sin(t * 28) * 0.08;
      ctx.translate(shake, 0);
    } else if (isVictory) {
      const hop = Math.abs(Math.sin(t * 8.5));
      bounceY = -hop * 10;
      scaleY = 1 + hop * 0.08 - 0.03;
      scaleX = 1 - hop * 0.05 + 0.02;
      extraTilt = Math.sin(t * 8.5) * 0.09;
    } else if (isWalking) {
      const wave = Math.sin(opts.walkCycle * 1.8);
      bounceY = -Math.abs(Math.sin(opts.walkCycle)) * 3.5;
      scaleX = 1 + wave * 0.1;
      scaleY = 1 - wave * 0.085;
      extraTilt = Math.cos(opts.walkCycle * 1.8) * 0.07;
    } else if (!isFlying) {
      const breathFreq = lowHp ? 6.2 : 3.4;
      const breath = Math.sin(t * breathFreq);
      scaleY = 1 + breath * (lowHp ? 0.05 : 0.04);
      scaleX = 1 - breath * 0.022;
      if (opts.isCharging) {
        scaleY *= 0.94;
        scaleX *= 1.06;
      }
    }

    const footPivotY = 16 * scale;
    ctx.save();

    if (isFlying || opts.skidding) {
      ctx.rotate(opts.airSpinAngle);
      ctx.scale(opts.facing * scale, scale);
    } else {
      ctx.translate(0, footPivotY + bounceY * scale);
      ctx.rotate(opts.slopeAngle * 0.8 + extraTilt);
      ctx.scale(opts.facing * scale * scaleX, scale * scaleY);
      ctx.translate(0, -16);
    }

    const sprite = spriteLoader.getSprite(opts.skinId);
    const drawSize =
      BASE_SPRITE_DRAW_SIZE * (opts.skinId === 'snorworm' ? 1.08 : 1.0);

    if (sprite) {
      const drawX = -drawSize * 0.5;
      const drawY = 17 - drawSize;
      ctx.drawImage(sprite, drawX, drawY, drawSize, drawSize);

      const showFlash = hurtTimer > 0 || (isDying && Math.sin(t * 36) > 0);
      if (showFlash) {
        const flashCanvas = spriteLoader.getWhiteFlash(opts.skinId);
        if (flashCanvas) {
          const prevAlpha = ctx.globalAlpha;
          ctx.globalAlpha = isDying ? 0.75 : Math.min(0.85, (hurtTimer / 0.5) * 0.9);
          ctx.drawImage(flashCanvas, drawX, drawY, drawSize, drawSize);
          ctx.globalAlpha = prevAlpha;
        }
      }
    } else {
      WormRenderer.drawFallbackSilhouette(ctx, skin.visuals.bodyColor, skin.visuals.bellyColor);
    }

    if (lowHp && !isFlying && !isDying) {
      const dropY = -18 + ((t * 18) % 10);
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-10, dropY - 4);
      ctx.quadraticCurveTo(-7, dropY + 1, -10, dropY + 3);
      ctx.quadraticCurveTo(-13, dropY + 1, -10, dropY - 4);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    if (opts.skidding) {
      for (let i = 0; i < 3; i++) {
        const a = t * 8 + (i * Math.PI * 2) / 3;
        const sx = Math.cos(a) * 14;
        const sy = -20 + Math.sin(a) * 4;
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    if (isDying) {
      const sparkX = Math.sin(t * 30) * 3;
      const sparkY = -22;
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(sparkX, sparkY);
      ctx.stroke();

      ctx.fillStyle = Math.sin(t * 40) > 0 ? '#FEF08A' : '#EF4444';
      ctx.beginPath();
      ctx.arc(sparkX, sparkY, 5 + Math.sin(t * 50) * 2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (opts.status && !isDying) {
      WormRenderer.drawStatusOverlaysLocal(ctx, opts.status, t, scale);
    }

    // Protect defensive energy shield dome!
    if (opts.shieldActive && !isDying) {
      const pulse = 1 + Math.sin(t * 7) * 0.06;
      const r = 24 * pulse * scale;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -1, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -1, r * 0.78, -Math.PI * 0.7, -Math.PI * 0.25);
      ctx.stroke();
    }

    ctx.restore();
  }

  private static drawFallbackSilhouette(
    ctx: CanvasRenderingContext2D,
    bodyColor: string,
    bellyColor: string,
  ): void {
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 1, 11, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bellyColor;
    ctx.beginPath();
    ctx.ellipse(4, 3, 5, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(4, -7, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  /** Fade alpha of a speech bubble (0 = invisible). */
  static speechBubbleAlpha(bubble: SpeechBubbleEntity): number {
    const fadeIn = Math.min(1, (bubble.maxLife - bubble.life) * 8);
    const fadeOut = Math.min(1, bubble.life * 3.5);
    return Math.max(0, Math.min(fadeIn, fadeOut));
  }

  /**
   * Screen-space placement of a speech bubble above its anchor, kept inside the viewport.
   * Returns the bubble's centre and size, or null if it can't be baked.
   */
  static layoutSpeechBubble(
    bubble: SpeechBubbleEntity,
    anchorX: number,
    anchorY: number,
    textScale: number,
    viewportW: number,
    viewportH: number,
  ): { x: number; y: number; w: number; h: number } | null {
    const cached = getOrBakeSpeechBubble(bubble.text, bubble.color, textScale);
    if (!cached) return null;
    const marginX = cached.w * 0.5 + 10;
    const x = Math.max(marginX, Math.min(viewportW - marginX, anchorX));
    const y = WormRenderer.clampSpeechBubbleY(anchorY - cached.h * 0.55, cached.h, viewportH);
    return { x, y, w: cached.w, h: cached.h };
  }

  /** Keeps a bubble centre between the top HUD and the bottom HUD. */
  static clampSpeechBubbleY(y: number, h: number, viewportH: number): number {
    return Math.max(h * 0.5 + 58, Math.min(viewportH - h * 0.5 - 86, y));
  }

  /** Draws a speech bubble centred at (centerX, centerY) in screen space. */
  static drawSpeechBubble(
    ctx: CanvasRenderingContext2D,
    bubble: SpeechBubbleEntity,
    centerX: number,
    centerY: number,
    textScale: number = 1,
  ): void {
    const alpha = WormRenderer.speechBubbleAlpha(bubble);
    if (alpha <= 0.02) return;

    const cached = getOrBakeSpeechBubble(bubble.text, bubble.color, textScale);
    if (!cached) return;

    const pop = 0.88 + Math.min(1, (bubble.maxLife - bubble.life) * 10) * 0.12;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(centerX), Math.round(centerY));
    if (pop < 0.999) ctx.scale(pop, pop);
    ctx.drawImage(cached.canvas, -cached.w * 0.5, -cached.h * 0.5, cached.w, cached.h);
    ctx.restore();
  }

  private static drawStatusOverlaysLocal(
    ctx: CanvasRenderingContext2D,
    status: WormEntity['status'],
    t: number,
    scale: number,
  ): void {
    if (status.burnTurns <= 0 && status.poisonTurns <= 0 && status.paralyzeTurns <= 0) {
      return;
    }
    if (scale !== 1) ctx.scale(scale, scale);

    if (status.burnTurns > 0) {
      const burnImg = assetLoader.getWormFx('status_burn');
      if (burnImg) {
        const prevAlpha = ctx.globalAlpha;
        for (let i = 0; i < 3; i++) {
          const cycle = (t * 1.45 + i * 0.333) % 1;
          const ang = t * 4.4 + i * 2.1;
          const fx = Math.cos(ang) * 15;
          const fy = 9 - cycle * 28;
          const sz = (13 - cycle * 4) * (0.9 + Math.sin(t * 16 + i) * 0.1);
          ctx.globalAlpha = prevAlpha * Math.sin(cycle * Math.PI);
          ctx.drawImage(burnImg, fx - sz * 0.5, fy - sz * 0.5, sz, sz);
        }
        ctx.globalAlpha = prevAlpha;
      } else {
        for (let i = 0; i < 4; i++) {
          const ang = t * 5.2 + i * 1.6;
          const fx = Math.cos(ang) * 16;
          const fy = 6 - ((t * 32 + i * 9) % 28);
          ctx.fillStyle = i % 2 === 0 ? '#F97316' : '#FDE047';
          ctx.beginPath();
          ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (status.poisonTurns > 0) {
      for (let i = 0; i < 4; i++) {
        const bx = Math.sin(t * 3.2 + i * 1.8) * 15;
        const by = 8 - ((t * 22 + i * 8) % 28);
        ctx.fillStyle = '#C084FC';
        ctx.strokeStyle = '#581C87';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    if (status.paralyzeTurns > 0) {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.2;
      const jitter = Math.sin(t * 35) * 4;
      ctx.beginPath();
      ctx.moveTo(-17, -10 + jitter);
      ctx.lineTo(-11, -4);
      ctx.lineTo(-16, 3);
      ctx.moveTo(17, -8 - jitter);
      ctx.lineTo(12, 0);
      ctx.lineTo(17, 6);
      ctx.stroke();
    }
  }

  static drawTombstone(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    name: string,
    angle: number = 0,
    style: TombstoneStyle = 'pokeball',
  ): void {
    const sprite = getOrBakeTombstone(name, style);
    if (sprite) {
      if (angle !== 0) {
        ctx.save();
        ctx.translate(x, y + 4);
        ctx.rotate(angle);
        ctx.drawImage(sprite.canvas, -32, -35, sprite.w, sprite.h);
        ctx.restore();
      } else {
        ctx.drawImage(sprite.canvas, x - 32, y - 31, sprite.w, sprite.h);
      }
      return;
    }
    // Non-DOM fallback
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(x - 10, y - 6, 20, 14);
  }
}
