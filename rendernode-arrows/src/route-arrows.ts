import { subclass } from "@arcgis/core/core/accessorSupport/decorators.js";
import type SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import { toRenderCoordinates } from "@arcgis/core/views/3d/webgl.js";
import type ManagedFBO from "@arcgis/core/views/3d/webgl/ManagedFBO.js";
import RenderNode from "@arcgis/core/views/3d/webgl/RenderNode.js";

const SPEED_METERS_PER_SECOND = 120;
const ARROW_LENGTH_METERS = 48;
const ARROW_COUNT = 13;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Cannot allocate arrow shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const error = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Arrow shader compilation failed: ${error}`);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, points: number) {
  const vertex = compile(gl, gl.VERTEX_SHADER, `#version 300 es
    uniform mat4 uView;
    uniform mat4 uProjection;
    uniform vec4 uRoute[${points}];
    uniform float uTravel;
    const vec2 shape[9] = vec2[9](
      vec2(-.5, -.11), vec2(.02, -.11), vec2(-.5, .11),
      vec2(-.5, .11), vec2(.02, -.11), vec2(.02, .11),
      vec2(.02, -.38), vec2(.5, 0.), vec2(.02, .38)
    );
    void main() {
      float length = uRoute[${points - 1}].w;
      float distance = mod(uTravel + float(gl_InstanceID) * length / float(${ARROW_COUNT}), length);
      for (int i = 1; i < ${points}; ++i) {
        vec4 from = uRoute[i - 1];
        vec4 to = uRoute[i];
        if (distance <= to.w) {
          vec3 center = mix(from.xyz, to.xyz, (distance - from.w) / (to.w - from.w));
          vec2 direction = normalize(to.xy - from.xy);
          vec2 side = vec2(-direction.y, direction.x);
          vec2 local = shape[gl_VertexID] * float(${ARROW_LENGTH_METERS});
          vec3 world = center + vec3(direction * local.x + side * local.y, 0.);
          gl_Position = uProjection * uView * vec4(world, 1.);
          return;
        }
      }
      gl_Position = vec4(2., 2., 0., 1.);
    }
  `);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, `#version 300 es
    precision mediump float;
    out vec4 color;
    void main() { color = vec4(0., .478, .761, 1.); }
  `);
  const program = gl.createProgram();
  if (!program) throw new Error("Cannot allocate arrow program.");
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const error = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Arrow program linking failed: ${error}`);
  }
  return {
    gl,
    program,
    vao: gl.createVertexArray(),
    route: gl.getUniformLocation(program, "uRoute[0]"),
    view: gl.getUniformLocation(program, "uView"),
    projection: gl.getUniformLocation(program, "uProjection"),
    travel: gl.getUniformLocation(program, "uTravel"),
  };
}

function prepareRoute(view: SceneView, vertices: number[][], spatialReference: SpatialReference) {
  const coordinates = new Float64Array(vertices.length * 3);
  if (!toRenderCoordinates(view, vertices.flat(), 0, spatialReference, coordinates, 0, vertices.length)) {
    throw new Error("The route must match the SceneView spatial reference.");
  }
  // Keep the first vertex as a double-precision origin and upload small offsets from it:
  // Web Mercator values near Zurich are ~6,000,000 m and would jitter as 32-bit floats.
  const origin = [coordinates[0], coordinates[1], coordinates[2]] as const;
  const stops = new Float32Array(vertices.length * 4);
  let distance = 0;
  for (let i = 0; i < vertices.length; i++) {
    const x = coordinates[i * 3] - origin[0];
    const y = coordinates[i * 3 + 1] - origin[1];
    const z = coordinates[i * 3 + 2] - origin[2];
    if (i > 0) {
      const step = Math.hypot(x - stops[(i - 1) * 4], y - stops[(i - 1) * 4 + 1]);
      if (step === 0) throw new Error("Successive route vertices must have distinct XY coordinates.");
      distance += step;
    }
    stops.set([x, y, z, distance], i * 4);
  }
  return { stops, distance, origin };
}

// Multiply view × translate(origin) in double precision, so only the small result goes to the GPU.
function viewFromOrigin(view: ArrayLike<number>, [x, y, z]: readonly [number, number, number]) {
  const matrix = new Float64Array(16);
  for (let i = 0; i < 16; i++) matrix[i] = view[i];
  for (let row = 0; row < 4; row++) {
    matrix[12 + row] = view[row] * x + view[4 + row] * y + view[8 + row] * z + view[12 + row];
  }
  return new Float32Array(matrix);
}

@subclass("catalog.RouteArrows")
export class RouteArrows extends RenderNode {
  private readonly route: ReturnType<typeof prepareRoute>;
  private state?: ReturnType<typeof createProgram>;
  private painted = false;

  constructor(
    view: SceneView, vertices: number[][], spatialReference: SpatialReference,
    private readonly clock: () => { seconds: number; playing: boolean },
    private readonly onFirstDraw: () => void,
  ) {
    super({ view, consumes: { required: ["composite-color"] }, produces: "composite-color" });
    this.route = prepareRoute(view, vertices, spatialReference);
  }

  // excerpt:start
  protected override render(): ManagedFBO {
    const gl = this.gl;
    this.resetWebGLState();
    const state = this.state ??= createProgram(gl, this.route.stops.length / 4);
    const target = this.bindRenderTarget();
    const { seconds, playing } = this.clock();

    try {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.useProgram(state.program);
      gl.bindVertexArray(state.vao);
      gl.uniform4fv(state.route, this.route.stops);
      gl.uniformMatrix4fv(state.view, false, viewFromOrigin(this.camera.viewMatrix, this.route.origin));
      gl.uniformMatrix4fv(state.projection, false, new Float32Array(this.camera.projectionMatrix));
      gl.uniform1f(state.travel, (seconds * SPEED_METERS_PER_SECOND) % this.route.distance);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 9, ARROW_COUNT);
    } finally {
      this.resetWebGLState();
    }

    if (!this.painted) {
      this.painted = true;
      this.onFirstDraw();
    }
    if (playing) this.requestRender();
    return target;
  }
  // excerpt:end

  override destroy() {
    if (this.state) {
      this.state.gl.deleteProgram(this.state.program);
      this.state.gl.deleteVertexArray(this.state.vao);
    }
  }
}
