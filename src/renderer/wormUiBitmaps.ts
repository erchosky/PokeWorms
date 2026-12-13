/**
 * Offscreen HiDPI "baked" UI bitmaps drawn next to worms: tombstones, effectiveness badges,
 * overhead name/HP plates and comic speech bubbles. Cached by content so the per-frame cost is a
 * single drawImage. Split out of WormRenderer to keep that file focused on the creature itself.
 */
import { assetLoader, type WormFxSpriteId } from './AssetLoader';

const OUTLINE = '#141416';

export interface CachedUiBitmap {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

export function getUiBakeScale(): number {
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

const TOMBSTONE_SPRITE_ID: Record<TombstoneStyle, WormFxSpriteId> = {
  pokeball: 'tombstone',
  crystal: 'tombstone_crystal',
  crown: 'tombstone_crown',
  skull: 'tombstone_skull',
};

export function getOrBakeTombstone(name: string, style: TombstoneStyle = 'pokeball'): CachedUiBitmap | null {
  if (typeof document === 'undefined') return null;
  const scale = getUiBakeScale();
  const label = name.slice(0, 8);
  const tombImg = assetLoader.getWormFx(TOMBSTONE_SPRITE_ID[style]);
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
    g.font = '800 8.5px Nunito, ui-rounded, system-ui, sans-serif';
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

  g.font = '800 8.5px Nunito, ui-rounded, system-ui, sans-serif';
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
export function getOrBakeEffBadge(label: string, color: string, highlight: boolean): CachedUiBitmap | null {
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
    ? '900 11px Nunito, ui-rounded, system-ui, sans-serif'
    : '800 9.5px Nunito, ui-rounded, system-ui, sans-serif';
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

export function getOrBakeOverhead(
  name: string,
  ownerName: string | undefined,
  hp: number,
  maxHp: number,
  teamColor: string,
  botControlled: boolean,
  disconnected: boolean,
  teamShape?: string,
  /** Online rank of the worm's owner (Silver or above): a medal in its colour on the name plate. */
  rankColor?: string,
  recentDamage = 0,
): CachedUiBitmap | null {
  if (typeof document === 'undefined') return null;
  const scale = getUiBakeScale();
  const hpInt = Math.max(0, Math.ceil(hp));
  const damage = Math.max(0, Math.round(recentDamage));
  const low = hp / Math.max(1, maxHp) <= 0.25 ? 1 : 0;
  const badge = disconnected ? 'wifi' : botControlled ? 'bot' : '';
  const showOwner = ownerName && ownerName !== name ? ownerName : '';
  const shapePrefix = teamShape ? `${teamShape} ` : '';
  // Sprite badge once decoded; the key changes then so the emoji version is re-baked.
  const badgeImg = !showOwner || !badge
    ? null
    : assetLoader.getWormFx(badge === 'wifi' ? 'badge_disconnected' : 'badge_bot');
  const key = `${shapePrefix}${name}|${showOwner}|${hpInt}|${damage}|${low}|${teamColor}|${badge}|${badgeImg ? 'img' : ''}|${rankColor ?? ''}|${scale}`;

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

  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  if (!g) return null;
  const displayName = !showOwner && badge === 'wifi' ? `${shapePrefix}[OFF] ${name}`
    : !showOwner && badge === 'bot' && !name.startsWith('[CPU]') ? `${shapePrefix}[CPU] ${name}`
      : shapePrefix + name;
  const ownerLabel = badgeImg ? showOwner
    : badge === 'wifi' ? `📵 ${showOwner}` : badge === 'bot' ? `🤖 ${showOwner}` : showOwner;
  const font = '1000 12px Nunito, ui-rounded, system-ui, sans-serif';
  const ownerFont = '800 10px Nunito, ui-rounded, system-ui, sans-serif';
  const medal = rankColor ? 13 : 0;
  const icon = badgeImg ? 15 : 0;
  g.font = font;
  const width = Math.max(43, Math.min(156, Math.ceil(g.measureText(displayName).width) + 10 + medal));
  g.font = ownerFont;
  const ownerWidth = showOwner ? Math.min(156, Math.ceil(g.measureText(ownerLabel).width) + icon) : 0;
  // Allocate just the label we need. This also cuts transparent overdraw for
  // crowded matches (three training targets are only 49 CSS pixels apart).
  const cw = Math.max(width, ownerWidth) + 4;
  const ch = showOwner ? 51 : 37;
  c.width = Math.ceil(cw * scale);
  c.height = Math.ceil(ch * scale);
  g.scale(scale, scale);
  const cx = cw * .5;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const cursorY = showOwner ? 24 : 10;
  if (showOwner) {
    g.font = ownerFont;
    g.lineWidth = 3;
    g.strokeStyle = OUTLINE;
    const textX = cx + icon / 2;
    g.strokeText(ownerLabel, textX, 7, ownerWidth - icon);
    g.fillStyle = '#E2E8F0';
    g.fillText(ownerLabel, textX, 7, ownerWidth - icon);
    if (badgeImg) g.drawImage(badgeImg, cx - ownerWidth / 2, 1, 12, 12);
  }

  // One two-tier pennant: team trim, name above the health readout and a
  // recessed track for the live damage animation (drawn by WormRenderer).
  const left = cx - width / 2;
  const top = cursorY - 8;
  const plate = g.createLinearGradient(0, top, 0, top + 32);
  plate.addColorStop(0, '#314977');
  plate.addColorStop(.46, '#152647');
  plate.addColorStop(.47, '#091932');
  plate.addColorStop(1, '#061020');
  g.beginPath();
  g.roundRect(left, top, width, 33, [8, 8, 5, 5]);
  g.fillStyle = plate;
  g.fill();
  g.lineWidth = 3.5;
  g.strokeStyle = '#050d21';
  g.stroke();
  g.lineWidth = 1.6;
  g.strokeStyle = teamColor;
  g.stroke();
  g.fillStyle = '#fff';
  g.font = font;
  g.fillText(displayName, cx + medal / 2, cursorY, width - 8 - medal);
  if (rankColor) {
    // Rank medal: a gem in the tier colour at the left end of the plate
    const mx = cx - width / 2 + 9;
    g.beginPath();
    g.moveTo(mx, cursorY - 5.5);
    g.lineTo(mx + 5, cursorY);
    g.lineTo(mx, cursorY + 5.5);
    g.lineTo(mx - 5, cursorY);
    g.closePath();
    g.fillStyle = rankColor;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = OUTLINE;
    g.stroke();
  }

  g.font = '1000 12px Nunito, ui-rounded, system-ui, sans-serif';
  g.fillStyle = low ? '#FCA5A5' : '#FFFFFF';
  // A separate floating number on the right used to overlap the next worm.
  const half = Math.min(26, (width - 4) * .5);
  g.fillText(String(hpInt), damage ? cx - half * .5 : cx, cursorY + 13.5, damage ? half - 1 : 34);
  if (damage) {
    g.font = '900 10px Nunito, ui-rounded, system-ui, sans-serif';
    g.fillStyle = '#FCA5A5';
    g.fillText(`-${damage}`, cx + half * .5, cursorY + 13.5, half - 1);
  }

  const entry: CachedUiBitmap = { canvas: c, w: cw, h: ch };
  overheadCache.set(key, entry);
  return entry;
}

export function wrapBubbleLines(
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

export function getOrBakeSpeechBubble(text: string, color: string, textScale: number = 1): CachedUiBitmap | null {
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
  const fontSpec = `800 ${fontSize}px Nunito, ui-rounded, "SF Pro Rounded", system-ui, -apple-system, sans-serif`;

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
