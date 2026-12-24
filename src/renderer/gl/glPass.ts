// Minimal WebGL2 full-screen pass for the terrain relief and the character light.
// It replaces Three.js, which only ever drew one quad here and weighed 527 kB.
// The GLSL is written in the WebGL1 dialect Three accepted, so the same prefix is used.
// Textures are uploaded with the same flags and formats Three used, so the output is identical.

const PRECISION = `precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
`;

const VERTEX = `#version 300 es
${PRECISION}in vec2 position;
void main() { gl_Position = vec4(position, 0., 1.); }`;

const FRAGMENT_PREFIX = `#version 300 es
#define varying in
layout(location = 0) out highp vec4 pc_fragColor;
#define gl_FragColor pc_fragColor
#define texture2D texture
${PRECISION}`;

type UniformValue = number | boolean | readonly number[];

/** A texture owned by a pass: RGBA8 from bytes or a canvas, or RG32F from floats. */
export class PassTexture {
  readonly handle: WebGLTexture;
  width = 0;
  height = 0;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly format: 'rgba8' | 'rg8' | 'rg32f',
    filter: 'nearest' | 'linear' = 'nearest') {
    const handle = gl.createTexture();
    if (!handle) throw new Error('Texture unavailable');
    this.handle = handle;
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter === 'linear' ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === 'linear' ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private storage(width: number, height: number) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.handle);
    if (width === this.width && height === this.height) return;
    if (this.width) throw new Error('Texture size is fixed');
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.format === 'rgba8' ? gl.RGBA8 : this.format === 'rg8' ? gl.RG8 : gl.RG32F,
      width, height);
    this.width = width;
    this.height = height;
  }

  /** Bytes or floats, top row first, as a DataTexture (no flip, alignment 1). */
  upload(data: Uint8Array | Float32Array, width: number, height: number) {
    const gl = this.gl;
    this.storage(width, height);
    unpack(gl, false, 1);
    if (this.format === 'rgba8') {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    } else if (this.format === 'rg8') {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RG, gl.UNSIGNED_BYTE, data);
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RG, gl.FLOAT, data);
    }
  }

  /** A 2D canvas, flipped like a CanvasTexture (bottom row first, alignment 4). */
  uploadCanvas(canvas: HTMLCanvasElement) {
    const gl = this.gl;
    this.storage(canvas.width, canvas.height);
    unpack(gl, true, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }

  dispose() {
    this.gl.deleteTexture(this.handle);
    this.width = this.height = 0;
  }
}

/** Same-sized pictures in one repeating, mipmapped array texture (top row first). */
export class PassImageArray {
  readonly handle: WebGLTexture;
  readonly target: number;

  constructor(private readonly gl: WebGL2RenderingContext, images: readonly HTMLImageElement[], width: number, height: number) {
    const handle = gl.createTexture();
    if (!handle) throw new Error('Texture unavailable');
    this.handle = handle;
    this.target = gl.TEXTURE_2D_ARRAY;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
    const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, width, height, images.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    unpack(gl, false, 4);
    images.forEach((image, layer) => {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, image);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  dispose() { this.gl.deleteTexture(this.handle); }
}

function unpack(gl: WebGL2RenderingContext, flipY: boolean, alignment: number) {
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, alignment);
}

/** One fragment shader drawn over the viewport, with its uniforms and texture slots. */
export class FullscreenPass {
  private readonly program: WebGLProgram;
  private readonly shaders: WebGLShader[];
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private readonly locations = new Map<string, WebGLUniformLocation | null>();
  private readonly types = new Map<string, number>();
  private linked?: boolean;

  constructor(private readonly gl: WebGL2RenderingContext, fragmentShader: string,
    private readonly samplers: readonly string[] = []) {
    const program = gl.createProgram();
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    if (!program || !vao || !buffer) throw new Error('WebGL objects unavailable');
    this.program = program;
    this.vao = vao;
    this.buffer = buffer;
    this.shaders = [compile(gl, gl.VERTEX_SHADER, VERTEX), compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_PREFIX + fragmentShader)];
    for (const shader of this.shaders) gl.attachShader(program, shader);
    gl.bindAttribLocation(program, 0, 'position');
    // Linking runs in the driver's thread when KHR_parallel_shader_compile is there;
    // `prepare` waits for it, so the first draw does not block on the link.
    gl.linkProgram(program);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // One triangle covering the viewport: the same pixels as a two-triangle quad.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  /** Resolves once the program is linked, polling the driver instead of blocking on it. */
  prepare(): Promise<void> {
    const gl = this.gl;
    const parallel = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
    if (!parallel) {
      this.checkLink();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const poll = () => {
        if (gl.isContextLost() || gl.getProgramParameter(this.program, parallel.COMPLETION_STATUS_KHR)) {
          this.checkLink();
          resolve();
        } else {
          setTimeout(poll, 8);
        }
      };
      poll();
    });
  }

  /** False when compiling or linking failed (the caller falls back to the CPU path). */
  checkLink(): boolean {
    if (this.linked !== undefined) return this.linked;
    const gl = this.gl;
    // Leaving a match drops the context while programs may still be linking: not a shader fault
    if (gl.isContextLost()) return this.linked = false;
    this.linked = Boolean(gl.getProgramParameter(this.program, gl.LINK_STATUS));
    if (!this.linked) {
      console.warn('[PokeWorms] WebGL pass failed to link:', gl.getProgramInfoLog(this.program)
        ?? this.shaders.map((s) => gl.getShaderInfoLog(s)).join('\n'));
      return false;
    }
    gl.useProgram(this.program);
    const count = gl.getProgramParameter(this.program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(this.program, i);
      if (!info) continue;
      this.locations.set(info.name, gl.getUniformLocation(this.program, info.name));
      this.types.set(info.name, info.type);
    }
    this.samplers.forEach((name, unit) => {
      const location = this.locations.get(name);
      if (location) gl.uniform1i(location, unit);
    });
    return true;
  }

  /**
   * Draws into the default framebuffer with the state Three used for these materials:
   * no blending, depth or culling, the scissor clipping the draw, cleared to transparent first.
   */
  draw(viewport: number, scissor: readonly [number, number], uniforms: Record<string, UniformValue>,
    textures: readonly (PassTexture | PassImageArray | undefined)[]): boolean {
    const gl = this.gl;
    if (!this.checkLink()) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, viewport, viewport);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, scissor[0], scissor[1]);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    gl.colorMask(true, true, true, true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    textures.forEach((texture, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      if (texture instanceof PassImageArray) gl.bindTexture(texture.target, texture.handle);
      else gl.bindTexture(gl.TEXTURE_2D, texture?.handle ?? null);
    });
    for (const [name, value] of Object.entries(uniforms)) this.set(name, value);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    return !gl.isContextLost();
  }

  private set(name: string, value: UniformValue) {
    const gl = this.gl;
    const location = this.locations.get(name);
    if (!location) return;
    const type = this.types.get(name);
    if (typeof value === 'boolean') gl.uniform1i(location, value ? 1 : 0);
    else if (typeof value === 'number') gl.uniform1f(location, value);
    else if (type === gl.FLOAT_VEC3) gl.uniform3f(location, value[0], value[1], value[2]);
    else if (type === gl.FLOAT_VEC2) gl.uniform2f(location, value[0], value[1]);
  }

  dispose() {
    const gl = this.gl;
    for (const shader of this.shaders) gl.deleteShader(shader);
    gl.deleteProgram(this.program);
    gl.deleteBuffer(this.buffer);
    gl.deleteVertexArray(this.vao);
  }
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Shader unavailable');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}
