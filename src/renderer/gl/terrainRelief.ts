import { CharacterShader } from './characterShader';
import type { BiomeId } from '../../data/biomes';
import type { TimeOfDay } from '../../engine/types';
import { FullscreenPass, PassTexture } from './glPass';
import { detailShader, TerrainDetail, type TerrainDetailSource } from './terrainDetail';

import { HALO, ReliefRegions, TILE, type Patch } from './reliefRegions';

// Lighting one 512 px tile costs about 3.5 ms on an M5 and several times that on a phone.
// Spread complete repaints at about this many milliseconds per frame (at least one tile).
const REBUILD_BUDGET_MS = 4;

/** Output pixels per world pixel when the screen enlarges the map. */
const DETAIL_SCALE = 2;

// Work on display-referred colours from the painted canvas. At 1x alpha stays exact, so light
// can never close a tunnel. The DETAIL variant (2x) lights the same scene from fractional
// positions over a repainted colour; its outline stays within half a pixel of the collision one.
const reliefShader = (detail: boolean) => `
${detail ? '#define DETAIL\n#define POS vec2' : '#define POS ivec2'}
uniform sampler2D paint;
uniform vec3 sunlight;
uniform vec3 bounce;
uniform float tileBottom;
uniform bool ultra;
#ifdef DETAIL
uniform float side;
${detail ? detailShader : ''}
vec4 sampleAt(vec2 p) { return textureLod(paint, p / side, 0.); }
#else
// Sample at integer texels. Half-texel ties with normalized UVs used to change
// the shade at crater rims when the same pixel moved to another patch.
vec4 sampleAt(ivec2 p) { return texelFetch(paint, p, 0); }
#endif
float air(POS p) { return 1.0 - sampleAt(p).a; }
float exposure(POS p, ivec2 nearX, ivec3 farX, int dy) {
  return air(p + POS(nearX.x, dy*2)) * .32 + air(p + POS(nearX.y, dy*5)) * .26
       + air(p + POS(farX.x, dy*10)) * .20 + air(p + POS(farX.y, dy*18)) * .14
       + air(p + POS(farX.z, dy*30)) * .08;
}
float heightAt(POS p, vec3 base) {
  vec4 c = sampleAt(p);
  return dot(mix(base, c.rgb, c.a), vec3(.299, .587, .114));
}
void main() {
#ifdef DETAIL
  vec2 p = gl_FragCoord.xy / ${DETAIL_SCALE}. + vec2(${HALO});
  vec4 ink = repaint(p);
  float worldY = origin.y - p.y;
#else
  ivec2 p = ivec2(gl_FragCoord.xy) + ivec2(${HALO});
  vec4 ink = texelFetch(paint, p, 0);
  float worldY = tileBottom - gl_FragCoord.y;
#endif
  if (ink.a == 0.) { gl_FragColor = vec4(0.); return; }
  POS diagonal = POS(-1, 1);
  float slope = heightAt(p - diagonal, ink.rgb) - heightAt(p + diagonal, ink.rgb);
  float key = exposure(p, ivec2(-1,-3), ivec3(-6,-12,-19), 1);
  float under = exposure(p, ivec2(1,3), ivec3(6,10,17), -1);
  vec3 colour = ink.rgb * (vec3(.91,.93,.99) + clamp(slope * .66, -.22, .24));
  // The cut face reads as stone in the shade. Colour the back edge with
  // reflected light, leaving an occlusion band just below the top crust.
  float lip = max(0., air(p + POS(-7, 27)) - key);
  colour *= 1. - .52 * under - .14 * lip;
  colour += sunlight * key * (.13 + .36 * ink.rgb);
  float depth = smoothstep(410., 1000., worldY);
  colour = mix(colour, colour * vec3(.54,.62,.76) + bounce * .32, depth);
  colour += bounce * under * under;
  vec3 core = mix(vec3(.23,.36,.78),bounce * 2.8,.66);
  float lowerEdge = smoothstep(.18,.96,under);
  colour += core * lowerEdge * (.25 + .22 * ink.b);
  // One sample from the key side catches vertical cliff rims and tunnels.
  colour += sunlight * air(p - POS(4,0)) * (.045 + .27 * ink.rgb);
  if (ultra) {
    // Build a broad bevel from the silhouette and a finer normal from the
    // illustrated grain. All samples stay within the same 32px update halo.
    POS x = POS(1,0), y = POS(0,1);
    float west = exposure(p, ivec2(-2,-5), ivec3(-10,-18,-30), 0);
    float east = exposure(p, ivec2(2,5), ivec3(10,18,30), 0);
    vec2 bevel = vec2(east - west, key - under);
    vec2 grain = vec2(heightAt(p-x-x-x,ink.rgb) - heightAt(p+x+x+x,ink.rgb),
                      heightAt(p-y-y-y,ink.rgb) - heightAt(p+y+y+y,ink.rgb));
    vec3 n = normalize(vec3(bevel * 2.4 + grain * 1.65, 1.));
    vec3 L = normalize(vec3(-.72, 1., .62));
    float diffuse = dot(n,L);
    float specular = pow(max(0.,dot(n,normalize(L+vec3(0.,0.,1.)))),12.);
    float pigment = smoothstep(.075,.35,max(ink.r,max(ink.g,ink.b)));
    colour *= .78 + .48 * diffuse;
    colour += sunlight * (specular * .19 + key * .18) * pigment;
    colour += bounce * (.65 * max(0.,-n.y) + .17 * east);
    // Warm shafts catch the upper lip, cool light returns along the underside.
    colour += sunlight * max(0.,n.y) * .11;
  }
  gl_FragColor = vec4(clamp(colour, 0., 1.), ink.a);
}`;

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  return ctx;
}

function makePatch(gl: WebGL2RenderingContext, size: number, filter: 'nearest' | 'linear' = 'nearest') {
  const side = size + 2 * HALO;
  const ctx = surface(side, side);
  const texture = new PassTexture(gl, 'rgba8', filter);
  return { side, ctx, texture };
}

export class TerrainRelief {
  // Allocated on the first bake: Medium uses only the character pass.
  private output?: CanvasRenderingContext2D;
  // A complete repaint in progress, and the tiles it still needs.
  private next?: CanvasRenderingContext2D;
  private readonly queue: Patch[] = [];
  private large: ReturnType<typeof makePatch>;
  private small: ReturnType<typeof makePatch>;
  private readonly pass: FullscreenPass;
  // Double-resolution bake, while the screen enlarges the map.
  private scale = 1;
  private detail?: TerrainDetail;
  private detailPass?: FullscreenPass;
  private detailReady = false;
  private detailBlocked = false;
  private readonly uniforms = {
    tileBottom: 0,
    ultra: false,
    sunlight: [1, .84, .48] as readonly number[],
    bounce: [.05, .09, .18] as readonly number[],
    origin: [0, 0] as readonly number[],
    crustColour: [0, 0, 0] as readonly number[],
    side: 1,
  };
  private dirty: ReliefRegions;
  private biome?: BiomeId;
  private light?: TimeOfDay;
  private broken = false;
  private characters?: CharacterShader;

  clearCharacterMaps(only?: Iterable<HTMLCanvasElement>) { this.characters?.clearMaps(only); }

  deleteCharacterMap(sprite: HTMLCanvasElement) { this.characters?.deleteMap(sprite); }

  characterPass() {
    if (this.broken || this.gl.isContextLost()) return;
    return this.characters ??= new CharacterShader(this.gl);
  }

  constructor(private readonly raw: HTMLCanvasElement, private readonly gl: WebGL2RenderingContext) {
    this.dirty = new ReliefRegions(raw.width, raw.height);
    const canvas = gl.canvas as HTMLCanvasElement;
    canvas.width = canvas.height = TILE;
    this.large = makePatch(gl, TILE);
    this.small = makePatch(gl, TILE / 2);
    this.pass = new FullscreenPass(gl, reliefShader(false), ['paint']);
  }

  private get tile() { return TILE / this.scale; }

  /**
   * Bake at twice the resolution from the native pictures, or at 1x without a source. The switch
   * repaints in the background like any other complete bake, so the current picture stays up.
   */
  setDetail(requested: TerrainDetailSource | null) {
    const source = this.detailBlocked ? null : requested;
    if (source && !this.detailPass) {
      this.detailPass = new FullscreenPass(this.gl, reliefShader(true), ['paint', 'info', 'folds', 'tiles', 'strip']);
      const pass = this.detailPass;
      void pass.prepare().then(() => { this.detailReady = pass.checkLink(); });
    }
    const wanted = source && this.detailReady ? source : null;
    if (wanted === (this.detail?.source ?? null)) return;
    this.detail?.dispose();
    this.detail = wanted ? new TerrainDetail(this.gl, wanted) : undefined;
    if (wanted) this.uniforms.crustColour = wanted.crust.map((v) => v / 255);
    const scale = wanted ? DETAIL_SCALE : 1;
    if (scale !== this.scale) {
      this.scale = scale;
      for (const patch of [this.large, this.small]) {
        patch.texture.dispose();
        patch.ctx.canvas.width = 0;
      }
      const filter = wanted ? 'linear' : 'nearest';
      this.large = makePatch(this.gl, this.tile, filter);
      this.small = makePatch(this.gl, this.tile / 2, filter);
      this.dirty = new ReliefRegions(this.raw.width, this.raw.height, this.tile);
      if (this.next) this.next.canvas.width = this.next.canvas.height = 0;
      this.next = undefined;
    }
    this.light = undefined;
  }

  async prepare() {
    this.characters ??= new CharacterShader(this.gl);
    // Linking the character program on first use froze a frame for about 100 ms.
    await Promise.all([this.pass.prepare(), this.characters.prepare()]);
    if (!this.pass.checkLink()) this.broken = true;
  }

  invalidate(x: number, y: number, width = this.raw.width, height = this.raw.height) {
    this.dirty.invalidate(x, y, width, height);
  }

  /**
   * Returns the lit terrain, or null while the first complete bake is still in progress
   * (the caller then draws the unlit canvas). A complete repaint (first use, Ultra on or off,
   * another light or biome) used to light all 15 tiles of the map in one frame: 50 ms on an M5
   * and over 80 ms with a phone's CPU. It now fills a second canvas within `budgetMs` per frame
   * and swaps it in when done, so the previous picture stays on screen meanwhile. Craters
   * that land during the repaint are lit at once into both canvases.
   */
  bake(light: TimeOfDay, biome: BiomeId, ultra = false, budgetMs = REBUILD_BUDGET_MS): HTMLCanvasElement | null {
    if (this.broken || this.gl.isContextLost()) throw new Error('Lost terrain context');
    if (!this.output && !this.next) this.light = undefined;
    let budget = budgetMs;
    const repainted = this.dirty.complete;
    if (repainted) {
      // The painter redrew the whole map. Every tile goes through the queue once; with a picture
      // already on screen it finishes now, because that one may show craters in the wrong place.
      this.dirty.clear();
      if (this.output) budget = Infinity;
    }
    if (repainted || light !== this.light || biome !== this.biome || this.uniforms.ultra !== ultra) {
      this.uniforms.ultra = ultra;
      this.biome = biome;
      this.uniforms.bounce = biome === 'cinnabar_volcano' ? [.46,.10,.03]
        : biome === 'lavender_tower' ? [.20,.06,.36]
        : biome === 'viridian_ruins' ? [.06,.21,.15] : [.05,.14,.26];
      this.light = light;
      this.uniforms.sunlight = light === 'night' ? [.42,.73,1]
        : light === 'dawn' ? [1,.52,.28] : [1,.88,.56];
      try {
        this.next ??= surface(this.raw.width * this.scale, this.raw.height * this.scale);
      } catch (error) {
        if (this.scale === 1) throw error;
        // No memory for the large canvas (iOS caps it per tab): stay at 1x for this match.
        this.detailBlocked = true;
        this.setDetail(null);
        return this.bake(light, biome, ultra, budgetMs);
      }
      this.queue.length = 0;
      const tile = this.tile;
      for (let y = 0; y < this.raw.height; y += tile) {
        for (let x = 0; x < this.raw.width; x += tile) {
          this.queue.push({ x, y, right: Math.min(x + tile, this.raw.width), bottom: Math.min(y + tile, this.raw.height) });
        }
      }
    }
    for (const patch of this.dirty.patches) this.paintPatch(patch, this.output, this.next);
    this.dirty.clear();
    if (this.next) {
      const started = performance.now();
      do {
        const tile = this.queue.shift();
        if (!tile) break;
        this.paintPatch(tile, this.next);
      } while (performance.now() - started < budget);
      if (!this.queue.length) {
        if (this.output) this.output.canvas.width = this.output.canvas.height = 0;
        this.output = this.next;
        this.next = undefined;
      }
    }
    return this.output?.canvas ?? null;
  }

  /** Light one patch of the raw paint and copy it into each target canvas. */
  private paintPatch({ x, y, right, bottom }: Patch, ...targets: (CanvasRenderingContext2D | undefined)[]) {
    const w = right - x, h = bottom - y;
    const { side, ctx, texture } = Math.max(w, h) <= this.tile / 2 ? this.small : this.large;
    // Anchor the rectangle at the lower left in GL, with a sampling halo on every side.
    // CanvasTexture flips Y, so the corresponding canvas rows end at side - HALO.
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(this.raw, HALO - x, side - HALO - bottom);
    texture.uploadCanvas(ctx.canvas);
    this.uniforms.tileBottom = bottom;
    const { detail, detailPass, scale } = this;
    this.uniforms.side = side;
    // World position of a texel: rows count upwards from the bottom of the padded patch.
    this.uniforms.origin = [x - HALO, bottom + HALO];
    const drawn = detail && detailPass
      ? detailPass.draw(TILE, [w * scale, h * scale], this.uniforms,
        [texture, detail.upload(x, bottom, side), detail.folds, detail.tiles, detail.strip])
      : this.pass.draw(TILE, [w, h], this.uniforms, [texture]);
    if (!drawn) {
      this.broken = true;
      throw new Error('Terrain shader unavailable');
    }
    const canvas = this.gl.canvas as HTMLCanvasElement;
    for (const target of targets) {
      if (!target) continue;
      // A canvas from before a resolution switch takes the patch at its own scale.
      const k = target.canvas.width / this.raw.width;
      target.clearRect(x * k, y * k, w * k, h * k);
      target.drawImage(canvas, 0, TILE - h * scale, w * scale, h * scale, x * k, y * k, w * k, h * k);
    }
  }

  get baking(): boolean { return Boolean(this.next); }

  /** Free the relief's full-map canvases; the next bake repaints everything. */
  dropRelief() {
    for (const target of [this.output, this.next]) {
      if (target) target.canvas.width = target.canvas.height = 0;
    }
    this.output = this.next = undefined;
    this.queue.length = 0;
  }

  dispose() {
    this.characters?.dispose();
    this.detail?.dispose();
    this.detail = undefined;
    this.detailPass?.dispose();
    this.small.texture.dispose();
    this.large.texture.dispose();
    this.pass.dispose();
    this.dropRelief();
    this.large.ctx.canvas.width = this.small.ctx.canvas.width = 0;
  }
}
