import { sameLighting, type CharacterLight, type CharacterPass } from './characterLight';
import type { PokemonSkinDef, PokemonSkinId } from '../data/pokemonSkins';
import type { WormDrawOptions } from './WormRenderer';

// Artist coordinates on a 200 x 200 reference square. The first eye also anchors the head.
// Armour, lenses and masks move with the head but never grow eyelids.
type Eye = readonly [x: number, y: number, rx: number, ry: number, tilt?: number];
type Face = readonly [near: Eye, far?: Eye];
export const faces: Record<PokemonSkinId, Face> = {
  charizorm: [[156,78,13,13,.32], [180,77,8,11,-.22]],
  blastworm: [[142,54,15,12,.36], [172,51,7,10,-.2]],
  venuworm: [[153,84,12,12], [179,82,8,11]],
  pikaworm: [[154,81,13,13,.32], [179,80,9,11,-.24]],
  gengworm: [[151,85,10,7,.6], [177,85,6,7,-.5]],
  snorworm: [[146,76,10,4], [173,75,6,4]],
  machworm: [[106,52,9,7,.4], [130,51,5,6]],
  mewtworm: [[151,77,8,6,.47], [180,76,4,5]],
  tyranworm: [[155,64,10,6,.4], [183,63,4,4]],
  dragoworm: [[153,76,13,13], [178,73,9,11]],
  alakaworm: [[134,93,7,4,.4], [157,93,4,3]],
  amphaworm: [[152,71,6,7]],
  arcaworm: [[154,88,9,6,.45], [178,89,4,4]],
  blaziworm: [[154,81,8,6,.45]],
  celeworm: [[139,100,12,14,-.38], [178,99,5,12]],
  cerulworm: [[156,94,0,0]],
  chandelworm: [[133,107,0,0]],
  corvikworm: [[153,103,0,0]],
  eeveeworm: [[137,98,6,11], [165,96,5,10]],
  flygaworm: [[149,86,0,0]],
  gardeworm: [[150,80,8,6,.4]],
  gompworm: [[145,95,6,5,.3]],
  greniworm: [[147,89,8,10,.3], [181,80,4,7]],
  gyaraworm: [[152,91,6,5,.4]],
  incineworm: [[139,94,6,4,.6]],
  jigglyworm: [[133,88,13,13], [171,85,8,11]],
  lucaworm: [[150,92,8,5,.4]],
  metaworm: [[139,88,0,0]],
  mimiworm: [[144,81,0,0]],
  onixworm: [[152,97,9,5,.28], [182,95,4,4]],
  psyduworm: [[135,86,10,7], [166,84,7,6]],
  rayquaworm: [[156,92,5,4,.44]],
  sceptiworm: [[154,89,9,5,.38]],
  scizoworm: [[151,87,9,6,.5], [174,89,3,4]],
  serpeworm: [[149,73,9,5,.32]],
  sylveworm: [[135,107,10,10], [163,106,5,9]],
  togeworm: [[140,86,4,7], [163,85,3,6]],
  torterworm: [[151,98,7,5,.44]],
  typhworm: [[154,79,6,4,.32]],
  zapworm: [[137,94,5,4,.44]],
  ludicoworm: [[141,72,6,5], [162,72,4,4]],
  gloomworm: [[147,73,8,5], [170,72,6,5]],
};

function phaseOf(key: string) {
  let n = 0;
  for (let i = 0; i < key.length; i++) n = (n * 31 + key.charCodeAt(i)) % 997;
  // Teammates often differ only in the final digit of their id.
  return ((n * 381) % 997) / 997;
}

export function characterMotion(skin: PokemonSkinDef, opts: WormDrawOptions, sleeping: number, stride?: number, recoil = 0, landing = 0) {
  const phase = phaseOf(skin.id + (opts.wormId ?? ''));
  const time = opts.time;
  const speed = 1 / Math.sqrt(skin.weight);
  const walking = opts.animState === 'walk' && opts.grounded !== false;
  const jumping = opts.grounded === false && !opts.tumbling;
  const victory = opts.animState === 'victory';
  const hurt = (opts.hurtTimer ?? 0) > .12;
  const charge = opts.isCharging ? opts.chargeRatio ?? 0 : 0;
  const step = opts.walkCycle;
  const breath = time * (2.9 + phase * .9) * speed + phase * 6.28;
  const run = stride ?? (walking ? 1 : 0);
  const rest = 1 - run;
  const lift = Math.sin(step) * run, slide = Math.cos(step) * run;
  const inhale = Math.sin(breath) * rest, sway = Math.cos(breath) * rest;
  const jump = jumping ? Math.max(-1, Math.min(1, (opts.vy ?? 0) / 340)) : 0;
  const glance = Math.sin(time * 1.71 + phase * 12);
  const blinkTime = (time + phase * 4.1) % (2.7 + phase * 1.5);
  const blink = time === 0 ? 0 : Math.max(0, 1 - Math.abs(blinkTime - .105) / .096);
  const lids = hurt || sleeping > .6 ? 1 : Math.min(1, blink * 1.9);
  return {
    inhale, run, lids, time, phase,
    expression: hurt ? 'hurt' : victory ? 'joy' : opts.isCharging ? 'focus'
      : opts.aimedAt || (opts.hp > 0 && opts.hp <= opts.maxHp * .25) ? 'worry' : 'idle',
    intensity: opts.isCharging ? .55 + charge * .45 : 1,
    // Passive bodies update more slowly, with staggered ticks to spread the cost.
    tick: Math.floor(time * (opts.motionFps ?? (run || jumping || opts.isActive ? 60 : 24)) + phase),
    key: opts.wormId,
    staticFrame: time === 0,
    headX: (run * 4.5 + slide * 5 + rest * glance * 2.8) * speed - charge * 4 - recoil * 8,
    headY: (lift * 6 + inhale * 3.8) * speed + charge * 5 + jump * 3 - recoil * 5 + landing * 6,
    nod: (slide * .12 + rest * glance * .07) - (opts.isActive ? opts.aimAngle * .18 : 0)
      + jump * .15 + (victory ? Math.cos(time * 8.5) * .14 : 0) + sleeping * .14,
    tail: (run * 12 * Math.sin(step - 1.45) + rest * 7 * Math.sin(breath - 1.45)) * speed - jump * 10 + recoil * 12 - landing * 12,
    // Interpolate the two waves, avoiding a discontinuity when either phase wraps.
    archSin: (9 * lift + 3.2 * inhale) * speed,
    archCos: (9 * slide + 3.2 * sway) * speed,
    flick: run * 7 * Math.sin(step * 2.1 + .6) + rest * 4 * Math.sin(breath * 2.1 + .6),
    stretch: 7 * slide + 2 * sway - recoil * 6,
  };
}

export type CharacterMotion = ReturnType<typeof characterMotion>;

// A small lattice follows the head, spine and tip of the tail. Using inverse coordinates
// keeps the ink continuous between joints, including semi-transparent antialiased edges.
export const RIG_CELLS = 16;
export const RIG_ROW = RIG_CELLS + 3;
const CELLS = RIG_CELLS;
const ROW = RIG_ROW;
const UNIT = 200 / CELLS;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
function smooth(n: number) {
  const x = clamp(n);
  return x * x * (3 - 2 * x);
}

export function articulate(points: Float32Array, id: PokemonSkinId, pose: CharacterMotion) {
  const [[cx, cy]] = faces[id];
  const cos = Math.cos(pose.nod), sin = Math.sin(pose.nod);
  for (let col = 0; col < ROW; col++) {
    const x = (col - 1) * UNIT;
    const tail = smooth((88 - x) / 70);
    const lag = x * .036 - 1.6;
    const wave = pose.archSin * Math.cos(lag) + pose.archCos * Math.sin(lag);
    const mid = smooth((x - 18) / 50) * smooth((154 - x) / 60);
    const faceSide = smooth((x - cx + 67) / 43);
    for (let row = 0; row < ROW; row++) {
      const y = (row - 1) * UNIT;
      const i = (row * ROW + col) * 2;
      const head = smooth((cy + 83 - y) / 57) * faceSide;
      const dx = x - cx - pose.headX, dy = y - cy - pose.headY;
      // The leading contact patch stays planted. Motion propagates back along the belly.
      const tip = tail * smooth((182 - y) / 49);
      const flex = mid * (1 - head);
      const ear = smooth((cy - 22 - y) / 49) * faceSide;
      points[i] = x + (cx + cos * dx + sin * dy - x) * head
        - pose.stretch * (tail + flex * .46) - pose.flick * (ear + tip * .54);
      points[i + 1] = y + (cy - sin * dx + cos * dy - y) * head
        - pose.tail * tip - wave * flex * smooth((204 - y) / 42) - pose.flick * flex * smooth((115 - y) / 65);
    }
  }
}

interface SpriteLevel {
  size: number;
  source: Uint8ClampedArray;
}
interface Puppet {
  size: number;
  source: Uint8ClampedArray;
  frame: ImageData;
  ctx: CanvasRenderingContext2D;
  points: Float32Array;
  lastPose?: CharacterMotion;
  lastLight?: CharacterLight;
  usedShader?: boolean;
}
// Each sprite shares immutable mip levels (128, 64 and 32 px) and keeps independent
// per-worm rig instances so two worms with the same skin never thrash each other's cache.
// The CPU path deforms the smallest level that still oversamples the body on screen 1.8x,
// close to the margin the 128 px bake had on a phone at Medium (2.2x).
interface RigInstance {
  levels: (Puppet | null | undefined)[];
  current?: Puppet;
}
interface SpriteData {
  levels: (SpriteLevel | null | undefined)[];
  lidColor?: string;
  instances: Map<string, RigInstance>;
}
const MAX_INSTANCES_PER_SPRITE = 12;
const spriteCache = new WeakMap<HTMLCanvasElement, SpriteData | null>();

// Never deform below 32 px (two pixels per lattice cell).
const MIN_LEVEL = 32;
const OVERSAMPLE = 1.8;
// Switch down with 6 % to spare and back up only above it, so a slow camera zoom never
// flickers between two levels.
const SHRINK_AT = .94;
const GROW_AT = 1.06;

function makePuppet(level: SpriteLevel): Puppet | null {
  const { size, source } = level;
  const out = document.createElement('canvas');
  out.width = out.height = size + 2 * (size / CELLS);
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  return { ctx, size, source, frame: ctx.createImageData(out.width, out.height), points: new Float32Array(ROW * ROW * 2) };
}

/** Halve a straight-alpha RGBA square with a 2 x 2 box filter in premultiplied space (no dark fringes). */
export function halveSprite(src: Uint8ClampedArray, size: number): Uint8ClampedArray {
  const half = size >> 1;
  const out = new Uint8ClampedArray(half * half * 4);
  const row = size * 4;
  for (let y = 0; y < half; y++) {
    for (let x = 0; x < half; x++) {
      const i = (y * 2 * size + x * 2) * 4;
      const a0 = src[i + 3], a1 = src[i + 7], a2 = src[i + row + 3], a3 = src[i + row + 7];
      const alpha = a0 + a1 + a2 + a3;
      const o = (y * half + x) * 4;
      if (!alpha) continue;
      out[o] = (src[i] * a0 + src[i + 4] * a1 + src[i + row] * a2 + src[i + row + 4] * a3) / alpha;
      out[o + 1] = (src[i + 1] * a0 + src[i + 5] * a1 + src[i + row + 1] * a2 + src[i + row + 5] * a3) / alpha;
      out[o + 2] = (src[i + 2] * a0 + src[i + 6] * a1 + src[i + row + 2] * a2 + src[i + row + 6] * a3) / alpha;
      out[o + 3] = alpha / 4;
    }
  }
  return out;
}

// Pixels already read on the CPU by whoever baked a sprite (HD sprites). Reading them again
// from a GPU-backed canvas stalls the frame that first shows the sprite.
const knownPixels = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>();
export function shareSpritePixels(canvas: HTMLCanvasElement, pixels: Uint8ClampedArray) {
  knownPixels.set(canvas, pixels);
}
export function sharedSpritePixels(canvas: HTMLCanvasElement) {
  return knownPixels.get(canvas);
}

function prepareSpriteData(canvas: HTMLCanvasElement): SpriteData | null {
  const size = canvas.width;
  if (size % CELLS || size !== canvas.height) return null;
  const src = canvas.getContext('2d');
  if (!src) return null;
  try {
    const source = knownPixels.get(canvas) ?? src.getImageData(0, 0, size, size).data;
    return { levels: [{ size, source }], instances: new Map() };
  } catch {
    return null;
  }
}

function getOrCreateInstance(data: SpriteData, key: string): RigInstance | null {
  const existing = data.instances.get(key);
  if (existing) return existing;
  const full = makePuppet(data.levels[0]!);
  if (!full) return null;
  if (data.instances.size >= MAX_INSTANCES_PER_SPRITE) {
    const oldestKey = data.instances.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = data.instances.get(oldestKey);
      if (oldest) {
        for (const p of oldest.levels) {
          if (p) {
            p.ctx.canvas.width = 0;
            p.ctx.canvas.height = 0;
          }
        }
      }
      data.instances.delete(oldestKey);
    }
  }
  const inst: RigInstance = { levels: [full], current: full };
  data.instances.set(key, inst);
  return inst;
}

/** The rig level for a body drawn `pixels` device pixels wide (level 0 is the full bake). */
function levelFor(data: SpriteData, set: RigInstance, pixels: number): Puppet {
  const full = set.levels[0]!;
  let index = 0;
  let side = full.size;
  const currentSide = set.current?.size ?? side;
  while (side / 2 >= MIN_LEVEL && (side / 2) % CELLS === 0) {
    const next = side / 2;
    // Hysteresis: shrinking needs room to spare, staying small needs only a little.
    if (pixels * OVERSAMPLE > next * (next < currentSide ? SHRINK_AT : GROW_AT)) break;
    index++;
    side = next;
  }
  for (let i = 1; i <= index; i++) {
    if (data.levels[i] === undefined) {
      const parent = data.levels[i - 1];
      data.levels[i] = parent ? { size: parent.size / 2, source: halveSprite(parent.source, parent.size) } : null;
    }
    if (set.levels[i] === undefined) {
      const lvl = data.levels[i];
      set.levels[i] = lvl ? makePuppet(lvl) : null;
    }
  }
  let rig = set.levels[index];
  while (!rig && index > 0) rig = set.levels[--index];
  return rig ?? full;
}

// Interpolate source coordinates across a cell with two additions per pixel.
// Source pixels are read once and the same output buffer is reused for every pose.
function sample({ frame, points, ctx }: Puppet, size: number, source: Uint8ClampedArray) {
  const cell = size / CELLS;
  const scale = size / 200;
  const out = frame.data;
  for (let y = 0; y < frame.height; y++) {
    const row = Math.floor(y / cell);
    const v = (y % cell) / cell;
    let j = y * frame.width * 4;
    let lastX = 0, lastY = 0;
    for (let col = 0; col < ROW; col++) {
      const a = (row * ROW + col) * 2, b = a + ROW * 2;
      const nextX = (points[a] * (1 - v) + points[b] * v) * scale;
      const nextY = (points[a + 1] * (1 - v) + points[b + 1] * v) * scale;
      if (col > 0) {
        const du = (nextX - lastX) / cell, dv = (nextY - lastY) / cell;
        let u = lastX, w = lastY;
        for (let k = 0; k < cell; k++, j += 4, u += du, w += dv) {
          if (u < 0 || w < 0 || u >= size - 1 || w >= size - 1) {
            out[j + 3] = 0;
            continue;
          }
          const ix = u | 0, iy = w | 0;
          const i = (iy * size + ix) * 4, lower = i + size * 4;
          // Skip transparent corners of the padded animation lattice.
          if (!(source[i + 3] | source[i + 7] | source[lower + 3] | source[lower + 7])) {
            out[j + 3] = 0;
            continue;
          }
          const fx = u - ix, fy = w - iy;
          const tl = (1 - fx) * (1 - fy), tr = fx * (1 - fy), bl = (1 - fx) * fy, br = fx * fy;
          // Four channels, fixed offsets. Preserve the same bilinear weights
          // and clamped rounding on antialiased edges.
          out[j] = source[i] * tl + source[i + 4] * tr + source[lower] * bl + source[lower + 4] * br;
          out[j + 1] = source[i + 1] * tl + source[i + 5] * tr + source[lower + 1] * bl + source[lower + 5] * br;
          out[j + 2] = source[i + 2] * tl + source[i + 6] * tr + source[lower + 2] * bl + source[lower + 6] * br;
          out[j + 3] = source[i + 3] * tl + source[i + 7] * tr + source[lower + 3] * bl + source[lower + 7] * br;
        }
      }
      lastX = nextX;
      lastY = nextY;
    }
  }
  ctx.putImageData(frame, 0, 0);
}

// Sample the best lit non-ink cheek pixel near the temple, also for shiny palettes.
function templeColor(level: SpriteLevel, eye: Eye, fallback: string) {
  const [x, y, rx, ry] = eye;
  const { size, source } = level;
  let best = -1;
  let color = fallback;
  for (let k = 0; k < 10; k++) {
    const px = Math.floor((x - rx - 4 - k) * size / 200);
    const py = Math.floor((y + ry * .35) * size / 200);
    const i = (py * size + px) * 4;
    const r = source[i], g = source[i + 1], b = source[i + 2];
    const value = Math.max(r, g, b);
    if (source[i + 3] < 240 || value < 76 || Math.min(r, g, b) > 230) continue;
    const score = value - k * 5;
    if (score > best) {
      best = score;
      color = `rgb(${r},${g},${b})`;
    }
  }
  return color;
}

function drawLid(g: CanvasRenderingContext2D, eye: Eye, amount: number, color: string) {
  const [x, y, rx, ry, tilt = 0] = eye;
  if (!rx) return;
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.beginPath();
  g.ellipse(0, 0, rx + 1, ry + 1, 0, 0, Math.PI * 2);
  g.clip();
  const edge = (amount - 1) * (ry + 3);
  g.fillStyle = color;
  g.fillRect(-rx - 1, -ry - 1, rx * 2 + 2, ry + 2 + edge);
  g.fillRect(-rx - 1, -edge, rx * 2 + 2, ry + 2);
  g.strokeStyle = '#28192a';
  g.lineWidth = Math.min(3, ry * .5);
  g.beginPath();
  g.moveTo(-rx - 1, edge - 1);
  g.quadraticCurveTo(0, edge + 4, rx + 1, edge - 1);
  g.stroke();
  g.restore();
}

// One shared scratch mask, made from the already deformed pose (also works on shiny skins).
let flashMask: CanvasRenderingContext2D | null = null;
export function paintFlash(
  g: CanvasRenderingContext2D, sprite: HTMLCanvasElement | HTMLImageElement,
  x: number, y: number, size: number, alpha: number, wormId?: string,
) {
  const data = sprite instanceof HTMLCanvasElement ? spriteCache.get(sprite) : null;
  const rig = data?.instances.get(wormId ?? '')?.current ?? data?.instances.values().next().value?.current ?? null;
  const source = rig?.ctx.canvas ?? sprite;
  flashMask ??= document.createElement('canvas').getContext('2d');
  if (!flashMask) return;
  const mask = flashMask.canvas;
  if (mask.width !== source.width || mask.height !== source.height) {
    mask.width = source.width;
    mask.height = source.height;
  }
  flashMask.globalCompositeOperation = 'copy';
  flashMask.drawImage(source, 0, 0);
  flashMask.globalCompositeOperation = 'source-in';
  flashMask.fillStyle = '#fff';
  flashMask.fillRect(0, 0, mask.width, mask.height);
  const pad = rig ? size / CELLS : 0;
  const prev = g.globalAlpha;
  g.globalAlpha *= alpha;
  g.drawImage(mask, x - pad, y - pad, size + 2 * pad, size + 2 * pad);
  g.globalAlpha = prev;
}

// Keep expressions on the artist's eye anchors. Armour and lenses have a zero radius.
function drawExpression(g: CanvasRenderingContext2D, eye: Eye, far: boolean, pose: CharacterMotion, tone: string) {
  const [x, y, rx, ry] = eye;
  if (!rx) return;
  const closed = pose.expression === 'joy' || pose.expression === 'hurt';
  if (!closed && pose.lids > .06) drawLid(g, eye, pose.lids, tone);
  if (pose.expression === 'idle' || (!closed && pose.lids > .6)) return;
  g.save();
  g.translate(x, y);
  if (far) g.scale(-1, 1);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(2, Math.min(3.6, ry * .42));
  g.strokeStyle = '#21142d';
  g.fillStyle = tone;
  if (closed) {
    g.beginPath();
    g.ellipse(0, 0, rx + 1, ry + 1, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    if (pose.expression === 'joy') {
      g.moveTo(-rx, ry * .25);
      g.quadraticCurveTo(0, -ry, rx, ry * .25);
    } else {
      g.moveTo(-rx * .78, -ry * .58);
      g.lineTo(rx * .65, 0);
      g.lineTo(-rx * .78, ry * .58);
    }
    g.stroke();
  } else {
    const focus = pose.expression === 'focus';
    const slope = (focus ? .5 : -.36) * pose.intensity * ry;
    g.beginPath();
    g.moveTo(-rx, -ry * .78 - slope);
    g.quadraticCurveTo(0, -ry * (focus ? .8 : 1.22), rx * .9, -ry * .78 + slope);
    g.stroke();
  }
  g.restore();
}

// Tint only the isolated sprite when the GPU is unavailable.
function tintFallback(ctx: CanvasRenderingContext2D, light: CharacterLight) {
  const side = ctx.canvas.width;
  const rgb = (color: readonly number[], alpha: number) =>
    `rgba(${color.map(v => Math.round(v * 255)).join(',')},${alpha})`;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const wash = ctx.createLinearGradient(0, 0, 0, side);
  wash.addColorStop(0, rgb(light.sky, .14));
  wash.addColorStop(.52, 'rgba(0,0,0,0)');
  wash.addColorStop(1, rgb(light.ground, .26));
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, side, side);
  if (light.power > 0) {
    const [dx, dy] = light.direction;
    const k = .48 / Math.max(1, Math.hypot(dx, dy));
    const x = side * (.5 + dx * k), y = side * (.5 + dy * k);
    const flash = ctx.createRadialGradient(x, y, 0, x, y, side);
    flash.addColorStop(0, rgb(light.flash, light.power * .88));
    flash.addColorStop(1, rgb(light.flash, 0));
    ctx.fillStyle = flash;
    ctx.fillRect(0, 0, side, side);
  }
  ctx.restore();
}

export function drawCharacterEyes(
  g: CanvasRenderingContext2D, skin: PokemonSkinDef, pose: CharacterMotion,
  x: number, y: number, size: number, lidColor: string,
) {
  if (pose.lids <= .06 && pose.expression === 'idle') return;
  const [eye, far] = faces[skin.id];
  const [cx, cy] = eye;
  g.save();
  g.translate(x, y);
  g.scale(size / 200, size / 200);
  g.translate(cx + pose.headX, cy + pose.headY);
  g.rotate(pose.nod);
  g.translate(-cx, -cy);
  drawExpression(g, eye, false, pose, lidColor);
  if (far) drawExpression(g, far, true, pose, lidColor);
  g.restore();
}

export function paintCharacter(
  g: CanvasRenderingContext2D, sprite: HTMLCanvasElement | HTMLImageElement,
  skin: PokemonSkinDef, pose: CharacterMotion, x: number, y: number, size: number,
  light?: CharacterLight, shader?: CharacterPass,
) {
  if (!(sprite instanceof HTMLCanvasElement)) {
    g.drawImage(sprite, x, y, size, size);
    return;
  }
  let data = spriteCache.get(sprite);
  if (data === undefined) {
    data = prepareSpriteData(sprite);
    spriteCache.set(sprite, data);
  }
  const set = data ? getOrCreateInstance(data, pose.key ?? '') : null;
  if (!data || !set) {
    g.drawImage(sprite, x, y, size, size);
    return;
  }
  let rig = set.levels[0]!;
  if (!light || !shader) {
    // Size of the body in device pixels under the current transform.
    const m = g.getTransform();
    rig = levelFor(data, set, size * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)));
  }
  set.current = rig;
  const last = rig.lastPose;
  const prev = rig.lastLight;
  const samePose = last && last.tick === pose.tick && last.key === pose.key
    && last.staticFrame === pose.staticFrame && last.expression === pose.expression;
  const wantShader = Boolean(light && shader);
  if (samePose && sameLighting(prev, light) && rig.usedShader === wantShader) {
    pose = last;
  } else {
    articulate(rig.points, skin.id, pose);
    // Medium and up light and deform on the GPU without reading pixels back.
    const drawn = wantShader ? shader!.draw(sprite, rig.source, light!, rig.points, CELLS, rig.ctx) : false;
    if (drawn === 'later' && last) {
      // The sprite's maps are still baking off the main thread: keep the previous picture
      // for a frame or two instead of stalling this one (usedShader forces the retry).
      pose = last;
      rig.usedShader = false;
    } else {
      if (drawn !== true) {
        sample(rig, rig.size, rig.source);
        if (light) tintFallback(rig.ctx, light);
      }
      rig.usedShader = drawn === true;
      rig.lastPose = pose;
      rig.lastLight = light;
    }
  }
  const pad = size / CELLS;
  g.drawImage(rig.ctx.canvas, x - pad, y - pad, size + pad * 2, size + pad * 2);
  if (pose.lids > .06 || pose.expression !== 'idle') {
    const [eye] = faces[skin.id];
    data.lidColor ??= templeColor(data.levels[0]!, eye, skin.visuals.bodyColor);
    drawCharacterEyes(g, skin, pose, x, y, size, data.lidColor);
  }
}

// Stylised accents attached to the moving tip, drawn in the same local space as the body.
export function drawSignature(
  g: CanvasRenderingContext2D, id: PokemonSkinId, p: CharacterMotion,
  x: number, y: number, size: number,
) {
  const fire = id === 'charizorm' || id === 'blaziworm';
  const electric = id === 'pikaworm' || id === 'amphaworm';
  if (!fire && !electric) return;
  const t = p.time;
  g.save();
  g.translate(x, y);
  g.scale(size / 200, size / 200);
  const tipX = (id === 'amphaworm' ? 26 : id === 'pikaworm' ? 22 : 28) + p.stretch + p.flick * .5;
  const tipY = (id === 'pikaworm' ? 112 : 109) + p.tail;
  const pulse = fire ? .8 + Math.sin(t * 15) * .16 : Math.max(0, Math.sin(t * 3.6)) ** 6;
  g.translate(tipX, tipY);
  if (pulse > .04) {
    const glow = g.createRadialGradient(0, 0, 2, 0, 0, 31);
    glow.addColorStop(0, fire ? '#ffeb5ebd' : '#fffbc9');
    glow.addColorStop(1, fire ? '#ff4a0000' : '#4feaff00');
    g.globalAlpha = pulse;
    g.fillStyle = glow;
    g.fillRect(-32, -32, 64, 64);
  }
  if (fire) {
    for (let i = 0; i < 4; i++) {
      const age = (t * 1.25 + .25 * i) % 1;
      g.fillStyle = i % 2 ? '#ffee83' : '#ff8b23';
      g.globalAlpha = Math.sin(age * Math.PI);
      g.beginPath();
      g.ellipse(12 * Math.sin(i * 5 + t * 7) - 7 * age, -17 - age * 45, 1.7, 3.6, age * 1.4, 0, Math.PI * 2);
      g.fill();
    }
  } else if (pulse > .18) {
    g.globalAlpha = pulse;
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      g.rotate(2.094);
      const jitter = Math.sin(Math.floor(t * 20) * 7 + i) * 4;
      g.moveTo(6, 0);
      g.lineTo(17, -4 + jitter);
      g.lineTo(16, 2 + jitter);
      g.lineTo(28 + jitter, -3);
    }
    g.strokeStyle = '#14bffc';
    g.lineWidth = 4;
    g.stroke();
    g.strokeStyle = '#faffc4';
    g.lineWidth = 2;
    g.stroke();
  }
  g.restore();
}
