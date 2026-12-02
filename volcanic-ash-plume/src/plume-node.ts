import { subclass } from "@arcgis/core/core/accessorSupport/decorators.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import { renderCoordinateTransformAt } from "@arcgis/core/views/3d/webgl.js";
import type ManagedFBO from "@arcgis/core/views/3d/webgl/ManagedFBO.js";
import RenderNode from "@arcgis/core/views/3d/webgl/RenderNode.js";
import { createEmitter, type PlumeStyle, type Triple } from "./emitter.ts";
import { createParticleOrder, sortedStride, type ParticleSource } from "./particle-order.ts";

const profiles = { ash: 0, flare: 1, rock: 2 } as const;
const rockEnvelope = "1.5";
type Profile = keyof typeof profiles;

export interface ParticleBatch extends ParticleSource {
  color: PlumeStyle["color"];
  profile: Profile;
}

export function pointEmitter(view: SceneView, source: Triple, style: PlumeStyle, profile: Profile, seed = 0): ParticleBatch {
  const origin = renderCoordinateTransformAt(view, [...source], SpatialReference.WGS84, new Float64Array(16));
  if (!origin) throw new Error("Cannot anchor the particle emitter in the SceneView.");
  return { ...createEmitter(style, seed), origin, color: style.color, profile };
}

const vertex = (sources: number) => `#version 300 es
  layout(location = 0) in vec3 offset;
  layout(location = 1) in vec4 style;
  layout(location = 2) in float sourceIndex;
  uniform mat4 uProjection;
  uniform float uPixelScale;
  uniform vec3 uYoung[${sources}];
  uniform vec3 uOld[${sources}];
  uniform int uProfiles[${sources}];
  flat out mediump int profile;
  flat out mediump vec3 tint;
  out vec2 particle;
  out float seed;
  void main() {
    int source = int(sourceIndex);
    profile = uProfiles[source];
    tint = mix(uYoung[source], uOld[source], smoothstep(0., .62, style.y));
    gl_Position = uProjection * vec4(offset, 1.);
    float pixels = clamp(style.x * uPixelScale / max(gl_Position.w, 1.), 1., 110.);
    gl_PointSize = profile == ${profiles.rock} ? pixels * ${rockEnvelope} : pixels;
    particle = style.yz;
    seed = style.w;
  }`;

const fragment = `#version 300 es
  precision mediump float;
  uniform float uNight;
  flat in mediump int profile;
  flat in mediump vec3 tint;
  in vec2 particle;
  in float seed;
  out vec4 color;
  void main() {
    vec2 p = gl_PointCoord * 2. - 1.;
    float r = length(p);
    if (profile == ${profiles.ash}) {
      float phase = seed * 6.283185;
      float angle = atan(p.y, p.x + 1.e-5);
      float rim = .79 + .10 * sin(5. * angle + phase) + .055 * sin(9. * angle - phase);
      float billows = sin(p.x * 10. + p.y * 7. + phase) * sin(p.y * 13. - p.x * 6. - phase);
      float grain = sin(p.x * 31. - p.y * 22. + phase) * cos(p.y * 29. + phase);
      float alpha = (1. - smoothstep(rim - .29, rim, r)) * (.87 + .11 * billows + .02 * grain);
      float lighting = .86 + .24 * (1. - gl_PointCoord.y) + .14 * billows + .035 * grain;
      float underlight = (1. - smoothstep(0., .38, particle.x)) * (.7 + .3 * gl_PointCoord.y);
      vec3 nightAsh = tint * .22 + vec3(.24, .056, .019) * underlight;
      color = vec4(mix(tint, nightAsh, uNight) * lighting, alpha * particle.y);
    } else if (profile == ${profiles.flare}) {
      float taper = mix(1.10, 1.75, smoothstep(-.7, .8, -p.y));
      r = length(vec2(p.x * taper, p.y));
      float core = 1. - smoothstep(.12, .48, r);
      float halo = uNight * .18 * (1. - smoothstep(.42, 1., length(p)));
      color = vec4(mix(tint, vec3(1., .82, .42), core),
                   min(1., (1. - smoothstep(.28, .96, r)) + halo) * particle.y);
    } else {
      float spin = 6.283185 * seed + particle.x * mix(-5., 8., seed);
      float c = cos(spin);
      float s = sin(spin);
      vec2 q = mat2(c, -s, s, c) * (p * ${rockEnvelope});
      q.x *= mix(1.05, 1.62, seed);
      float angle = atan(q.y, q.x + 1.e-5);
      float polygon = length(q) * cos(mod(angle, 1.256637) - .628319);
      float rim = .65 + .09 * cos(3. * angle + seed * 9.) + .045 * sin(7. * angle);
      float edge = max(fwidth(polygon - rim), .025);
      float silhouette = 1. - smoothstep(-edge, edge, polygon - rim);
      float facet = step(0., q.x + .48 * q.y) - .62 * step(.16, q.y - .38 * q.x);
      float mineral = sin(27. * q.x + seed * 17.) * cos(23. * q.y - 7. * q.x);
      vec3 crust = tint * (.72 + .52 * facet + .14 * mineral) * mix(1., .35, uNight);
      float seam = abs(q.y + .36 * q.x + .11 * sin(8. * q.x + seed * 8.));
      float cracks = (1. - smoothstep(.025, .11, seam)) * smoothstep(-.58, -.29, q.x);
      float cooling = smoothstep(.32, .88, particle.x);
      float heat = 1. - smoothstep(.24, .93, particle.x);
      float crustCover = smoothstep(.08, .85, cooling * (1. + .20 * mineral + .22 * facet));
      float molten = max(1. - crustCover, cracks * heat);
      float core = 1. - smoothstep(.08, 1., polygon / rim);
      float whiteHeat = clamp(.63 + .47 * core + .09 * facet + .05 * mineral, 0., 1.) * heat;
      vec3 lava = mix(vec3(1., .18, .018), vec3(1., .98, .78), whiteHeat);
      float body = silhouette * particle.y;
      float glow = (1. - silhouette) * particle.y * heat * heat * mix(.24, .40, uNight)
        * (1. - smoothstep(0., .62, polygon - rim));
      vec3 surface = mix(crust, lava, molten) * body + vec3(1., .53, .10) * glow;
      color = vec4(surface / max(body + glow, .001), body + glow);
    }
  }`;

function makeState(gl: WebGL2RenderingContext, bytes: number, batches: readonly ParticleBatch[]) {
  const program = gl.createProgram();
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  const shaders: WebGLShader[] = [];
  try {
    if (!program || !vao || !buffer) throw new Error("Could not allocate plume WebGL resources.");
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex(batches.length)], [gl.FRAGMENT_SHADER, fragment]] as const) {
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
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, sortedStride * 4, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, sortedStride * 4, 12);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, sortedStride * 4, 28);
    gl.useProgram(program);
    gl.uniform3fv(gl.getUniformLocation(program, "uYoung[0]"), batches.flatMap(({ color }) => color[0]));
    gl.uniform3fv(gl.getUniformLocation(program, "uOld[0]"), batches.flatMap(({ color }) => color[1]));
    gl.uniform1iv(gl.getUniformLocation(program, "uProfiles[0]"), batches.map(({ profile }) => profiles[profile]));
    return {
      gl, program, buffer, vao,
      projection: gl.getUniformLocation(program, "uProjection"),
      pixelScale: gl.getUniformLocation(program, "uPixelScale"),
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
  private readonly particles: ReturnType<typeof createParticleOrder>;
  private readonly projection = new Float32Array(16);
  private state?: ReturnType<typeof makeState>;
  private painted = false;
  private failed = false;

  constructor(
    view: SceneView,
    private readonly batches: readonly ParticleBatch[],
    private readonly clock: () => { seconds: number; playing: boolean; night: boolean },
    private readonly onReady: () => void,
    private readonly onError: (error: unknown) => void,
  ) {
    super({ view, consumes: { required: ["composite-color"] }, produces: "composite-color" });
    this.particles = createParticleOrder(batches);
  }

  protected override render(): ManagedFBO {
    const gl = this.gl;
    this.resetWebGLState();
    const target = this.bindRenderTarget();
    if (this.failed) return target;
    const { seconds, playing, night } = this.clock();
    try {
      if (!target.getAttachment(gl.DEPTH_STENCIL_ATTACHMENT)) {
        throw new Error("The plume render pass requires SceneView's terrain depth buffer.");
      }
      const { vertices, collect } = this.particles;
      const state = this.state ??= makeState(gl, vertices.byteLength, this.batches);
      const camera = this.camera;
      const count = collect(seconds, camera.viewMatrix);
      this.projection.set(camera.projectionMatrix);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(state.program);
      gl.bindVertexArray(state.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, state.buffer);
      gl.uniformMatrix4fv(state.projection, false, this.projection);
      gl.uniform1f(state.pixelScale, camera.viewport[3] * this.projection[5] / 2);
      gl.uniform1f(state.night, Number(night));
      if (count) {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices, 0, count * sortedStride);
        gl.drawArrays(gl.POINTS, 0, count);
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
