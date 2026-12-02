import { subclass } from "@arcgis/core/core/accessorSupport/decorators.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import { renderCoordinateTransformAt } from "@arcgis/core/views/3d/webgl.js";
import type ManagedFBO from "@arcgis/core/views/3d/webgl/ManagedFBO.js";
import RenderNode from "@arcgis/core/views/3d/webgl/RenderNode.js";
import { stride, type ParticleStream, type PlumeStyle, type Triple } from "./emitter.ts";
import { createSmokeOrder, type SmokeSource } from "./smoke-order.ts";

const flameModes = { rising: 0, low: 1, gusts: 2 } as const;
export type FlameMode = keyof typeof flameModes;

export function pointEmitter(view: SceneView, source: Triple, stream: ParticleStream): SmokeSource {
  const origin = renderCoordinateTransformAt(view, [...source], SpatialReference.WGS84, new Float64Array(16));
  if (!origin) throw new Error("Cannot anchor the particle emitter in the SceneView.");
  return { ...stream, origin };
}

const vertex = `#version 300 es
  layout(location = 0) in vec3 offset;
  layout(location = 1) in vec4 style;
  uniform mat4 uProjection;
  uniform float uPixelScale;
  uniform vec2 uViewport;
  flat out highp vec3 particle;
  out vec2 sprite;
  void main() {
    vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
    vec4 clip = uProjection * vec4(offset, 1.);
    float pixels = clamp(style.x * uPixelScale / max(clip.w, 1.), 1., 110.);
    // Expand in clip space so positions and sizes are not snapped to the point-sprite pixel grid.
    vec2 quad = corner * 2. - 1.;
    if (style.w == 1.) quad.y += 1.;
    clip.xy += quad * (pixels / uViewport) * clip.w;
    gl_Position = clip;
    sprite = vec2(corner.x, 1. - corner.y);
    particle = style.yzw;
  }`;

const fragment = `#version 300 es
  precision mediump float;
  uniform vec3 uYoung;
  uniform vec3 uOld;
  uniform mediump int uFlameMode;
  uniform float uFlameMotion;
  uniform float uNight;
  flat in highp vec3 particle;
  in vec2 sprite;
  out vec4 color;
  highp float cellHeat(highp vec2 cell) {
    return fract(sin(dot(cell, vec2(41.47, 127.91))) * 10687.27);
  }
  float flameNoise(highp vec2 p) {
    highp vec2 cell = floor(p);
    vec2 f = smoothstep(0., 1., fract(p));
    return mix(mix(cellHeat(cell), cellHeat(cell + vec2(1., 0.)), f.x),
               mix(cellHeat(cell + vec2(0., 1.)), cellHeat(cell + vec2(1.)), f.x), f.y);
  }
  void main() {
    vec2 p = sprite * 2. - 1.;
    if (particle.z == 1.) {
      bool low = uFlameMode == ${flameModes.low};
      float h = (1. - sprite.y) / (low ? .65 : 1.);
      float x = p.x - h * (.05 + .10 * h);
      // Move the turbulent field upward while leaving the fuel bed in place.
      highp vec2 flow = vec2(x * 3.8, h * 5.3 - particle.x * 4.);
      float billow = flameNoise(flow);
      float detail = flameNoise(flow * vec2(1.9, 1.6) + vec2(4.5, 7.3));
      float motion = uFlameMotion * smoothstep(.10, .72, h);
      float eddy = motion * (.72 * billow + .28 * detail - .5) * (low ? .68 : 1.);
      if (uFlameMode == ${flameModes.gusts}) {
        float surge = flameNoise(vec2(x * .75, h * 2.7 - particle.x * 1.4));
        eddy += motion * (.84 * smoothstep(.4, .82, surge) - .24);
      }
      float field = 1. - abs(x) / mix(.62, .29, min(h, 1.)) - .59 * h + 1.30 * eddy;
      float tip = 1. - smoothstep(.66, .97, h - .3 * eddy);
      float alpha = smoothstep(-.06, .48, field) * smoothstep(.02, .16, h) * tip;
      float heat = smoothstep(.09, .88, field + .25 * eddy) * (1. - .76 * smoothstep(.23, .86, h));
      vec3 red = vec3(.89, .17, .024);
      vec3 amber = vec3(1., .51, .08);
      vec3 gold = vec3(1., .91, .47);
      vec3 hot = mix(mix(red, amber, smoothstep(.05, .72, heat)), gold, smoothstep(.52, 1., heat));
      color = vec4(hot, alpha * particle.y);
      return;
    }
    float r = length(p);
    float softEdge = 1. - smoothstep(.20, .98, r);
    float lighting = .86 + .24 * (1. - sprite.y);
    vec3 tint = mix(uYoung, uOld, smoothstep(0., .62, particle.x));
    if (particle.z == 2.) {
      float angle = atan(p.y, p.x + 1.e-5);
      float rim = .92 + .035 * sin(5. * angle + 4. * particle.x);
      softEdge = 1. - smoothstep(.16, rim, r);
      tint = mix(vec3(.30, .28, .26), vec3(.46, .45, .43), smoothstep(.04, .8, particle.x));
    }
    color = vec4(tint * lighting * mix(1., .32, uNight), softEdge * particle.y);
  }`;

function makeState(gl: WebGL2RenderingContext, bytes: number) {
  const program = gl.createProgram();
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  const shaders: WebGLShader[] = [];
  try {
    if (!program || !vao || !buffer) throw new Error("Could not allocate plume WebGL resources.");
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Could not allocate a plume shader.");
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`Plume shader compilation failed: ${gl.getShaderInfoLog(shader)}`);
      }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Plume program failed to link: ${gl.getProgramInfoLog(program)}`);
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride * 4, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride * 4, 12);
    gl.vertexAttribDivisor(0, 1);
    gl.vertexAttribDivisor(1, 1);
    return {
      gl, program, buffer, vao,
      projection: gl.getUniformLocation(program, "uProjection"),
      pixelScale: gl.getUniformLocation(program, "uPixelScale"),
      viewport: gl.getUniformLocation(program, "uViewport"),
      young: gl.getUniformLocation(program, "uYoung"),
      old: gl.getUniformLocation(program, "uOld"),
      flameMode: gl.getUniformLocation(program, "uFlameMode"),
      flameMotion: gl.getUniformLocation(program, "uFlameMotion"),
      night: gl.getUniformLocation(program, "uNight"),
    };
  } catch (error) {
    gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    gl.deleteProgram(program);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

@subclass("catalog.ParticlePlume")
export class PlumeNode extends RenderNode {
  private readonly smoke: ReturnType<typeof createSmokeOrder>;
  private readonly projection = new Float32Array(16);
  private state?: ReturnType<typeof makeState>;
  private painted = false;
  private failed = false;

  constructor(
    view: SceneView,
    sources: readonly SmokeSource[],
    private readonly color: PlumeStyle["color"],
    private readonly clock: () => { seconds: number; playing: boolean; flameMode: FlameMode; flameMotion: number; night: boolean },
    private readonly onReady: () => void,
    private readonly onError: (error: unknown) => void,
  ) {
    super({ view, consumes: { required: ["composite-color"] }, produces: "composite-color" });
    this.smoke = createSmokeOrder(sources);
  }

  protected override render(): ManagedFBO {
    const gl = this.gl;
    this.resetWebGLState();
    const target = this.bindRenderTarget();
    if (this.failed) return target;
    const { seconds, playing, flameMode, flameMotion, night } = this.clock();
    try {
      if (!target.getAttachment(gl.DEPTH_STENCIL_ATTACHMENT)) {
        throw new Error("The plume render pass requires SceneView's terrain depth buffer.");
      }
      const { vertices, collect } = this.smoke;
      const state = this.state ??= makeState(gl, vertices.byteLength);
      const camera = this.camera;
      const count = collect(seconds, camera.viewMatrix);
      this.projection.set(camera.projectionMatrix);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(state.program);
      gl.bindVertexArray(state.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, state.buffer);
      gl.uniformMatrix4fv(state.projection, false, this.projection);
      gl.uniform1f(state.pixelScale, camera.viewport[3] * this.projection[5] / 2);
      gl.uniform2f(state.viewport, camera.viewport[2], camera.viewport[3]);
      gl.uniform1i(state.flameMode, flameModes[flameMode]);
      gl.uniform1f(state.flameMotion, flameMotion);
      gl.uniform1f(state.night, Number(night));
      if (count) {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices, 0, count * stride);
        gl.uniform3f(state.young, ...this.color[0]);
        gl.uniform3f(state.old, ...this.color[1]);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      }
      if (!this.painted) {
        this.painted = true;
        this.onReady();
      }
      if (playing) this.requestRender();
    } catch (error) {
      this.failed = true;
      this.onError(error);
    } finally {
      this.resetWebGLState();
    }
    return target;
  }

  override destroy() {
    const state = this.state;
    if (!state) return;
    state.gl.deleteProgram(state.program);
    state.gl.deleteVertexArray(state.vao);
    state.gl.deleteBuffer(state.buffer);
    this.state = undefined;
  }
}
