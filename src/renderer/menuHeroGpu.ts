import { RIG_CELLS, RIG_ROW } from './characterRig';

const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 pos = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D uSprite;
uniform sampler2D uLattice;
uniform float uSide;
uniform float uGrid;
out vec4 fragColor;

void main() {
  float u = gl_FragCoord.x / uSide;
  float v = 1.0 - (gl_FragCoord.y / uSide);
  float gx = u * uGrid;
  float gy = v * uGrid;
  int maxCell = int(uGrid) - 1;
  int col = clamp(int(floor(gx)), 0, maxCell);
  int row = clamp(int(floor(gy)), 0, maxCell);
  float fx = gx - float(col);
  float fy = gy - float(row);

  vec2 p00 = texelFetch(uLattice, ivec2(col, row), 0).xy;
  vec2 p10 = texelFetch(uLattice, ivec2(col + 1, row), 0).xy;
  vec2 p01 = texelFetch(uLattice, ivec2(col, row + 1), 0).xy;
  vec2 p11 = texelFetch(uLattice, ivec2(col + 1, row + 1), 0).xy;

  vec2 srcUv = mix(mix(p00, p10, fx), mix(p01, p11, fx), fy) / 200.0;
  float texWidth = float(textureSize(uSprite, 0).x);
  float visibleSide = uSide * ((uGrid - 2.0) / uGrid);
  float lod = max(0.0, log2(max(1.0, texWidth / max(1.0, visibleSide))));
  vec4 sampled = textureLod(uSprite, srcUv, lod);
  float inside = step(0.0, srcUv.x) * step(0.0, srcUv.y) * step(srcUv.x, 1.0) * step(srcUv.y, 1.0);
  fragColor = sampled * inside;
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Lightweight zero-dependency WebGL2 deformer for the Ultra HD menu hero portraits.
 * Samples full-resolution mipmapped artwork on the GPU using the exact same 19x19
 * inverse lattice as `characterRig.ts`, keeping 60 FPS with zero CPU pixel loops.
 * Returns null if WebGL2 is unavailable so callers fall back cleanly to Canvas 2D.
 */
export class MenuHeroGpu {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject | null;
  private readonly latticeTex: WebGLTexture;
  private readonly textures = new Map<HTMLImageElement, WebGLTexture>();
  private readonly uSide: WebGLUniformLocation | null;
  private readonly uGrid: WebGLUniformLocation | null;
  private disposed = false;

  static create(): MenuHeroGpu | null {
    if (typeof document === 'undefined') return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 512;
      const gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
      });
      if (!gl) return null;

      const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return null;
      }
      const program = gl.createProgram();
      if (!program) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return null;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return null;
      }

      const latticeTex = gl.createTexture();
      if (!latticeTex) {
        gl.deleteProgram(program);
        return null;
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, latticeTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, RIG_ROW, RIG_ROW, 0, gl.RG, gl.FLOAT, null);

      gl.useProgram(program);
      gl.uniform1i(gl.getUniformLocation(program, 'uSprite'), 0);
      gl.uniform1i(gl.getUniformLocation(program, 'uLattice'), 1);

      return new MenuHeroGpu(canvas, gl, program, latticeTex);
    } catch {
      return null;
    }
  }

  private constructor(
    canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    program: WebGLProgram,
    latticeTex: WebGLTexture,
  ) {
    this.canvas = canvas;
    this.gl = gl;
    this.program = program;
    this.latticeTex = latticeTex;
    this.vao = gl.createVertexArray();
    this.uSide = gl.getUniformLocation(program, 'uSide');
    this.uGrid = gl.getUniformLocation(program, 'uGrid');
  }

  private ensureSpriteTexture(image: HTMLImageElement): WebGLTexture | null {
    const existing = this.textures.get(image);
    if (existing) return existing;
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.textures.set(image, tex);
    return tex;
  }

  render(image: HTMLImageElement, points: Float32Array, sidePx: number): boolean {
    if (this.disposed || this.gl.isContextLost()) return false;
    const gl = this.gl;
    const side = Math.max(64, Math.min(2048, Math.round(sidePx)));
    if (this.canvas.width !== side || this.canvas.height !== side) {
      this.canvas.width = side;
      this.canvas.height = side;
    }
    const spriteTex = this.ensureSpriteTexture(image);
    if (!spriteTex) return false;

    try {
      gl.viewport(0, 0, side, side);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.program);
      if (this.vao) gl.bindVertexArray(this.vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, spriteTex);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.latticeTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RIG_ROW, RIG_ROW, gl.RG, gl.FLOAT, points);

      gl.uniform1f(this.uSide, side);
      gl.uniform1f(this.uGrid, RIG_CELLS + 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return !gl.isContextLost();
    } catch {
      return false;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    for (const tex of this.textures.values()) gl.deleteTexture(tex);
    this.textures.clear();
    gl.deleteTexture(this.latticeTex);
    if (this.vao) gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
