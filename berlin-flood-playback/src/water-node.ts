import { subclass } from "@arcgis/core/core/accessorSupport/decorators.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import type ManagedFBO from "@arcgis/core/views/3d/webgl/ManagedFBO.js";
import RenderNode from "@arcgis/core/views/3d/webgl/RenderNode.js";
import type { Grid } from "./grid.ts";
import { DEPTH_SCALE, WET_METERS } from "./playback.ts";

const vertex = `#version 300 es
  layout(location = 0) in vec3 terrain;
  layout(location = 1) in float depth;
  uniform mat4 viewFromLocal;
  uniform mat4 projection;
  out float waterDepth;
  void main() {
    gl_Position = projection * viewFromLocal * vec4(terrain.xy, terrain.z + depth, 1.);
    waterDepth = depth;
  }`;

const glColor = (rgb: readonly number[]) => `vec3(${rgb.map((v) => `${v}.0`).join(", ")}) / 255.0`;
const fragment = `#version 300 es
  precision highp float;
  in float waterDepth;
  out vec4 color;
  void main() {
    if (waterDepth <= ${WET_METERS}) discard;
    ${DEPTH_SCALE.slice(1).map((next, index) => {
      const prev = DEPTH_SCALE[index];
      return `if (waterDepth <= ${next.meters}) {
        float progress = (waterDepth - ${prev.meters}) / (${next.meters} - ${prev.meters});
        color = vec4(mix(${glColor(prev.rgb)}, ${glColor(next.rgb)}, progress), 1.);
        return;
      }`;
    }).join("\n")}
    color = vec4(${glColor(DEPTH_SCALE[DEPTH_SCALE.length - 1].rgb)}, 1.);
  }`;

function checkDraw(gl: WebGL2RenderingContext) {
  const error = gl.getError();
  if (error !== gl.NO_ERROR) throw new Error(`Flood water pass failed (WebGL 0x${error.toString(16)}).`);
}

function createResources(gl: WebGL2RenderingContext, grid: Grid, depths: Float32Array) {
  const program = gl.createProgram();
  const vao = gl.createVertexArray();
  const xyz = gl.createBuffer();
  const depth = gl.createBuffer();
  const elements = gl.createBuffer();
  const shaders: WebGLShader[] = [];
  try {
    if (!program || !vao || !xyz || !depth || !elements) throw new Error("Could not allocate the water mesh.");
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Could not allocate a water shader.");
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "Water shader compilation failed.");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Water shader linking failed.");

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, xyz);
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(grid.positions), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, depth);
    gl.bufferData(gl.ARRAY_BUFFER, depths, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, grid.indices, gl.STATIC_DRAW);
    return {
      program, vao, xyz, depth, elements,
      local: gl.getUniformLocation(program, "viewFromLocal"),
      projection: gl.getUniformLocation(program, "projection"),
    };
  } catch (error) {
    gl.deleteProgram(program);
    gl.deleteVertexArray(vao);
    gl.deleteBuffer(xyz);
    gl.deleteBuffer(depth);
    gl.deleteBuffer(elements);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

@subclass("examples.BerlinWater")
export class WaterNode extends RenderNode {
  private readonly viewFromLocal = new Float32Array(16);
  private readonly projection = new Float32Array(16);
  private resources?: ReturnType<typeof createResources>;
  private dirty = false;
  private painted = false;
  private failed = false;

  constructor(
    view: SceneView,
    private readonly renderFromLocal: Float64Array,
    private readonly grid: Grid,
    private readonly depths: Float32Array,
    private readonly onReady: () => void,
    private readonly onError: (error: unknown) => void,
  ) {
    super({ view, consumes: { required: ["composite-color"] }, produces: "composite-color" });
  }

  depthChanged() {
    this.dirty = true;
    this.requestRender();
  }

  protected override render(inputs: ManagedFBO[]): ManagedFBO | undefined {
    const input = inputs.find((fbo) => fbo.name === "composite-color");
    if (this.failed) return input;
    const gl = this.gl;
    try {
      this.resetWebGLState();
      const target = this.bindRenderTarget();
      if (!target.getAttachment(gl.DEPTH_STENCIL_ATTACHMENT)) throw new Error("No SceneView depth buffer for flood water.");
      const resources = this.resources ??= createResources(gl, this.grid, this.depths);
      const view = this.camera.viewMatrix;
      const local = this.renderFromLocal;
      // Compose in double precision before sending the camera-relative transform to WebGL.
      for (let column = 0; column < 16; column += 4) {
        for (let row = 0; row < 4; row++) {
          this.viewFromLocal[column + row] = view[row] * local[column] + view[4 + row] * local[column + 1]
            + view[8 + row] * local[column + 2] + view[12 + row] * local[column + 3];
        }
      }
      this.projection.set(this.camera.projectionMatrix);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.useProgram(resources.program);
      gl.bindVertexArray(resources.vao);
      if (this.dirty) {
        gl.bindBuffer(gl.ARRAY_BUFFER, resources.depth);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.depths);
        this.dirty = false;
      }
      gl.uniformMatrix4fv(resources.local, false, this.viewFromLocal);
      gl.uniformMatrix4fv(resources.projection, false, this.projection);
      gl.drawElements(gl.TRIANGLES, this.grid.indices.length, gl.UNSIGNED_SHORT, 0);
      checkDraw(gl);
      if (!this.painted) {
        this.painted = true;
        this.onReady();
      }
      return target;
    } catch (error) {
      this.failed = true;
      this.onError(error);
      return input;
    } finally {
      // The SDK tracks its own VAOs; resetting with ours bound would clear its element buffer.
      gl.bindVertexArray(null);
      this.resetWebGLState();
    }
  }

  override destroy() {
    const resources = this.resources;
    if (!resources) return;
    const gl = this.gl;
    gl.deleteProgram(resources.program);
    gl.deleteVertexArray(resources.vao);
    gl.deleteBuffer(resources.xyz);
    gl.deleteBuffer(resources.depth);
    gl.deleteBuffer(resources.elements);
    this.resources = undefined;
  }
}
