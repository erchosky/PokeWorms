import { CharacterShader } from './characterShader';
import type { BiomeId } from '../../data/biomes';
import {
  CanvasTexture, Mesh, NearestFilter, NoBlending, OrthographicCamera,
  PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer,
} from 'three';
import type { TimeOfDay } from '../../engine/types';

import { HALO, ReliefRegions, TILE, type Patch } from './reliefRegions';

// Lighting one 512 px tile costs about 3.5 ms on an M5 and several times that on a phone.
// Spread complete repaints at about this many milliseconds per frame (at least one tile).
const REBUILD_BUDGET_MS = 4;

// Work on display-referred colours from the painted canvas. Keep alpha exact so
// light can never close a tunnel or change the silhouette used for aiming.
const fragmentShader = `
uniform sampler2D paint;
uniform vec3 sunlight;
uniform vec3 bounce;
uniform float tileBottom;
uniform bool ultra;
// Sample at integer texels. Half-texel ties with normalized UVs used to change
// the shade at crater rims when the same pixel moved to another patch.
float air(ivec2 p) { return 1.0 - texelFetch(paint, p, 0).a; }
float exposure(ivec2 p, ivec2 nearX, ivec3 farX, int dy) {
  return air(p + ivec2(nearX.x, dy*2)) * .32 + air(p + ivec2(nearX.y, dy*5)) * .26
       + air(p + ivec2(farX.x, dy*10)) * .20 + air(p + ivec2(farX.y, dy*18)) * .14
       + air(p + ivec2(farX.z, dy*30)) * .08;
}
float heightAt(ivec2 p, vec3 base) {
  vec4 c = texelFetch(paint, p, 0);
  return dot(mix(base, c.rgb, c.a), vec3(.299, .587, .114));
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) + ivec2(${HALO});
  vec4 ink = texelFetch(paint, p, 0);
  if (ink.a == 0.) { gl_FragColor = vec4(0.); return; }
  ivec2 diagonal = ivec2(-1, 1);
  float slope = heightAt(p - diagonal, ink.rgb) - heightAt(p + diagonal, ink.rgb);
  float key = exposure(p, ivec2(-1,-3), ivec3(-6,-12,-19), 1);
  float under = exposure(p, ivec2(1,3), ivec3(6,10,17), -1);
  vec3 colour = ink.rgb * (vec3(.91,.93,.99) + clamp(slope * .66, -.22, .24));
  // The cut face reads as stone in the shade. Colour the back edge with
  // reflected light, leaving an occlusion band just below the top crust.
  float lip = max(0., air(p + ivec2(-7, 27)) - key);
  colour *= 1. - .52 * under - .14 * lip;
  colour += sunlight * key * (.13 + .36 * ink.rgb);
  float depth = smoothstep(410., 1000., tileBottom - gl_FragCoord.y);
  colour = mix(colour, colour * vec3(.54,.62,.76) + bounce * .32, depth);
  colour += bounce * under * under;
  vec3 core = mix(vec3(.23,.36,.78),bounce * 2.8,.66);
  float lowerEdge = smoothstep(.18,.96,under);
  colour += core * lowerEdge * (.25 + .22 * ink.b);
  // One sample from the key side catches vertical cliff rims and tunnels.
  colour += sunlight * air(p - ivec2(4,0)) * (.045 + .27 * ink.rgb);
  if (ultra) {
    // Build a broad bevel from the silhouette and a finer normal from the
    // illustrated grain. All samples stay within the same 32px update halo.
    ivec2 x = ivec2(1,0), y = ivec2(0,1);
    float west = exposure(p, ivec2(-2,-5), ivec3(-10,-18,-30), 0);
    float east = exposure(p, ivec2(2,5), ivec3(10,18,30), 0);
    vec2 bevel = vec2(east - west, key - under);
    vec2 grain = vec2(heightAt(p-x*3,ink.rgb) - heightAt(p+x*3,ink.rgb),
                      heightAt(p-y*3,ink.rgb) - heightAt(p+y*3,ink.rgb));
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

function makePatch(size: number) {
  const side = size + 2 * HALO;
  const ctx = surface(side, side);
  const texture = new CanvasTexture(ctx.canvas);
  texture.generateMipmaps = false;
  texture.minFilter = texture.magFilter = NearestFilter;
  return { side, ctx, texture };
}

export class TerrainRelief {
  // Allocated on the first bake: Medium uses only the character pass.
  private output?: CanvasRenderingContext2D;
  // A complete repaint in progress, and the tiles it still needs.
  private next?: CanvasRenderingContext2D;
  private readonly queue: Patch[] = [];
  private readonly large = makePatch(TILE);
  private readonly small = makePatch(TILE / 2);
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly geometry = new PlaneGeometry(2, 2);
  private readonly material = new ShaderMaterial({
    uniforms: {
      tileBottom: { value: 0 },
      ultra: { value: false },
      paint: { value: this.large.texture },
      sunlight: { value: [1, .84, .48] },
      bounce: { value: [.05, .09, .18] },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader, blending: NoBlending, depthTest: false, depthWrite: false,
  });
  private readonly renderer: WebGLRenderer;
  private readonly dirty: ReliefRegions;
  private biome?: BiomeId;
  private light?: TimeOfDay;
  private broken = false;
  private characters?: CharacterShader;

  clearCharacterMaps(only?: Iterable<HTMLCanvasElement>) { this.characters?.clearMaps(only); }

  deleteCharacterMap(sprite: HTMLCanvasElement) { this.characters?.deleteMap(sprite); }

  characterPass() {
    if (this.broken || this.renderer.getContext().isContextLost()) return;
    return this.characters ??= new CharacterShader(this.renderer);
  }

  constructor(private readonly raw: HTMLCanvasElement, context: WebGL2RenderingContext) {
    this.dirty = new ReliefRegions(raw.width, raw.height);
    const quad = new Mesh(this.geometry, this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.renderer = new WebGLRenderer({ canvas: context.canvas, context, premultipliedAlpha: false });
    this.renderer.setClearAlpha(0);
    this.renderer.setSize(TILE, TILE, false);
    this.renderer.setScissorTest(true);
    this.renderer.debug.onShaderError = () => { this.broken = true; };
  }

  async prepare() {
    this.renderer.initTexture(this.large.texture);
    this.characters ??= new CharacterShader(this.renderer);
    // Linking the character program on first use froze a frame for about 100 ms.
    await Promise.all([this.renderer.compileAsync(this.scene, this.camera), this.characters.prepare()]);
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
    const gl = this.renderer;
    if (gl.getContext().isContextLost()) throw new Error('Lost terrain context');
    if (!this.output && !this.next) this.light = undefined;
    if (light !== this.light || biome !== this.biome || this.material.uniforms.ultra.value !== ultra) {
      this.material.uniforms.ultra.value = ultra;
      this.biome = biome;
      this.material.uniforms.bounce.value = biome === 'cinnabar_volcano' ? [.46,.10,.03]
        : biome === 'lavender_tower' ? [.20,.06,.36]
        : biome === 'viridian_ruins' ? [.06,.21,.15] : [.05,.14,.26];
      this.light = light;
      this.material.uniforms.sunlight.value = light === 'night' ? [.42,.73,1]
        : light === 'dawn' ? [1,.52,.28] : [1,.88,.56];
      this.next ??= surface(this.raw.width, this.raw.height);
      this.queue.length = 0;
      for (let y = 0; y < this.raw.height; y += TILE) {
        for (let x = 0; x < this.raw.width; x += TILE) {
          this.queue.push({ x, y, right: Math.min(x + TILE, this.raw.width), bottom: Math.min(y + TILE, this.raw.height) });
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
      } while (performance.now() - started < budgetMs);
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
    const gl = this.renderer;
    const w = right - x, h = bottom - y;
    const { side, ctx, texture } = Math.max(w, h) <= TILE / 2 ? this.small : this.large;
    // Anchor the rectangle at the lower left in GL, with a sampling halo on every side.
    // CanvasTexture flips Y, so the corresponding canvas rows end at side - HALO.
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(this.raw, HALO - x, side - HALO - bottom);
    texture.needsUpdate = true;
    this.material.uniforms.paint.value = texture;
    this.material.uniforms.tileBottom.value = bottom;
    gl.setScissor(0, 0, w, h);
    gl.render(this.scene, this.camera);
    if (this.broken || gl.getContext().isContextLost()) throw new Error('Terrain shader unavailable');
    for (const target of targets) {
      if (!target) continue;
      target.clearRect(x, y, w, h);
      target.drawImage(gl.domElement, 0, TILE - h, w, h, x, y, w, h);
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
    this.small.texture.dispose();
    this.large.texture.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.renderer.dispose();
    this.dropRelief();
    this.large.ctx.canvas.width = this.small.ctx.canvas.width = 0;
  }
}
