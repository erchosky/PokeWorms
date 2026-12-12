import {
  DataTexture, NearestFilter, Mesh, NoBlending, OrthographicCamera,
  PlaneGeometry, Scene, ShaderMaterial, type WebGLRenderer,
} from 'three';
import { sameLighting, type CharacterLight, type CharacterPass } from '../characterLight';
import { characterNormals } from './characterNormals';
import { TILE } from './reliefRegions';

const fragmentShader = `
uniform sampler2D paint, normals;
uniform vec3 sky, ground, flash;
uniform vec2 up, key, direction;
uniform float power, energy;
varying vec2 coord;
void main() {
  // DataTexture and readPixels agree on row order. The CPU animation rig
  // then samples the shaded artwork, preserving exact registration at joints.
  vec2 uv = coord;
  vec4 ink = texture2D(paint,uv);
  if (ink.a < .002) discard;
  vec3 n = normalize(texture2D(normals,uv).rgb * 2. - 1.);
  vec3 sun = normalize(vec3(key,.58));
  float diffuse = dot(n,sun);
  float lower = max(0.,-dot(n.xy,up));
  float edge = 1. - n.z;
  float gloss = pow(max(0.,dot(n,normalize(sun+vec3(0.,0.,1.)))),22.);
  float pigment = smoothstep(.08,.38,max(ink.r,max(ink.g,ink.b)));
  vec3 lit = ink.rgb * (vec3(.69) + sky * (.18 + .32 * diffuse));
  lit += ground * (.045 + lower * .34) * (.5 + ink.rgb * .5);
  lit += sky * (gloss * .16 + edge * .26);
  lit += vec3(1.,.72,.23) * energy * energy * (.025 + .48 * edge);
  vec3 ray = normalize(vec3(direction,.62));
  float facing = max(0.,dot(n,ray));
  float spec = pow(max(0.,dot(n,normalize(ray+vec3(0.,0.,1.)))),12.);
  // Retain painted detail on pale skins even at the centre of an impact.
  lit += (1. - .76 * min(lit,vec3(1.))) * flash * power * (.06 + facing * .86 + spec * .56);
  gl_FragColor = vec4(mix(ink.rgb, clamp(lit,0.,1.), pigment), ink.a);
}`;

function texture(bytes: Uint8Array, size: number) {
  const map = new DataTexture(bytes, size, size);
  map.minFilter = map.magFilter = NearestFilter;
  map.needsUpdate = true;
  return map;
}

export class CharacterShader implements CharacterPass {
  private maps = new Map<HTMLCanvasElement, {
    paint: DataTexture;
    normals: DataTexture;
    result: Uint8ClampedArray;
    last?: CharacterLight;
  }>();
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private geometry = new PlaneGeometry(2, 2);
  private material: ShaderMaterial;
  private failed = false;

  constructor(private gl: WebGLRenderer) {
    this.material = new ShaderMaterial({
      vertexShader: 'varying vec2 coord; void main(){coord=uv; gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader, blending: NoBlending, depthTest: false, depthWrite: false,
      uniforms: {
        paint: { value: null }, normals: { value: null },
        sky: { value: null }, ground: { value: null }, up: { value: null }, key: { value: null },
        energy: { value: 0 }, direction: { value: null }, flash: { value: null }, power: { value: 0 },
      },
    });
    const quad = new Mesh(this.geometry, this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  paint(sprite: HTMLCanvasElement, pixels: Uint8ClampedArray, light: CharacterLight) {
    const gl = this.gl;
    const side = sprite.width;
    if (this.failed || side > TILE || gl.getContext().isContextLost()) return;
    const previousError = gl.debug.onShaderError;
    try {
      let maps = this.maps.get(sprite);
      if (!maps) {
        const size = sprite.width;
        maps = {
          paint: texture(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength), size),
          normals: texture(characterNormals(pixels, size), size),
          result: new Uint8ClampedArray(pixels.length),
        };
        this.maps.set(sprite, maps);
      }
      // Reuse the shaded pixels across poses. Re-render only if light actually changes.
      if (sameLighting(maps.last, light)) return maps.result;
      const u = this.material.uniforms;
      u.paint.value = maps.paint;
      u.normals.value = maps.normals;
      for (const [name, value] of Object.entries(light)) u[name].value = value;
      gl.debug.onShaderError = () => { this.failed = true; };
      gl.setViewport(0, 0, side, side);
      gl.setScissor(0, 0, side, side);
      gl.render(this.scene, this.camera);
      if (this.failed || gl.getContext().isContextLost()) return;
      const context = gl.getContext();
      context.readPixels(0, 0, side, side, context.RGBA, context.UNSIGNED_BYTE,
        new Uint8Array(maps.result.buffer));
      if (context.isContextLost()) return;
      maps.last = light;
      return maps.result;
    } catch {
      this.failed = true;
      return;
    } finally {
      gl.debug.onShaderError = previousError;
      gl.setViewport(0, 0, TILE, TILE);
      gl.setScissor(0, 0, TILE, TILE);
    }
  }

  clearMaps() {
    for (const pair of this.maps.values()) {
      pair.paint.dispose();
      pair.normals.dispose();
    }
    this.maps.clear();
    this.material.uniforms.paint.value = null;
    this.material.uniforms.normals.value = null;
  }

  dispose() {
    this.clearMaps();
    this.material.dispose();
    this.geometry.dispose();
  }
}
