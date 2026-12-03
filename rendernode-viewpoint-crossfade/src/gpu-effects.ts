import { createPreset } from "./presets.ts";
import type { AnimatedEffect } from "./presets.ts";

type Size = readonly [width: number, height: number];
type Samplers = readonly [outgoing: WebGLTexture, incoming: WebGLTexture, staged?: WebGLTexture];

const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

function fragment(body: string) {
  return `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D outgoing;
uniform sampler2D incoming;
uniform sampler2D staged;
uniform vec2 resolution;
uniform float progress;
uniform float time;

bool inRange(vec2 p) {
  return all(greaterThanEqual(p, vec2(0.0))) && all(lessThanEqual(p, vec2(1.0)));
}
vec4 readFrom(vec2 p) { return inRange(p) ? texture(outgoing, p) : vec4(0.0); }
vec4 readTo(vec2 p) { return inRange(p) ? texture(incoming, p) : vec4(0.0); }
float luminance(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float blockHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
${body}
void main() { color = transition(uv, progress); }`;
}

const copy = `vec4 transition(vec2 p, float t) { return texture(staged, p); }`;

const sortPass = `
uniform int span;
uniform int stride;
uniform int firstPass;
vec4 pixel(ivec2 p) {
  if (firstPass != 0) return texture(outgoing, (vec2(p) + 0.5) / resolution);
  return texelFetch(staged, p, 0);
}
vec4 transition(vec2 p, float t) {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 partner = ivec2(at.x ^ stride, at.y);
  vec4 a = pixel(at), b = pixel(partner);
  bool ascending = (at.x & span) == 0;
  bool lower = (at.x & stride) == 0;
  float ka = luminance(a.rgb), kb = luminance(b.rgb);
  return (ascending == lower ? ka <= kb : ka >= kb) ? a : b;
}`;

const pixelsort = `
vec4 transition(vec2 p, float t) {
  vec2 grid = vec2(textureSize(staged, 0));
  float row = floor(p.y * grid.y / 3.0);
  float streak = step(0.22, blockHash(vec2(row, 2.0)));
  vec4 original = readFrom(p);
  vec4 sorted = texture(staged, p);
  float envelope = sin(t * 3.14159265);
  vec4 combed = mix(original, sorted, streak * envelope);
  float reveal = smoothstep(0.22, 0.76, t + (blockHash(vec2(row, 12.0)) - 0.5) * 0.18);
  return mix(combed, readTo(p), reveal);
}`;

const datamosh = `
vec4 transition(vec2 p, float t) {
  vec2 pixels = p * resolution;
  vec2 block = floor(pixels / vec2(18.0, 12.0));
  vec2 center = (block + 0.5) * vec2(18.0, 12.0) / resolution;
  float change = luminance(readTo(center).rgb) - luminance(readFrom(center).rgb);
  float drift = blockHash(block) - 0.5 + change * 0.75;
  float gate = blockHash(block + vec2(6.7, 42.0));
  vec2 vector = vec2(5.0 * drift, 1.5 * (blockHash(block.yx) - 0.5)) / resolution;
  vec4 previous = texture(staged, clamp(p - vector, 0.0, 1.0));
  float refresh = smoothstep(gate - 0.10, gate + 0.29, t);
  refresh = max(refresh * 0.24, smoothstep(0.72, 0.98, t));
  return mix(previous, readTo(p), refresh);
}`;

const jpeg = `
vec3 toYcc(vec3 c) {
  return vec3(luminance(c), dot(c, vec3(-0.169, -0.331, 0.50)), dot(c, vec3(0.50, -0.419, -0.081)));
}
vec3 toRgb(vec3 c) {
  return clamp(vec3(c.x + 1.402 * c.z, c.x - 0.344 * c.y - 0.714 * c.z, c.x + 1.772 * c.y), 0.0, 1.0);
}
vec4 transition(vec2 p, float t) {
  vec2 grid = max(vec2(1.0), floor(resolution / 2.0));
  vec2 pixel = p * grid;
  vec2 block = floor(pixel / 8.0);
  vec2 macro = floor(block / 2.0);
  float damage = sin(t * 3.14159265);
  float tick = floor(time * 17.0);
  float bad = step(0.68, blockHash(macro + tick));
  float reveal = smoothstep(0.35, 0.64, t + 0.24 * (blockHash(macro) - 0.5));
  vec2 slip = vec2((blockHash(block + tick) - 0.5) * 48.0, 0.0) * bad * damage;
  vec2 samples = (pixel + slip) / grid;
  vec2 subsampled = (floor((pixel + slip) / 4.0) * 4.0 + 2.0) / grid;
  vec3 tone = toYcc(mix(readFrom(samples), readTo(samples), reveal).rgb);
  vec3 chroma = toYcc(mix(readFrom(subsampled), readTo(subsampled), reveal).rgb);
  vec3 band = vec3(tone.x, chroma.yz);
  vec3 levels = mix(vec3(96.0, 48.0, 48.0), vec3(7.0, 4.0, 4.0), damage);
  band = floor(band * levels + 0.5) / levels;
  float edge = 1.0 - step(1.0, min(mod(pixel.x, 8.0), mod(pixel.y, 8.0)));
  band.x += damage * ((blockHash(block) - 0.5) * 0.16 - edge * 0.09);
  band.yz += bad * damage * vec2(0.12, -0.1);
  return vec4(toRgb(band), 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Cannot allocate a transition shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Transition shader did not compile: ${log}`);
  }
  return shader;
}

class Program {
  private readonly program: WebGLProgram;
  private readonly locations = new Map<string, WebGLUniformLocation | null>();

  constructor(private readonly gl: WebGL2RenderingContext, body: string) {
    const program = gl.createProgram();
    if (!program) throw new Error("Cannot allocate a transition program.");
    this.program = program;
    let vs: WebGLShader | undefined;
    let fs: WebGLShader | undefined;
    try {
      vs = compile(gl, gl.VERTEX_SHADER, vertex);
      fs = compile(gl, gl.FRAGMENT_SHADER, fragment(body));
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(`Transition program did not link: ${gl.getProgramInfoLog(program)}`);
      }
    } catch (error) {
      gl.deleteProgram(program);
      throw error;
    } finally {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
    }
  }

  private uniform(name: string) {
    if (!this.locations.has(name)) this.locations.set(name, this.gl.getUniformLocation(this.program, name));
    return this.locations.get(name) ?? null;
  }

  draw(
    size: Size, textures: Samplers, progress: number, seconds: number,
    params: Readonly<Record<string, unknown>> = {}, integers: Readonly<Record<string, number>> = {},
  ) {
    const gl = this.gl;
    gl.useProgram(this.program);
    for (const [unit, name] of ["outgoing", "incoming", "staged"].entries()) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindSampler(unit, null);
      gl.bindTexture(gl.TEXTURE_2D, textures[unit] ?? null);
      gl.uniform1i(this.uniform(name), unit);
    }
    gl.uniform2f(this.uniform("resolution"), ...size);
    gl.uniform1f(this.uniform("progress"), progress);
    gl.uniform1f(this.uniform("time"), seconds);
    for (const [name, value] of Object.entries(params)) {
      if (typeof value === "number") gl.uniform1f(this.uniform(name), value);
      else if (Array.isArray(value) && value.length === 2) gl.uniform2f(this.uniform(name), value[0], value[1]);
      else throw new Error(`Unsupported transition uniform: ${name}`);
    }
    for (const [name, value] of Object.entries(integers)) gl.uniform1i(this.uniform(name), value);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.gl.deleteProgram(this.program);
  }
}

class Scratch {
  readonly texture: WebGLTexture;
  private readonly framebuffer: WebGLFramebuffer;

  constructor(private readonly gl: WebGL2RenderingContext, readonly size: Size) {
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
      throw new Error("Cannot allocate GPU working buffers.");
    }
    this.texture = texture;
    this.framebuffer = framebuffer;
    try {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, ...size);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.bind();
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error("GPU working framebuffer is incomplete.");
      }
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  bind() {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.framebuffer);
    this.gl.viewport(0, 0, ...this.size);
  }

  dispose() {
    this.gl.deleteFramebuffer(this.framebuffer);
    this.gl.deleteTexture(this.texture);
  }
}

export class GpuEffect {
  private readonly vao: WebGLVertexArrayObject;
  private readonly cleanup: (() => void)[] = [];
  private readonly final: Program;
  private readonly stage?: Program;
  private readonly buffers?: readonly [Scratch, Scratch];
  private readonly params?: Readonly<Record<string, unknown>>;
  private last?: Scratch;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly effect: AnimatedEffect, size: Size) {
    const vao = gl.createVertexArray();
    if (!vao) throw new Error("Cannot allocate a transition vertex array.");
    this.vao = vao;
    this.cleanup.push(() => gl.deleteVertexArray(vao));
    try {
      const preset = createPreset(effect);
      this.params = preset?.uniforms;
      this.final = this.program(preset?.frag ?? (effect === "pixelsort" ? pixelsort : effect === "datamosh" ? copy : jpeg));
      if (effect === "pixelsort" || effect === "datamosh") {
        this.stage = this.program(effect === "pixelsort" ? sortPass : datamosh);
        const ratio = Math.min(1, (effect === "pixelsort" ? 1024 : 768) / Math.max(...size));
        const width = Math.max(1, Math.round(size[0] * ratio));
        const height = Math.max(1, Math.round(size[1] * ratio));
        const working: Size = [effect === "pixelsort" ? Math.ceil(width / 32) * 32 : width, height];
        this.buffers = [this.scratch(working), this.scratch(working)];
      }
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private program(body: string) {
    const program = new Program(this.gl, body);
    this.cleanup.push(() => program.dispose());
    return program;
  }

  private scratch(size: Size) {
    const buffer = new Scratch(this.gl, size);
    this.cleanup.push(() => buffer.dispose());
    return buffer;
  }

  draw(size: Size, from: WebGLTexture, to: WebGLTexture, linear: number, seconds: number, bindOutput: () => void) {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(this.vao);
    const t = this.effect === "jpeg" ? linear : linear * linear * (3 - 2 * linear);

    if (this.stage && this.buffers) {
      const [a, b] = this.buffers;
      if (this.effect === "pixelsort" && !this.last) {
        // Bitonic compare/exchange sorts 32-texel horizontal runs once per jump.
        for (let span = 2; span <= 32; span *= 2) {
          for (let stride = span / 2; stride >= 1; stride /= 2) {
            const target: Scratch = this.last === a ? b : a;
            target.bind();
            this.stage.draw(target.size, [from, to, this.last?.texture ?? from], t, seconds, {},
              { span, stride, firstPass: this.last ? 0 : 1 });
            this.last = target;
          }
        }
      } else if (this.effect === "datamosh") {
        const target = this.last === a ? b : a;
        target.bind();
        this.stage.draw(target.size, [from, to, this.last?.texture ?? from], t, seconds);
        this.last = target;
      }
    }

    bindOutput();
    gl.viewport(0, 0, ...size);
    this.final.draw(size, [from, to, this.last?.texture], t, seconds, this.params);
  }

  dispose() {
    for (const dispose of this.cleanup.splice(0).reverse()) dispose();
  }
}
