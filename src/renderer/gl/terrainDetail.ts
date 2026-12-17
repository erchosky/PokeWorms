import type { BiomeTextureImages } from '../AssetLoader';
import type { TerrainMask } from '../../engine/TerrainMask';
import { PassImageArray, PassTexture } from './glPass';
import { HALO } from './reliefRegions';
import { TERRAIN_WOOD } from '../../engine/terrain/terrainMaskShared';

/** What the painter knows about the map that its 1x picture no longer shows. */
export interface TerrainDetailSource {
  mask: TerrainMask;
  seed: number;
  /** Solid pixels above each pixel, itself included (255 = 255 or more). */
  depth: Uint8Array;
  /** Horizontal shift of the soil picture per row, vertical shift per column. */
  drift: Float32Array;
  dip: Float32Array;
  crust: readonly [number, number, number];
  images: BiomeTextureImages;
}

/** Rows of the world the crust strip covers below the surface (AssetLoader's decoded height). */
const CRUST_ROWS = 34;

/**
 * GLSL for the double-resolution bake. `repaint` rebuilds the colour at a fractional position:
 * - the outline is a smooth curve through the collision pixels instead of their stair steps;
 * - soil, stone, sand and brick take the half of the detail of their 512 px pictures that the
 *   1x painting drops, and the grass or snow crust follows the slope without steps;
 * - whatever the painter stamped on top (fossils, scorch, plants) comes from its picture.
 */
export const detailShader = `
uniform sampler2D info;
uniform sampler2D folds;
uniform sampler2DArray tiles;
uniform sampler2DArray strip;
uniform vec2 origin;
uniform vec3 crustColour;
const vec3 INK = vec3(20., 20., 22.) / 255.;
vec4 cubic(float f) {
  float g = 1. - f;
  return vec4(g*g*g, 3.*f*f*f - 6.*f*f + 4., 3.*g*g*g - 6.*g*g + 4., f*f*f) / 6.;
}
vec3 surfaceLight(vec3 c, float d) {
  float k = 1. - min(d, 64.) / 64.;
  float light = .76 + .3 * k * k + .21 * (1. - smoothstep(5., 8., d));
  return c * light + vec3(0., 0., (1. - light) * 55. / 255.);
}
vec2 fold(vec2 world) {
  vec2 q = max(world - .5, 0.), f = fract(q);
  ivec2 i = ivec2(q);
  return vec2(mix(texelFetch(folds, ivec2(i.y, 0), 0).g, texelFetch(folds, ivec2(i.y + 1, 0), 0).g, f.y),
              mix(texelFetch(folds, ivec2(i.x, 0), 0).r, texelFetch(folds, ivec2(i.x + 1, 0), 0).r, f.x));
}
float luma(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
// TerrainVisuals' wood at a pixel position (whole numbers give the 1x picture) and depth below the
// surface; bands are half a pixel wide on each side so fractional depths blend instead of stepping.
float band(float d, float centre) { return 1. - smoothstep(.35, .65, abs(d - centre)); }
vec3 wood(vec2 w, float d) {
  float edge = mod(floor(w.x + .5), 20.);
  if (edge < 1.5) return vec3(64., 38.4, 19.2) / 255.;
  float row = mod(floor(d / 8.), 2.);
  float v = 162. + sin(w.x * .14 + sin(w.y * .32) * 1.8) * 11. + sin(w.x * .04 + row * 2.1) * 6. - min(54., d * 2.5);
  v = mix(v, 196., max(edge == 2. ? 1. : 0., band(d, 4.)));
  if (d > 6.) v = mix(v, 64., band(d, 8. * floor(d / 8. + .5)));
  vec3 plank = clamp(vec3(v, v * .6, v * .3), 0., 255.);
  bool nailColumn = edge == 4. || edge == 5. || edge == 15. || edge == 16.;
  float nail = nailColumn ? 1. - smoothstep(.85, 1.15, abs(d - 6.5)) : 0.;
  return mix(plank, vec3(228., 213., 170.), nail) / 255.;
}
vec4 repaint(vec2 p) {
  vec2 q = p - .5, f = fract(q);
  ivec2 base = ivec2(floor(q));
  vec4 wx = cubic(f.x), wy = cubic(f.y);
  float solid = 0., ink = 0., near = 0., plant = 0., depthSum = 0., depthWeight = 0., low = 999., high = 0.;
  vec3 colour = vec3(0.), wide = vec3(0.), leaf = vec3(0.);
  float wideWeight = 0.;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    ivec2 t = base + ivec2(i - 1, j - 1);
    vec4 c = texelFetch(paint, t, 0);
    vec2 m = texelFetch(info, t, 0).rg * 255.;
    float w = wx[i] * wy[j];
    vec3 gap = abs(c.rgb - INK);
    bool inner = i > 0 && i < 3 && j > 0 && j < 3;
    float b = inner ? (i == 1 ? 1. - f.x : f.x) * (j == 1 ? 1. - f.y : f.y) : 0.;
    if (m.x < .5) {
      // Plants and crystals stamped behind the silhouette; the 1x outline fringe is dropped.
      if (c.a > 0. && max(gap.r, max(gap.g, gap.b)) > .03) { plant += b * c.a; leaf += b * c.a * c.rgb; }
      continue;
    }
    solid += w;
    if (max(gap.r, max(gap.g, gap.b)) < .003) { ink += w; continue; }
    wide += w * c.rgb;
    wideWeight += w;
    colour += b * c.rgb;
    near += b;
    if (inner) { depthSum += b * m.y; depthWeight += b; low = min(low, m.y); high = max(high, m.y); }
  }
  float body = smoothstep(.3, .7, solid);
  vec4 stamp = plant > .004 ? vec4(leaf / plant, plant) : vec4(0.);
  if (body <= 0.) return stamp;
  vec3 paintColour = near > .02 ? colour / near : wideWeight > 0. ? wide / wideWeight : INK;
  vec2 cell = texelFetch(info, ivec2(floor(p)), 0).rg * 255.;
  int mat = int(cell.x + .5);
  if (wideWeight > 0. && mat > 0 && mat < 5) {
    // Beside a cave wall the depth jumps: interpolating there would smear the crust sideways.
    float depth = depthWeight > .02 && high - low < 9. ? depthSum / depthWeight : cell.y;
    vec2 world = vec2(origin.x + p.x, origin.y - p.y);
    vec2 uv = world;
    float layer = mat == 1 ? 0. : mat == 2 ? 1. : mat == 3 ? 2. : 3.;
    if (mat == 1) uv += fold(world);
    vec3 fine = textureLod(tiles, vec3(uv / 256., layer), 0.).rgb;
    vec3 coarse = textureLod(tiles, vec3(uv / 256., layer), 1.).rgb;
    float gain = clamp(luma(paintColour) / max(.04, luma(coarse)), 0., 1.3);
    vec3 detailed = paintColour + (fine - coarse) * gain;
    if (mat == 1 && depth > 40.) {
      // The painter shifts whole pixels along the folds, which cuts thin veins into steps. Plain
      // soil is repainted from the smooth fold; fossils, props and scorch stay exactly as painted.
      vec3 broad = surfaceLight(textureLod(tiles, vec3(uv / 256., 0.), 2.6).rgb, depth);
      float plain = 1. - smoothstep(.07, .15, length(wide / wideWeight - broad));
      detailed = mix(paintColour, surfaceLight(fine, depth), plain);
    }
    if (mat == 1 && depth < ${CRUST_ROWS}.5) {
      vec2 cuv = vec2(world.x / 512., clamp((depth - .5) / ${CRUST_ROWS}., .02, .98));
      vec4 blade = textureLod(strip, vec3(cuv, 0.), 0.);
      vec4 soft = textureLod(strip, vec3(cuv, 0.), 1.);
      float rim = 1. - smoothstep(8., 12., depth);
      // The strip's ragged top leaves gaps that the painter fills with one flat colour: a neon
      // line along every slope. Fill them with turf from further down the same strip.
      vec4 turf = textureLod(strip, vec3(cuv.x + .37, .3 + cuv.y * .5, 0.), 0.);
      vec3 top = mix(crustColour, turf.rgb * 1.12, .72 * turf.a);
      vec3 crust = mix(mix(fine, top, rim), blade.rgb, smoothstep(.05, .95, blade.a));
      vec3 expected = surfaceLight(mix(mix(coarse, crustColour, rim), soft.rgb, soft.a), depth);
      // Scorched rims and stamped details differ from a clean crust: those keep the painted colour.
      float clean = 1. - smoothstep(.22, .42, length(paintColour - expected));
      detailed = mix(detailed, surfaceLight(crust, depth), clean);
    }
    paintColour = clamp(detailed, 0., 1.);
  } else if (wideWeight > 0. && mat == ${TERRAIN_WOOD}) {
    // The 1x planks change at whole depths, so on a sloped bridge the highlight, the seams and
    // the nails climb in steps. Repaint them from the interpolated depth; scorched or stamped
    // pixels (anything unlike clean wood at this pixel) keep their paint.
    float depth = depthWeight > .02 && high - low < 9. ? depthSum / depthWeight : cell.y;
    vec2 world = vec2(origin.x + p.x, origin.y - p.y) - .5;
    vec3 expected = wood(floor(world + .5), cell.y);
    float clean = 1. - smoothstep(.06, .14, length(paintColour - expected));
    paintColour = mix(paintColour, wood(world, depth), clean);
  }
  paintColour = mix(paintColour, INK, smoothstep(.32, .68, ink / max(solid, .001)));
  float alpha = body + stamp.a * (1. - body);
  return vec4((paintColour * body + stamp.rgb * stamp.a * (1. - body)) / alpha, alpha);
}
`;

/** The pictures and per-pixel data `repaint` samples, for one map. */
export class TerrainDetail {
  readonly tiles: PassImageArray;
  readonly strip: PassImageArray;
  readonly folds: PassTexture;
  private readonly info = new Map<number, { texture: PassTexture; bytes: Uint8Array }>();

  constructor(private readonly gl: WebGL2RenderingContext, readonly source: TerrainDetailSource) {
    const { soil, rock, soft, hard, crust } = source.images;
    this.tiles = new PassImageArray(gl, [soil, rock, soft, hard], soil.naturalWidth, soil.naturalHeight);
    this.strip = new PassImageArray(gl, [crust], crust.naturalWidth, crust.naturalHeight);
    this.folds = new PassTexture(gl, 'rg32f');
    const { width } = source.mask;
    const folds = new Float32Array(width * 2);
    for (let i = 0; i < width; i++) {
      folds[i * 2] = source.dip[i];
      folds[i * 2 + 1] = source.drift[i] ?? 0;
    }
    this.folds.upload(folds, width, 1);
  }

  /** Material and depth around a patch, bottom row first like the painted picture. */
  upload(x: number, bottom: number, side: number): PassTexture {
    let slot = this.info.get(side);
    if (!slot) {
      slot = { texture: new PassTexture(this.gl, 'rg8'), bytes: new Uint8Array(side * side * 2) };
      this.info.set(side, slot);
    }
    const { mask: { data, width, height }, depth } = this.source;
    const { bytes } = slot;
    bytes.fill(0);
    const left = x - HALO;
    const from = Math.max(0, -left), to = Math.min(side, width - left);
    for (let row = 0; row < side; row++) {
      const y = bottom + HALO - 1 - row;
      if (y < 0 || y >= height) continue;
      let i = y * width + left + from;
      let o = (row * side + from) * 2;
      for (let k = from; k < to; k++, i++, o += 2) {
        bytes[o] = data[i];
        bytes[o + 1] = depth[i];
      }
    }
    slot.texture.upload(bytes, side, side);
    return slot.texture;
  }

  dispose() {
    this.tiles.dispose();
    this.strip.dispose();
    this.folds.dispose();
    for (const { texture } of this.info.values()) texture.dispose();
    this.info.clear();
  }
}
