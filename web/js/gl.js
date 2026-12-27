// A thin layer over WebGL 2: programs, float textures and full-screen passes.

const FULL = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2. - 1., 0., 1.);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

// Snippets several shaders share.
export const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++) {
    s += a * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
    a *= .5;
  }
  return s;
}`;

export const SCREEN = `
vec3 toScreen(vec3 c) {
  c = clamp(c, 0., 1.);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
}
// Tiny noise that hides the steps in soft gradients.
vec3 dither(vec3 c, vec2 px) {
  return c + (fract(52.9829189 * fract(dot(px, vec2(.06711056, .00583715)))) - .5) / 255.;
}`;

const FORMATS = {
  rgba16f: ['RGBA16F', 'RGBA', 'HALF_FLOAT'],
  rg16f: ['RG16F', 'RG', 'HALF_FLOAT'],
  r16f: ['R16F', 'RED', 'HALF_FLOAT'],
  rgba32f: ['RGBA32F', 'RGBA', 'FLOAT'],
  rgba8: ['RGBA8', 'RGBA', 'UNSIGNED_BYTE'],
};

export class Kit {
  /** Throws when the browser cannot draw into float textures; the caller shows a message then. */
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL 2 is missing');
    this.full32 = !!gl.getExtension('EXT_color_buffer_float');
    if (!this.full32 && !gl.getExtension('EXT_color_buffer_half_float')) {
      throw new Error('Float textures are missing');
    }
    this.gl = gl;
    this.canvas = canvas;
    this.empty = gl.createVertexArray();
    this.programs = new Map();
  }

  #shader(type, source) {
    const { gl } = this;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getShaderInfoLog(shader) + '\n' + source);
    }
    return shader;
  }

  /** `vert` replaces the full-screen triangle, `feedback` names outputs to be written into a buffer. Built once. */
  program(frag, vert = null, feedback = null) {
    const key = frag + vert;
    if (!this.programs.has(key)) this.programs.set(key, this.#build(frag, vert, feedback));
    return this.programs.get(key);
  }

  #build(frag, vert, feedback) {
    const { gl } = this;
    const id = gl.createProgram();
    gl.attachShader(id, this.#shader(gl.VERTEX_SHADER, vert ? HEAD + vert : FULL));
    gl.attachShader(id, this.#shader(gl.FRAGMENT_SHADER, HEAD + frag));
    if (feedback) gl.transformFeedbackVaryings(id, feedback, gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(id));
    }
    const uniforms = {};
    const count = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) || 0;
    let unit = 0;
    for (let i = 0; i < count; i++) {
      const { name, type } = gl.getActiveUniform(id, i);
      const key = name.replace('[0]', '');
      uniforms[key] = { at: gl.getUniformLocation(id, name), type };
      if (type === gl.SAMPLER_2D) uniforms[key].unit = unit++;
    }
    return { id, uniforms };
  }

  target(w, h, format = 'rgba16f', { smooth = true, repeat = false, data = null } = {}) {
    const { gl } = this;
    const [internal, layout, type] = FORMATS[format];
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl[internal], w, h, 0, gl[layout], gl[type], data);
    const filter = smooth ? gl.LINEAR : gl.NEAREST;
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (!data) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    return { tex, fbo, w, h };
  }

  /** Two targets, one to read from and one to write to. */
  pair(w, h, format, options) {
    return {
      read: this.target(w, h, format, options),
      write: this.target(w, h, format, options),
      swap() { [this.read, this.write] = [this.write, this.read]; },
    };
  }

  drop(...things) {
    const { gl } = this;
    for (const thing of things) {
      if (!thing) continue;
      if (thing.read) this.drop(thing.read, thing.write);
      else {
        gl.deleteTexture(thing.tex);
        gl.deleteFramebuffer(thing.fbo);
      }
    }
  }

  clear(target, r = 0, g = 0, b = 0, a = 0) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.clearColor(r, g, b, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  set(program, values) {
    const { gl } = this;
    gl.useProgram(program.id);
    for (const name in values) {
      const uniform = program.uniforms[name];
      if (!uniform) continue;
      const value = values[name];
      switch (uniform.type) {
        case gl.SAMPLER_2D:
          gl.activeTexture(gl.TEXTURE0 + uniform.unit);
          gl.bindTexture(gl.TEXTURE_2D, value.tex);
          gl.uniform1i(uniform.at, uniform.unit);
          break;
        case gl.INT: case gl.BOOL: gl.uniform1i(uniform.at, value); break;
        case gl.FLOAT:
          if (value.length) gl.uniform1fv(uniform.at, value); else gl.uniform1f(uniform.at, value);
          break;
        case gl.FLOAT_VEC2: gl.uniform2fv(uniform.at, value); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(uniform.at, value); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(uniform.at, value); break;
        default: throw new Error('Unknown uniform type of ' + name);
      }
    }
  }

  /**
   * One full-screen pass into `target` (null is the screen).
   * `blend`: 'add', 'max', 'mix' or 'erase'. `box`: [x0, y0, x1, y1] in 0..1 limits the pass to a part.
   */
  pass(program, values, target = null, { blend = null, box = null } = {}) {
    const { gl } = this;
    const w = target ? target.w : this.canvas.width;
    const h = target ? target.h : this.canvas.height;
    this.set(program, values);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, w, h);
    if (blend) {
      gl.enable(gl.BLEND);
      if (blend === 'max') gl.blendEquation(gl.MAX);
      if (blend === 'add') gl.blendFunc(gl.ONE, gl.ONE);
      if (blend === 'mix') gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (blend === 'erase') gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    }
    if (box) {
      const x0 = Math.max(0, Math.floor(box[0] * w)), y0 = Math.max(0, Math.floor(box[1] * h));
      const x1 = Math.min(w, Math.ceil(box[2] * w)), y1 = Math.min(h, Math.ceil(box[3] * h));
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
    }
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (blend) {
      gl.disable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
    }
    if (box) gl.disable(gl.SCISSOR_TEST);
  }

  /** A smooth strip of colours as a texture; `colours` are linear RGB triples. */
  strip(pixels) {
    const data = new Float32Array(pixels.length * 4);
    pixels.forEach((c, i) => data.set([c[0], c[1], c[2], 1], i * 4));
    const { gl } = this;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, pixels.length, 1, 0, gl.RGBA, gl.FLOAT, data);
    for (const [key, value] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'],
      ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) {
      gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + key], gl[value]);
    }
    return { tex, fbo: null, w: pixels.length, h: 1 };
  }
}
