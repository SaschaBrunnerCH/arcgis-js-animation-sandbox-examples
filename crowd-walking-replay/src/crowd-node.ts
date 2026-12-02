import { subclass } from "@arcgis/core/core/accessorSupport/decorators.js";
import type Point from "@arcgis/core/geometry/Point.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import type ManagedFBO from "@arcgis/core/views/3d/webgl/ManagedFBO.js";
import RenderNode from "@arcgis/core/views/3d/webgl/RenderNode.js";
import { renderCoordinateTransformAt } from "@arcgis/core/views/3d/webgl.js";
import { pose, roundedBlock, walkAmount } from "./rig.ts";
import { groupColors, tracks, type Observation } from "./tracks.ts";

type Placement = Observation & { z: number };

const stride = 11;
const partsPerPerson = pose(0, 0, 0, groupColors[0]).length;
const vertex = `#version 300 es
  layout(location = 0) in vec3 position;
  layout(location = 1) in vec3 normal;
  layout(location = 2) in vec3 center;
  layout(location = 3) in vec3 size;
  layout(location = 4) in vec2 angles;
  layout(location = 5) in vec3 color;
  uniform mat4 uMatrix;
  out vec3 shade;
  vec3 roll(vec3 p) {
    float c = cos(angles.x), s = sin(angles.x);
    return vec3(p.x, c*p.y-s*p.z, s*p.y+c*p.z);
  }
  vec3 turn(vec3 p) {
    float c = cos(angles.y), s = sin(angles.y);
    return vec3(c*p.x+s*p.y, -s*p.x+c*p.y, p.z);
  }
  void main() {
    gl_Position = uMatrix * vec4(center + turn(roll(size * position)), 1.0);
    vec3 n = normalize(turn(roll(normal / size)));
    float light = .58 + .42 * max(0., dot(n, normalize(vec3(-.4, -.6, 1.))));
    shade = color * light;
  }`;
const fragment = `#version 300 es
  precision highp float;
  in vec3 shade;
  out vec4 outputColor;
  void main() { outputColor = vec4(shade, 1.0); }`;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Could not allocate a character shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  const message = gl.getShaderInfoLog(shader);
  gl.deleteShader(shader);
  throw new Error(`Character shader did not compile: ${message}`);
}

function init(gl: WebGL2RenderingContext, bytes: number) {
  const program = gl.createProgram();
  const vao = gl.createVertexArray();
  const shape = gl.createBuffer();
  const people = gl.createBuffer();
  const shaders: WebGLShader[] = [];
  try {
    if (!program || !vao || !shape || !people) throw new Error("Could not allocate the character renderer.");
    shaders.push(compile(gl, gl.VERTEX_SHADER, vertex));
    shaders.push(compile(gl, gl.FRAGMENT_SHADER, fragment));
    for (const shader of shaders) gl.attachShader(program, shader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Character shader did not link: ${gl.getProgramInfoLog(program)}`);
    const geometry = roundedBlock();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, shape);
    gl.bufferData(gl.ARRAY_BUFFER, geometry, gl.STATIC_DRAW);
    for (let i = 0; i < 2; i++) {
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, 12 * i);
      gl.enableVertexAttribArray(i);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, people);
    gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
    let offset = 0;
    [3, 3, 2, 3].forEach((size, i) => {
      const location = i + 2;
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 4 * stride, offset);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribDivisor(location, 1);
      offset += size * 4;
    });
    return { gl, program, vao, shape, people, size: geometry.length / 6, matrix: gl.getUniformLocation(program, "uMatrix") };
  } catch (error) {
    gl.deleteProgram(program);
    gl.deleteVertexArray(vao);
    gl.deleteBuffer(shape);
    gl.deleteBuffer(people);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

function multiply(out: Float32Array | Float64Array, a: ArrayLike<number>, b: ArrayLike<number>) {
  for (let col = 0; col < 16; col += 4) {
    for (let row = 0; row < 4; row++) {
      out[col + row] = a[row] * b[col] + a[row + 4] * b[col + 1] + a[row + 8] * b[col + 2] + a[row + 12] * b[col + 3];
    }
  }
}

const channel = (rgb: number, shift: number) => ((rgb >> shift) & 255) / 255;

@subclass("catalog.CrowdNode")
export class CrowdNode extends RenderNode {
  private readonly origin: ArrayLike<number>;
  private readonly viewFromPlaza = new Float64Array(16);
  private readonly clipFromPlaza = new Float32Array(16);
  private readonly parts = new Float32Array(tracks.length * partsPerPerson * stride);
  private state?: ReturnType<typeof init>;
  private changed = true;
  private failed = false;
  private seconds = 0;
  private locations: Placement[] = [];

  constructor(view: SceneView, private readonly anchor: Point & { z: number }, private readonly onError: (error: unknown) => void) {
    super({ view, consumes: { required: ["composite-color"] }, produces: "composite-color" });
    const origin = renderCoordinateTransformAt(view, [anchor.x, anchor.y, anchor.z], anchor.spatialReference, new Float64Array(16));
    if (!origin) throw new Error("Cannot anchor the character renderer in the plaza.");
    this.origin = origin;
  }

  showAt(seconds: number, locations: Placement[]) {
    this.seconds = seconds;
    this.locations = locations;
    this.changed = true;
    this.requestRender();
  }

  private sample() {
    let offset = 0;
    for (const [index, { x, y, z, heading, distance }] of this.locations.entries()) {
      const track = tracks[index];
      const moving = walkAmount(track, this.seconds);
      const yaw = heading * Math.PI / 180;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      for (const part of pose(distance, moving, this.seconds + index * .43, groupColors[track.group])) {
        const [px, py, pz] = part.center;
        const rgb = Number.parseInt(part.color.slice(1), 16);
        this.parts.set([
          x + px * c + py * s, y - px * s + py * c, z - this.anchor.z + pz,
          ...part.size, part.tilt, yaw, channel(rgb, 16), channel(rgb, 8), channel(rgb, 0),
        ], offset);
        offset += stride;
      }
    }
  }

  protected override render(): ManagedFBO {
    const gl = this.gl;
    this.resetWebGLState();
    const target = this.bindRenderTarget();
    if (this.failed || !this.locations.length) return target;
    try {
      if (!target.getAttachment(gl.DEPTH_STENCIL_ATTACHMENT)) throw new Error("The crowd renderer needs scene depth.");
      const state = this.state ??= init(gl, this.parts.byteLength);
      multiply(this.viewFromPlaza, this.camera.viewMatrix, this.origin);
      multiply(this.clipFromPlaza, this.camera.projectionMatrix, this.viewFromPlaza);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.useProgram(state.program);
      gl.bindVertexArray(state.vao);
      gl.uniformMatrix4fv(state.matrix, false, this.clipFromPlaza);
      const instances = this.locations.length * partsPerPerson;
      if (this.changed) {
        this.sample();
        gl.bindBuffer(gl.ARRAY_BUFFER, state.people);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.parts, 0, instances * stride);
        this.changed = false;
      }
      gl.drawArraysInstanced(gl.TRIANGLES, 0, state.size, instances);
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
    if (state) {
      state.gl.deleteProgram(state.program);
      state.gl.deleteBuffer(state.shape);
      state.gl.deleteBuffer(state.people);
      state.gl.deleteVertexArray(state.vao);
    }
    super.destroy();
  }
}
