import { GraphicsQuality, usesRelief } from './graphicsQuality';
import { BiomeId, getBiomeById } from '../data/biomes';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../engine/types';
import { assetLoader, EXPLOSION_SHEET_IDS, ExplosionSheetId } from './AssetLoader';

type ParticleKind = 'circle' | 'smoke' | 'spark' | 'ring' | 'debris' | 'splash' | 'star';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  kind: ParticleKind;
  bouncesLeft: number;
  /** Ring whose burst is drawn by an animated explosion sheet (skips the generic puff and rays). */
  animated: boolean;
}

interface Blast {
  x: number;
  y: number;
  size: number;
  life: number;
  maxLife: number;
  sheet: ExplosionSheetId;
}

const MAX_BLASTS = 12;
const BLAST_DURATION = 0.62;

interface CachedFloatingSprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

interface LabelBounds { left: number; right: number; top: number; bottom: number }

interface FloatingText extends LabelBounds {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
  sprite: CachedFloatingSprite | null;
  side: number;
}

interface AmbientParticle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  phase: number;
  color: string;
}

const MAX_PARTICLES_HIGH = 300;
const MAX_PARTICLES_MEDIUM = 210;
const MAX_PARTICLES_LOW = 110;
const MAX_FLOATING_TEXTS = 20;

let cachedStarSprite: HTMLCanvasElement | null = null;
function getStarSprite(): HTMLCanvasElement | null {
  if (cachedStarSprite) return cachedStarSprite;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 24;
  c.height = 24;
  const g = c.getContext('2d');
  if (!g) return null;
  g.translate(12, 12);
  g.fillStyle = '#FEF08A';
  g.strokeStyle = '#1a1a1a';
  g.lineWidth = 1.8;
  g.beginPath();
  for (let s = 0; s < 10; s++) {
    const rad = s % 2 === 0 ? 9 : 4.2;
    const a = (s * Math.PI) / 5;
    const sx = Math.cos(a) * rad;
    const sy = Math.sin(a) * rad;
    if (s === 0) g.moveTo(sx, sy);
    else g.lineTo(sx, sy);
  }
  g.closePath();
  g.fill();
  g.stroke();
  cachedStarSprite = c;
  return c;
}

// A small atlas per material colour replaces square fragments and per-frame path stroking.
const shards = new Map<string, HTMLCanvasElement>();
function shardAtlas(color: string) {
  const cached = shards.get(color);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 16 * 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#181329';
  for (let frame = 0; frame < 16; frame++) {
    ctx.save();
    ctx.translate(frame * 24 + 12, 12);
    ctx.rotate(frame * Math.PI / 8);
    ctx.beginPath();
    ctx.moveTo(-9, -2);
    ctx.lineTo(-2, -8);
    ctx.lineTo(8, -5);
    ctx.lineTo(7, 5);
    ctx.lineTo(-5, 7);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
    ctx.clip();
    ctx.fillStyle = '#fff6da70';
    ctx.fillRect(-10, -9, 20, 6);
    ctx.fillStyle = '#16143677';
    ctx.fillRect(-10, 2, 20, 6);
    ctx.restore();
  }
  if (shards.size >= 32) shards.delete(shards.keys().next().value!);
  shards.set(color, canvas);
  return canvas;
}

const floatingTextSpriteCache = new Map<string, CachedFloatingSprite>();
const FLOATING_CACHE_MAX = 64;
// 3x: damage numbers get enlarged by the camera zoom and the UI scale on big screens
const FLOATING_BAKE_SCALE = 3;

function getOrBakeFloatingText(text: string, color: string): CachedFloatingSprite | null {
  if (typeof document === 'undefined') return null;
  const key = `${text}|${color}`;
  const hit = floatingTextSpriteCache.get(key);
  if (hit) {
    floatingTextSpriteCache.delete(key);
    floatingTextSpriteCache.set(key, hit);
    return hit;
  }

  if (floatingTextSpriteCache.size >= FLOATING_CACHE_MAX) {
    const first = floatingTextSpriteCache.keys().next().value;
    if (first) floatingTextSpriteCache.delete(first);
  }

  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  if (!g) return null;
  g.font = '18px "Lilita One", Nunito, system-ui, sans-serif';
  const w = Math.ceil(g.measureText(text).width) + 18;
  const h = 30;
  c.width = w * FLOATING_BAKE_SCALE;
  c.height = h * FLOATING_BAKE_SCALE;
  const g2 = c.getContext('2d');
  if (!g2) return null;
  g2.scale(FLOATING_BAKE_SCALE, FLOATING_BAKE_SCALE);
  g2.font = '18px "Lilita One", Nunito, system-ui, sans-serif';
  g2.textAlign = 'center';
  g2.textBaseline = 'middle';
  g2.lineWidth = 4;
  g2.strokeStyle = '#1a1a1a';
  g2.strokeText(text, w * 0.5, h * 0.5);
  g2.fillStyle = color;
  g2.fillText(text, w * 0.5, h * 0.5);
  const entry: CachedFloatingSprite = { canvas: c, w, h };
  floatingTextSpriteCache.set(key, entry);
  return entry;
}

export class ParticleSystem {
  // Pre-allocated particle object pool (ZERO per-particle heap allocation!)
  private readonly pool: Particle[] = [];
  private activeCount: number = 0;
  private overwriteCursor: number = 0;

  // Ring-buffer floating texts (ZERO shift() calls!)
  private readonly texts: FloatingText[] = [];
  private readonly visibleRows: LabelBounds[] = [];
  private readonly plates: LabelBounds[] = [];
  private plateCount = 0;

  private visibleCount = 0;

  beginTextLayout(reserveEdges = false) {
    this.visibleCount = 0;
    this.plateCount = 0;
    return this.textCount > 0 || reserveEdges ? this.reservePlate : undefined;
  }

  /** World-space exclusion test for markers and speech bubbles. Reuse this frame's layout. */
  overlapsLabel(x: number, y: number, halfWidth: number, halfHeight = halfWidth): boolean {
    const rows = this.visibleCount ? this.visibleRows : this.plates;
    const count = this.visibleCount || this.plateCount;
    for (let i = 0; i < count; i++) {
      const row = rows[i];
      if (row.left < x + halfWidth && row.right > x - halfWidth &&
          row.top < y + halfHeight && row.bottom > y - halfHeight) return true;
    }
    return false;
  }

  private readonly reservePlate = (left: number, top: number, right: number, bottom: number) => {
    const rect = this.plates[this.plateCount] ??= { left, top, right, bottom };
    rect.left = left;
    rect.top = top;
    rect.right = right;
    rect.bottom = bottom;
    this.plateCount++;
  };

  private insertRow(rect: LabelBounds, count: number) {
    const rows = this.visibleRows;
    let insert = count;
    while (insert > 0 && rows[insert - 1].top < rect.top) {
      rows[insert] = rows[insert - 1];
      insert--;
    }
    rows[insert] = rect;
  }
  private textCount: number = 0;
  private textOverwriteCursor: number = 0;

  // Animated explosion sheets (fixed pool, oldest overwritten)
  private readonly blasts: Blast[] = [];
  private blastCount: number = 0;
  private warmedSheets = new Set<ExplosionSheetId>();
  private blastCursor: number = 0;

  private ambient: AmbientParticle[] = [];
  private quality: GraphicsQuality = 'high';
  private biomeId: BiomeId = 'kanto_meadow';
  private terrainCheck: ((x: number, y: number) => boolean) | null = null;

  constructor() {
    for (let i = 0; i < MAX_PARTICLES_HIGH; i++) {
      this.pool.push({
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        color: '#FFF',
        alpha: 1,
        life: 0,
        maxLife: 1,
        gravity: 0,
        kind: 'circle',
        bouncesLeft: 0,
        animated: false,
      });
    }
    for (let i = 0; i < MAX_BLASTS; i++) {
      this.blasts.push({ x: 0, y: 0, size: 0, life: 0, maxLife: 1, sheet: 'fire' });
    }
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      this.texts.push({
        x: 0,
        y: 0,
        vy: 0,
        text: '',
        color: '#FFF',
        scale: 1,
        life: 0,
        maxLife: 1,
        sprite: null,
        side: 0, left: 0, right: 0, top: 0, bottom: 0,
      });
    }
  }

  private get maxParticles(): number {
    return usesRelief(this.quality) ? MAX_PARTICLES_HIGH : this.quality === 'medium' ? MAX_PARTICLES_MEDIUM : MAX_PARTICLES_LOW;
  }

  setTerrainCollisionCheck(fn: ((x: number, y: number) => boolean) | null): void {
    this.terrainCheck = fn;
  }

  private allocParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    alpha: number,
    life: number,
    maxLife: number,
    gravity: number,
    kind: ParticleKind,
    bouncesLeft: number = 0,
  ): Particle {
    const limit = this.maxParticles;
    let p: Particle;
    if (this.activeCount < limit) {
      p = this.pool[this.activeCount++];
    } else {
      // True round-robin ring overwrite so bursts don't clobber slot 0 repeatedly!
      p = this.pool[this.overwriteCursor % limit];
      this.overwriteCursor = (this.overwriteCursor + 1) % limit;
    }
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.color = color;
    p.alpha = alpha;
    p.life = life;
    p.maxLife = maxLife;
    p.gravity = gravity;
    p.kind = kind;
    p.bouncesLeft = bouncesLeft;
    p.animated = false;
    return p;
  }

  get graphicsQuality(): GraphicsQuality {
    return this.quality;
  }

  setQuality(q: GraphicsQuality): void {
    if (this.quality === q) return;
    this.quality = q;
    if (this.ambient.length > 0) {
      this.initAmbient(this.biomeId);
    }
    if (this.activeCount > this.maxParticles) {
      this.activeCount = this.maxParticles;
    }
  }

  initAmbient(biomeId: BiomeId): void {
    this.biomeId = biomeId;
    const biome = getBiomeById(biomeId);
    this.ambient = [];
    const count = this.quality === 'ultra' ? 78 : usesRelief(this.quality) ? 56 : this.quality === 'medium' ? 32 : 14;
    for (let i = 0; i < count; i++) {
      this.ambient.push({
        x: Math.random() * WORLD_WIDTH,
        y: Math.random() * (WORLD_HEIGHT - 120),
        size: 2.5 + Math.random() * 3.5,
        speedY:
          biome.ambientParticle === 'ember' || biome.ambientParticle === 'wisp'
            ? -(16 + Math.random() * 24)
            : 22 + Math.random() * 35,
        phase: Math.random() * Math.PI * 2,
        color: Math.random() > 0.4 ? biome.ambientColor : biome.ambientSecondary,
      });
    }
  }

  clear(): void {
    this.activeCount = 0;
    this.blastCount = 0;
    this.textCount = 0;
    this.textOverwriteCursor = 0;
  }

  spawnExplosion(
    x: number,
    y: number,
    radius: number,
    colorOverride?: string,
    debrisPalette?: readonly string[],
    sheet?: ExplosionSheetId,
  ): void {
    const mult = usesRelief(this.quality) ? 1 : this.quality === 'medium' ? 0.75 : 0.45;
    const biome = getBiomeById(this.biomeId);
    const animated = sheet !== undefined && assetLoader.getExplosionSheet(sheet) !== null;
    if (animated) {
      let b: Blast;
      if (this.blastCount < MAX_BLASTS) {
        b = this.blasts[this.blastCount++];
      } else {
        b = this.blasts[this.blastCursor % MAX_BLASTS];
        this.blastCursor = (this.blastCursor + 1) % MAX_BLASTS;
      }
      b.x = x;
      b.y = y;
      // Cell art fills ~70% of the frame at its peak: about 2.1x the blast radius across
      b.size = Math.max(48, radius * 3);
      b.life = BLAST_DURATION;
      b.maxLife = BLAST_DURATION;
      b.sheet = sheet!;
    }

    const ring = this.allocParticle(
      x,
      y,
      0,
      0,
      radius * 1.15,
      colorOverride ?? '#FEF08A',
      0.95,
      0.34,
      0.34,
      0,
      'ring',
    );
    ring.animated = animated;

    // Let the illustrated burst carry the core, keeping small embers around its edges.
    const fireCount = Math.max(animated ? 4 : 6, Math.round(radius * (animated ? 0.2 : 0.36) * mult));
    for (let i = 0; i < fireCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * radius * 4.5;
      this.allocParticle(
        x + Math.cos(ang) * (Math.random() * radius * 0.25),
        y + Math.sin(ang) * (Math.random() * radius * 0.25),
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 35,
        animated ? 2 + Math.random() * radius * 0.09 : 6 + Math.random() * (radius * 0.24),
        colorOverride
          ? (i % 4 === 0 ? '#fffbe3' : colorOverride)
          : (i % 3 === 0 ? '#FEF08A' : i % 3 === 1 ? '#F97316' : '#EF4444'),
        1,
        0.35 + Math.random() * 0.35,
        0.7,
        90,
        'circle',
      );
    }

    const smokeCount = Math.max(animated ? 2 : 4, Math.round(radius * (animated ? 0.08 : 0.18) * mult));
    for (let i = 0; i < smokeCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 20 + Math.random() * 70;
      this.allocParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 45,
        9 + Math.random() * 14,
        '#475569',
        0.65,
        0.7 + Math.random() * 0.5,
        1.2,
        -35,
        'smoke',
      );
    }

    const debrisCount = Math.max(5, Math.round(radius * 0.26 * mult));
    const palette =
      debrisPalette && debrisPalette.length > 0
        ? debrisPalette
        : [biome.soilBase, biome.soilDark, biome.crustTop];
    for (let i = 0; i < debrisCount; i++) {
      const ang = -Math.PI * 0.1 - Math.random() * Math.PI * 0.8;
      const spd = 120 + Math.random() * 260;
      const sz = 3 + Math.random() * 4.5;
      // Larger rock/earth chunks bounce once off the terrain!
      const bounces = sz >= 5.2 ? 1 : 0;
      this.allocParticle(
        x + (Math.random() - 0.5) * radius * 0.45,
        y + (Math.random() - 0.5) * radius * 0.45,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        sz,
        palette[i % palette.length],
        1,
        0.75 + Math.random() * 0.5,
        1.25,
        520,
        'debris',
        bounces,
      );
    }
  }

  spawnDebrisBurst(x: number, y: number, color: string, count: number = 10): void {
    const n = Math.max(3, Math.round(count * (usesRelief(this.quality) ? 1 : this.quality === 'medium' ? 0.75 : 0.45)));
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI * 0.08 - Math.random() * Math.PI * 0.84;
      const spd = 70 + Math.random() * 190;
      const sz = 3.2 + Math.random() * 4;
      this.allocParticle(
        x + (Math.random() - 0.5) * 18,
        y + (Math.random() - 0.5) * 14,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        sz,
        color,
        1,
        0.65 + Math.random() * 0.45,
        1.1,
        540,
        'debris',
        sz >= 5 ? 1 : 0,
      );
    }
  }

  spawnBounceStars(x: number, y: number): void {
    const count = usesRelief(this.quality) ? 6 : this.quality === 'medium' ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const spd = 65 + Math.random() * 120;
      this.allocParticle(
        x + (Math.random() - 0.5) * 8,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        4.5 + Math.random() * 2.5,
        '#FEF08A',
        1,
        0.45 + Math.random() * 0.2,
        0.65,
        240,
        'star',
      );
    }
    this.spawnSkidDust(x, y);
  }

  spawnSkidDust(x: number, y: number): void {
    const count = usesRelief(this.quality) ? 3 : this.quality === 'medium' ? 2 : 1;
    for (let i = 0; i < count; i++) {
      this.allocParticle(
        x + (Math.random() - 0.5) * 10,
        y - 2,
        (Math.random() - 0.5) * 45,
        -20 - Math.random() * 35,
        4 + Math.random() * 4,
        '#E2E8F0',
        0.72,
        0.35 + Math.random() * 0.2,
        0.55,
        -15,
        'smoke',
      );
    }
  }

  spawnTrail(x: number, y: number, color: string, size: number = 4): void {
    if (this.activeCount >= this.maxParticles) return;
    this.allocParticle(
      x,
      y,
      (Math.random() - 0.5) * 18,
      (Math.random() - 0.5) * 18,
      size,
      color,
      0.8,
      0.25,
      0.25,
      -15,
      'smoke',
    );
  }

  spawnSplash(x: number, y: number, isLava: boolean, intensity: number = 1): void {
    const count = Math.round(16 * intensity * (usesRelief(this.quality) ? 1 : this.quality === 'medium' ? 0.8 : 0.5));
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const spd = (110 + Math.random() * 220) * intensity;
      this.allocParticle(
        x + (Math.random() - 0.5) * 16,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        3.5 + Math.random() * 4.5,
        isLava
          ? i % 2 === 0
            ? '#F97316'
            : '#FEF08A'
          : i % 2 === 0
            ? '#38BDF8'
            : '#E0F2FE',
        0.95,
        0.6 + Math.random() * 0.4,
        1.0,
        480,
        'splash',
      );
    }
  }

  spawnTeleportBurst(x: number, y: number): void {
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const spd = 70 + Math.random() * 90;
      this.allocParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        4 + Math.random() * 3,
        i % 2 === 0 ? '#E879F9' : '#38BDF8',
        1,
        0.45,
        0.45,
        0,
        'spark',
      );
    }
  }

  spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale: number = 1,
  ): void {
    let slot: FloatingText;
    if (this.textCount < MAX_FLOATING_TEXTS) {
      slot = this.texts[this.textCount++];
    } else {
      slot = this.texts[this.textOverwriteCursor];
      this.textOverwriteCursor = (this.textOverwriteCursor + 1) % MAX_FLOATING_TEXTS;
    }
    slot.x = x;
    slot.y = y;
    // Long enough to read: ~2s, plus a little more for longer messages
    const life = Math.min(3.2, 1.9 + Math.max(0, text.length - 8) * 0.045);
    slot.vy = -30;
    slot.text = text;
    slot.color = color;
    slot.scale = scale;
    slot.life = life;
    slot.maxLife = life;
    slot.sprite = getOrBakeFloatingText(text, color);
    slot.side = 0;
  }

  update(
    dt: number,
    wind: number,
    viewMinX: number = -200,
    viewMaxX: number = WORLD_WIDTH + 200,
  ): void {
    // Order-preserving in-place compaction (maintains draw order AND zero allocation!)
    let write = 0;
    const isSolid = this.terrainCheck;
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.pool[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += p.gravity * dt;
      const nx = p.x + p.vx * dt;
      const ny = p.y + p.vy * dt;
      if (p.bouncesLeft > 0 && p.vy > 40 && isSolid && isSolid(nx, ny)) {
        // Large debris chunks bounce once off solid terrain!
        p.bouncesLeft--;
        p.vy = -p.vy * 0.42;
        p.vx *= 0.62;
      } else {
        p.x = nx;
        p.y = ny;
      }
      if (write !== i) {
        const tmp = this.pool[write];
        this.pool[write] = p;
        this.pool[i] = tmp;
      }
      write++;
    }
    this.activeCount = write;

    let bWrite = 0;
    for (let k = 0; k < this.blastCount; k++) {
      const b = this.blasts[k];
      b.life -= dt;
      if (b.life <= 0) continue;
      if (bWrite !== k) {
        const tmp = this.blasts[bWrite];
        this.blasts[bWrite] = b;
        this.blasts[k] = tmp;
      }
      bWrite++;
    }
    this.blastCount = bWrite;
    if (this.blastCursor >= this.blastCount) this.blastCursor = 0;

    let tWrite = 0;
    const drag = this.textCount ? Math.pow(.2, dt) : 1;
    for (let j = 0; j < this.textCount; j++) {
      const ft = this.texts[j];
      ft.life -= dt;
      if (ft.life <= 0) continue;
      ft.y += ft.vy * dt;
      ft.vy *= drag;
      if (tWrite !== j) {
        const tmp = this.texts[tWrite];
        this.texts[tWrite] = ft;
        this.texts[j] = tmp;
      }
      tWrite++;
    }
    this.textCount = tWrite;

    // Only update ambient particles within an expanded horizontal band around the camera!
    const windDrift = wind * 1.4;
    const bandMinX = viewMinX - 260;
    const bandMaxX = viewMaxX + 260;
    for (let k = 0; k < this.ambient.length; k++) {
      const a = this.ambient[k];
      if (a.x < bandMinX || a.x > bandMaxX) continue;
      a.phase += dt * 3;
      a.x += (windDrift + Math.sin(a.phase) * 18) * dt;
      a.y += a.speedY * dt;
      if (a.x < -20) a.x = WORLD_WIDTH + 20;
      else if (a.x > WORLD_WIDTH + 20) a.x = -20;
      if (a.y > WORLD_HEIGHT - 80) a.y = 10;
      else if (a.y < 10) a.y = WORLD_HEIGHT - 120;
    }
  }

  renderAmbient(
    ctx: CanvasRenderingContext2D,
    minX: number = -100,
    maxX: number = WORLD_WIDTH + 100,
    minY: number = -100,
    maxY: number = WORLD_HEIGHT + 100,
  ): void {
    const biome = getBiomeById(this.biomeId);
    const isLeaf = biome.ambientParticle === 'leaf';
    const isWisp = biome.ambientParticle === 'wisp';
    ctx.save();
    for (let i = 0; i < this.ambient.length; i++) {
      const a = this.ambient[i];
      if (a.x < minX || a.x > maxX || a.y < minY || a.y > maxY) continue;
      ctx.fillStyle = a.color;
      if (isLeaf) {
        // A curling leaf turns edge-on as it falls. Keep the two tips
        // sharp at small sizes, without a per-leaf matrix or image.
        const dx = Math.cos(a.phase) * a.size * 1.38;
        const dy = Math.sin(a.phase) * a.size * 1.38;
        const curl = .67 + .35 * Math.sin(a.phase * 1.7);
        ctx.globalAlpha = .44 + .4 * curl;
        ctx.beginPath();
        ctx.moveTo(a.x - dx, a.y - dy);
        ctx.quadraticCurveTo(a.x - dy * curl, a.y + dx * curl, a.x + dx, a.y + dy);
        ctx.quadraticCurveTo(a.x + dy * .48, a.y - dx * .48, a.x - dx, a.y - dy);
        ctx.fill();
      } else if (isWisp) {
        ctx.globalAlpha = 0.55 + Math.sin(a.phase) * 0.25;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 0.75, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  renderParticles(
    ctx: CanvasRenderingContext2D,
    minX: number = -100,
    maxX: number = WORLD_WIDTH + 100,
    minY: number = -100,
    maxY: number = WORLD_HEIGHT + 100,
  ): void {
    if (this.activeCount === 0 && this.blastCount === 0) {
      // Quiet frames are the time to warm the explosion sheets (this used to run only while
      // particles were alive, so every sheet uploaded during the first shot of the match).
      this.prewarmNextSheet(ctx);
      return;
    }
    ctx.save();

    // Resolve only the sprites used in this view. A null result is valid for this frame
    // (still decoding), undefined means we haven't queried that sprite yet.
    let starSprite: CanvasImageSource | null | undefined;
    let smokeSprite: HTMLImageElement | null | undefined;
    let explosionSprite: HTMLImageElement | null | undefined;
    let sparkSprite: HTMLImageElement | null | undefined;
    let waterSplashSprite: HTMLImageElement | null | undefined;
    let lavaSplashSprite: HTMLImageElement | null | undefined;
    let lastFill = '';

    // Single order-preserving pass using illustrated FX sprites with crisp Canvas fallback
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.pool[i];
      const extent = p.size * (p.kind === 'ring' ? 2.1 : 1.6);
      if (
        p.x + extent < minX ||
        p.x - extent > maxX ||
        p.y + extent < minY ||
        p.y - extent > maxY
      ) {
        continue;
      }

      const progress = 1 - p.life / p.maxLife;
      const alpha = Math.max(0, (p.life / p.maxLife) * p.alpha);
      ctx.globalAlpha = alpha;

      if (p.kind === 'circle' || p.kind === 'smoke' || p.kind === 'spark' || p.kind === 'splash') {
        let sprite: HTMLImageElement | null = null;
        let size = 0;
        if (p.kind === 'smoke' && p.size >= 6) {
          if (smokeSprite === undefined) smokeSprite = assetLoader.getFx('smoke_puff');
          sprite = smokeSprite;
          size = p.size * (1.8 + progress * 1.4);
        } else if (p.kind === 'spark') {
          if (sparkSprite === undefined) sparkSprite = assetLoader.getFx('teleport_spark');
          sprite = sparkSprite;
          size = p.size * (2.6 * (1 - progress * 0.35));
        } else if (p.kind === 'splash') {
          if (p.color === '#F97316' || p.color === '#FEF08A') {
            if (lavaSplashSprite === undefined) lavaSplashSprite = assetLoader.getFx('splash_lava');
            sprite = lavaSplashSprite;
          } else {
            if (waterSplashSprite === undefined) waterSplashSprite = assetLoader.getFx('splash_water');
            sprite = waterSplashSprite;
          }
          size = p.size * 2.4 * (1 - progress * 0.3);
        }
        if (sprite) {
          ctx.drawImage(sprite, p.x - size * 0.5, p.y - size * 0.5, size, size);
          continue;
        }
        if (p.color !== lastFill) {
          ctx.fillStyle = p.color;
          lastFill = p.color;
        }
        const r =
          p.kind === 'smoke'
            ? p.size * (0.7 + progress * 0.8)
            : p.size * (1 - progress * 0.45);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, r), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'ring') {
        // Fast initial expansion, then deceleration as the smoke takes over.
        const travel = 1 - (1 - progress) ** 2;
        const r = Math.max(4, p.size * (0.2 + travel));
        if (this.quality !== 'low' && progress < 0.58 && !p.animated) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.globalAlpha = alpha * (1 - progress / 0.58);
          ctx.fillStyle = '#fff8cd';
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          const rays = usesRelief(this.quality) ? 12 : 8;
          for (let j = 0; j < rays; j++) {
            ctx.rotate(2 * Math.PI / rays);
            const reach = r * (j % 2 ? 1.28 : 1.68);
            ctx.moveTo(r * 0.72, -3);
            ctx.lineTo(reach, 0);
            ctx.lineTo(r * 0.72, 3);
            ctx.closePath();
          }
          ctx.stroke();
          ctx.fill();
          ctx.restore();
        }
        if (!p.animated && progress < 0.72) {
          if (explosionSprite === undefined) explosionSprite = assetLoader.getFx('explosion_puff');
          if (explosionSprite) {
            ctx.globalAlpha = alpha * (1 - progress * 1.15);
            const puffSz = r * 2.05;
            ctx.drawImage(explosionSprite, p.x - puffSz * 0.5, p.y - puffSz * 0.5, puffSz, puffSz);
            ctx.globalAlpha = alpha;
          }
        }
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 7 * (1 - progress));
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
        if (this.quality !== 'low') {
          // A bright inner edge keeps the wave legible against dark and sunlit terrain.
          ctx.strokeStyle = '#fffde5';
          ctx.lineWidth *= .32;
          ctx.stroke();
        }
      } else if (p.kind === 'debris') {
        const atlas = this.quality !== 'low' && shardAtlas(p.color);
        if (atlas) {
          const frame = Math.floor(p.size * 5 + progress * p.vx * .23) & 15;
          const side = p.size * 1.65;
          ctx.drawImage(atlas, frame * 24, 0, 24, 24, p.x - side / 2, p.y - side / 2, side, side);
        } else {
          ctx.fillStyle = lastFill = p.color;
          ctx.fillRect(p.x - p.size * .5, p.y - p.size * .5, p.size, p.size);
        }
      } else if (p.kind === 'star') {
        if (starSprite === undefined) starSprite = assetLoader.getFx('star_bounce') ?? getStarSprite();
        if (!starSprite) continue;
        const drawSz = p.size * 2.4 * (1 - progress * 0.35);
        ctx.drawImage(starSprite, p.x - drawSz * 0.5, p.y - drawSz * 0.5, drawSz, drawSz);
      }
    }

    // Animated elemental explosions on top of the burst particles (8 frames, 4x2 sheet of 256 px cells)
    ctx.globalAlpha = 1;
    for (let k = 0; k < this.blastCount; k++) {
      const b = this.blasts[k];
      const progress = 1 - b.life / b.maxLife;
      // Fast expansion into the third cell, then a slow drift as the fragments fade.
      const size = b.size * (1 - 0.32 * (1 - progress) ** 6 + 0.08 * progress);
      const half = size * 0.5;
      if (b.x + half < minX || b.x - half > maxX || b.y + half < minY || b.y - half > maxY) continue;
      const sheetImg = assetLoader.getExplosionSheet(b.sheet);
      if (!sheetImg) continue;
      const frame = Math.min(7, Math.floor(progress * 8));
      ctx.globalAlpha = Math.min(1, (1 - progress) * 5);
      ctx.drawImage(sheetImg, (frame % 4) * 256, Math.floor(frame / 4) * 256, 256, 256, b.x - half, b.y - half, size, size);
    }
    ctx.restore();
  }

  /**
   * The first draw of a 1024×512 sheet uploads it to the GPU (a visible hitch on the first blast
   * of each element). Once loaded, each sheet is touched with one invisible pixel on the match
   * canvas, one sheet per quiet frame (no particles alive), long before any shot needs it.
   */
  private prewarmNextSheet(ctx: CanvasRenderingContext2D): void {
    if (this.warmedSheets.size >= EXPLOSION_SHEET_IDS.length) return;
    for (const id of EXPLOSION_SHEET_IDS) {
      if (this.warmedSheets.has(id)) continue;
      const img = assetLoader.peekExplosionSheet(id);
      if (!img) continue;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.004;
      ctx.drawImage(img, 0, 0, 4, 4, 0, 0, 1, 1);
      ctx.restore();
      this.warmedSheets.add(id);
      return;
    }
  }

  /** @param uiScale extra size so damage numbers & labels stay readable on any screen. */
  renderFloatingTexts(ctx: CanvasRenderingContext2D, uiScale: number = 1): void {
    if (this.textCount === 0) return;
    // The camera transform already includes zoom, DPR and shake. Compute
    // limits in world units so that the layout survives a moving shot camera.
    const { a, d, e, f } = ctx.getTransform();
    const left = -e / a, right = (ctx.canvas.width - e) / a;
    const compact = ctx.canvas.height / d < 550 * uiScale;
    const rows = this.visibleRows;
    let rowCount = 0;
    for (let i = 0; i < this.plateCount; i++) this.insertRow(this.plates[i], rowCount++);
    ctx.save();
    for (let i = 0; i < this.textCount; i++) {
      const ft = this.texts[i];
      // Targets above the view stay hidden, as targets beside it do.
      if (ft.x < left || ft.x > right || ft.y < -f / d) continue;
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.8);
      const pop = 1 + .16 * Math.max(0, 1 - (ft.maxLife - ft.life) / .16);
      const width = ft.sprite?.w ?? (10 * ft.text.length + 18);
      const sc = Math.min(ft.scale * pop * uiScale * (compact ? .84 : 1), (right - left) / width);
      const dw = width * sc;
      const dh = (ft.sprite?.h ?? 30) * sc;

      // On a short display the ribbon of objectives sits directly above the
      // name plates. Place the result beside the target, keeping the side
      // stable even when the camera sweeps past the point of impact.
      if (!ft.side) ft.side = ft.x < (left + right) * .5 ? 1 : -1;
      const beside = compact || ft.y + f / d < 195 * uiScale;
      const offset = beside ? ft.side * (42 * uiScale + dw * .5) : 0;
      let x = Math.max(left + dw * .5, Math.min(right - dw * .5, ft.x + offset));
      let y = ft.y - (beside ? 0 : 75 * uiScale);
      // A neighbouring worm can occupy the normal side lane. Move past
      // the group before stacking so the result doesn't cover anyone's HP.
      if (beside) {
        for (let pass = 0; pass < this.plateCount; pass++) {
          const start = x;
          for (let j = 0; j < this.plateCount; j++) {
            const plate = this.plates[j];
            if (plate.top > y + dh || plate.bottom < y - dh || plate.right <= x - dw / 2 || plate.left >= x + dw / 2) continue;
            const candidate = ft.side === 1 ? plate.right + 4 + dw / 2 : plate.left - 4 - dw / 2;
            if (candidate - dw / 2 >= left && candidate + dw / 2 <= right) x = candidate;
          }
          if (start === x) break;
        }
      }
      // Fit simultaneous damage, affinity and status into separate rows.
      // Only padded glyph bounds matter, not the transparent sprite margins.
      const half = dh * .38;
      ft.left = x - dw * .5;
      ft.right = x + dw * .5;
      // Scan from the lowest row up. Each collision moves the new label above
      // all rows checked so far, so even a full stack needs only one pass.
      for (let j = 0; j < rowCount; j++) {
        const previous = rows[j];
        if (previous.right > ft.left && previous.left < ft.right &&
            previous.bottom > y - half && previous.top < y + half) {
          y = previous.top - half - .5;
        }
      }
      // A tall stack used to climb past the top edge and draw half cut off. Keep the label on
      // screen and, when it hits the edge, stack it below the rows it would cover instead.
      const viewTop = -f / d;
      const minY = viewTop + (ctx.canvas.height / d) * .012 + half;
      if (y < minY) {
        y = minY;
        // Rows are not kept in vertical order: repeat until a pass moves nothing.
        for (let pass = 0; pass <= rowCount; pass++) {
          const start = y;
          for (let j = 0; j < rowCount; j++) {
            const previous = rows[j];
            if (previous.right > ft.left && previous.left < ft.right &&
                previous.bottom > y - half && previous.top < y + half) {
              y = previous.bottom + half + .5;
            }
          }
          if (y === start) break;
        }
      }
      ft.top = y - half;
      ft.bottom = y + half;
      this.insertRow(ft, rowCount++);
      ctx.globalAlpha = alpha;
      if (ft.sprite) {
        ctx.drawImage(ft.sprite.canvas, ft.left, y - dh * .5, dw, dh);
      } else {
        ctx.font = `900 ${Math.round(16 * sc)}px ui-rounded, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1a1a1a';
        ctx.fillText(ft.text, x + 1.5, y + 1.5);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, x, y);
      }
    }
    this.visibleCount = rowCount;
    ctx.restore();
  }
}
