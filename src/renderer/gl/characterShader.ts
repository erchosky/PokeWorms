import type { CharacterLight, CharacterPass } from '../characterLight';
import { characterNormals } from './characterNormals';
import { FullscreenPass, PassTexture } from './glPass';
import { TILE } from './reliefRegions';

// Light and deform the character in one GPU pass. The animation lattice and the
// bilinear sampling follow the CPU rig exactly; each of the four source texels is
// lit before blending, as when the shaded sprite used to be read back and resampled.
// The result is copied GPU to GPU, so drawing a lit pose never waits for the GPU.
const fragmentShader = `
uniform sampler2D paint, normals, lattice;
uniform vec3 sky, ground, flash;
uniform vec2 up, key, direction;
uniform float power, energy, cell, scale, size, side;
vec4 shade(ivec2 p) {
  vec4 ink = texelFetch(paint, p, 0);
  if (ink.a < .002) return vec4(0.);
  vec3 n = normalize(texelFetch(normals, p, 0).rgb * 2. - 1.);
  vec3 sun = normalize(vec3(key,.58));
  float diffuse = dot(n,sun);
  float lower = max(0.,-dot(n.xy,up));
  float edge = 1. - n.z;
  float gloss = pow(max(0.,dot(n,normalize(sun+vec3(0.,0.,1.)))),22.);
  float pigment = smoothstep(.06,.32,max(ink.r,max(ink.g,ink.b)));
  // A cool half-tone under the belly, coloured bounce from the terrain
  // and a narrow rim facing the key. Keep the original dark ink intact.
  float rim = smoothstep(.06,.43,edge) * max(0.,dot(n.xy,key));
  vec3 lit = ink.rgb * (vec3(.64,.66,.72) + sky * (.15 + .35 * diffuse));
  lit += ground * (.025 + lower * .29) * (.5 + ink.rgb * .5);
  lit += sky * (gloss * .18 + edge * .20 + rim * .56) * (1. - .62 * ink.rgb);
  lit += vec3(.12,.22,.34) * smoothstep(.18,.48,edge) * (1. - rim);
  lit += vec3(1.,.72,.23) * energy * energy * (.025 + .48 * edge);
  vec3 ray = normalize(vec3(direction,.62));
  float facing = max(0.,dot(n,ray));
  float spec = pow(max(0.,dot(n,normalize(ray+vec3(0.,0.,1.)))),12.);
  // Retain painted detail on pale skins even at the centre of an impact.
  lit += (1. - .76 * min(lit,vec3(1.))) * flash * power * (.06 + facing * .86 + spec * .56);
  // Quantise like the 8-bit buffer the CPU rig used to resample.
  return floor(vec4(mix(ink.rgb, clamp(lit,0.,1.), pigment), ink.a) * 255. + .5) / 255.;
}
void main() {
  // Output pixel in canvas order (row 0 at the top of the padded frame).
  float x = floor(gl_FragCoord.x);
  float y = side - 1. - floor(gl_FragCoord.y);
  int row = int(floor(y / cell));
  int col = int(floor(x / cell)) + 1;
  float v = mod(y, cell) / cell;
  float h = mod(x, cell) / cell;
  vec2 last = mix(texelFetch(lattice, ivec2(col - 1, row), 0).xy,
    texelFetch(lattice, ivec2(col - 1, row + 1), 0).xy, v) * scale;
  vec2 next = mix(texelFetch(lattice, ivec2(col, row), 0).xy,
    texelFetch(lattice, ivec2(col, row + 1), 0).xy, v) * scale;
  vec2 uv = last + (next - last) * h;
  if (uv.x < 0. || uv.y < 0. || uv.x >= size - 1. || uv.y >= size - 1.) {
    gl_FragColor = vec4(0.);
    return;
  }
  ivec2 i = ivec2(uv);
  vec2 f = uv - vec2(i);
  gl_FragColor = shade(i) * (1. - f.x) * (1. - f.y) + shade(i + ivec2(1, 0)) * f.x * (1. - f.y)
    + shade(i + ivec2(0, 1)) * (1. - f.x) * f.y + shade(i + ivec2(1, 1)) * f.x * f.y;
}`;

// One worker for every pass. Without Worker support (tests, old browsers) maps bake inline.
let worker: Worker | null | undefined;
let nextRequest = 1;
const waiting = new Map<number, (normals: Uint8Array) => void>();
function normalsWorker() {
  if (worker !== undefined) return worker;
  try {
    worker = typeof Worker === 'undefined' ? null
      : new Worker(new URL('./normalsWorker.ts', import.meta.url), { type: 'module' });
    if (worker) {
      worker.onmessage = (event: MessageEvent<{ id: number; normals: Uint8Array }>) => {
        waiting.get(event.data.id)?.(event.data.normals);
        waiting.delete(event.data.id);
      };
      worker.onerror = () => {
        worker?.terminate();
        worker = null;
        waiting.clear();
      };
    }
  } catch {
    worker = null;
  }
  return worker;
}

function texture(gl: WebGL2RenderingContext, bytes: Uint8Array, size: number) {
  const map = new PassTexture(gl, 'rgba8');
  map.upload(bytes, size, size);
  return map;
}

type Maps = { paint: PassTexture; normals: PassTexture };

export class CharacterShader implements CharacterPass {
  // `pending` while the worker bakes the normal map; the caller keeps its previous picture.
  private maps = new Map<HTMLCanvasElement, Maps | 'pending'>();
  private readonly pass: FullscreenPass;
  private lattice?: PassTexture;
  private failed = false;

  constructor(private gl: WebGL2RenderingContext) {
    this.pass = new FullscreenPass(gl, fragmentShader, ['paint', 'normals', 'lattice']);
  }

  /** Link the program off the main thread before the first character needs it. */
  prepare() {
    return this.pass.prepare();
  }

  /** True when `sprite` can be drawn at once; otherwise starts baking its maps off the main thread. */
  ready(sprite: HTMLCanvasElement, pixels: Uint8ClampedArray) {
    const maps = this.maps.get(sprite);
    if (maps) return maps !== 'pending';
    const size = sprite.width;
    const thread = pixels.length === size * size * 4 ? normalsWorker() : null;
    if (!thread) {
      this.maps.set(sprite, {
        paint: texture(this.gl, new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength), size),
        normals: texture(this.gl, characterNormals(pixels, size), size),
      });
      return true;
    }
    this.maps.set(sprite, 'pending');
    const id = nextRequest++;
    waiting.set(id, (normals) => {
      // Ignore results for sprites dropped meanwhile (quality change, match end).
      if (this.maps.get(sprite) !== 'pending' || this.gl.isContextLost()) return;
      this.maps.set(sprite, {
        paint: texture(this.gl, new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength), size),
        normals: texture(this.gl, normals, size),
      });
    });
    thread.postMessage({ id, pixels: pixels.slice(), size });
    return false;
  }

  draw(sprite: HTMLCanvasElement, pixels: Uint8ClampedArray, light: CharacterLight,
    points: Float32Array, cells: number, out: CanvasRenderingContext2D): boolean | 'later' {
    const gl = this.gl;
    const size = sprite.width;
    const side = out.canvas.width;
    if (this.failed || side > TILE || out.canvas.height !== side || gl.isContextLost()) return false;
    if (!this.ready(sprite, pixels)) return 'later';
    const rows = Math.round(Math.sqrt(points.length / 2));
    try {
      const maps = this.maps.get(sprite) as Maps;
      if (!this.lattice || this.lattice.width !== rows) {
        this.lattice?.dispose();
        this.lattice = new PassTexture(gl, 'rg32f');
      }
      this.lattice.upload(points, rows, rows);
      const drawn = this.pass.draw(side, [side, side], {
        ...light, cell: size / cells, scale: size / 200, size, side,
      }, [maps.paint, maps.normals, this.lattice]);
      if (!drawn) {
        this.failed = true;
        return false;
      }
      // The viewport sits at the bottom left of the GL canvas.
      const canvas = gl.canvas as HTMLCanvasElement;
      out.clearRect(0, 0, side, side);
      out.drawImage(canvas, 0, canvas.height - side, side, side, 0, 0, side, side);
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }

  deleteMap(sprite: HTMLCanvasElement) {
    this.clearMaps([sprite]);
  }

  /** Drop the maps of `only` (the HD sprites when leaving Ultra), or all of them. */
  clearMaps(only?: Iterable<HTMLCanvasElement>) {
    for (const sprite of only ? [...only] : [...this.maps.keys()]) {
      const pair = this.maps.get(sprite);
      if (pair && pair !== 'pending') {
        pair.paint.dispose();
        pair.normals.dispose();
      }
      this.maps.delete(sprite);
    }
  }

  dispose() {
    this.clearMaps();
    this.lattice?.dispose();
    this.pass.dispose();
  }
}
