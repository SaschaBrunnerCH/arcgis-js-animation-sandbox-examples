import assert from "node:assert/strict";
import test from "node:test";
import { buildSurface, meshBuffers } from "../src/surface.ts";

const grid = { width: 3, height: 2, affine: [5, 0, 100, 0, -5, 200] };

test("the surface shares edges, keeps upward winding, and omits below-threshold cells", () => {
  const surface = buildSurface(grid, [[1, 0.5], [2, 1.5], [4, 0.09]], (x) => x);
  assert.equal(surface.position.length / 3, 6);
  assert.equal(surface.faces.length / 3, 4);
  assert.deepEqual([...surface.position.slice(0, 6)], [105, 200, 107, 110, 200, 112]);
  assert.deepEqual([...surface.thickness.slice(0, 2)], [0.5, 1]);
  const uses = [...surface.faces].filter((vertex) => vertex === 1).length;
  assert.ok(uses > 2, "adjacent cells reuse their shared edge");

  for (let i = 0; i < surface.faces.length; i += 3) {
    const [a, b, c] = [...surface.faces.slice(i, i + 3)].map((v) => v * 3);
    const p = surface.position;
    assert.ok((p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]) > 0);
  }
  assert.ok([...surface.position.filter((_, i) => i % 3 === 1)].every((y) => y >= 195));
});

test("changing relief raises only Z and does not compound previous exaggeration", () => {
  const surface = buildSurface(grid, [[1, 0.5], [2, 1.5]], (x) => x);
  const first = meshBuffers(surface, 1, false).position;
  const highest = meshBuffers(surface, 32, false).position;
  assert.deepEqual([...first.slice(0, 6)], [105, 200, 107.5, 110, 200, 113]);
  assert.deepEqual([...highest.slice(0, 6)], [105, 200, 123, 110, 200, 144]);
  assert.deepEqual(meshBuffers(surface, 1, false).position, first);
});

function assertClosed(faces: Uint32Array) {
  const edges = new Map<string, number[]>();
  for (let i = 0; i < faces.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = faces[i + j];
      const b = faces[i + (j + 1) % 3];
      const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
      const directions = edges.get(key) ?? [];
      directions.push(Math.sign(b - a));
      edges.set(key, directions);
    }
  }
  for (const directions of edges.values()) {
    assert.equal(directions.length, 2);
    assert.equal(directions[0] + directions[1], 0);
  }
}

test("the solid adds an anchored base and walls around the footprint and its holes", () => {
  const surface = buildSurface({ ...grid, height: 3 },
    [0, 1, 2, 3, 5, 6, 7, 8].map((index) => [index, 0.5]), (x) => x);
  const solid = meshBuffers(surface, 8, true);
  assert.equal(solid.faces.length / 3, 16 * 2 + (12 + 4) * 2);
  assert.deepEqual(solid.position.slice(surface.position.length), surface.position);
  assert.deepEqual(solid.position.slice(0, surface.position.length), meshBuffers(surface, 8, false).position);
  assertClosed(solid.faces);
});

test("diagonally touching cells have independent closed walls", () => {
  for (const cells of [[[0, 0.5], [4, 0.75]], [[1, 0.5], [3, 0.75]]]) {
    const solid = meshBuffers(buildSurface(grid, cells, () => 10), 8, true);
    assert.equal(solid.position.length / 3, 16);
    assertClosed(solid.faces);
  }
});

test("missing ground is rejected instead of placing a mesh at zero elevation", () => {
  assert.throws(() => buildSurface(grid, [[0, 0.5]], () => NaN), /Missing LV95 ground elevation/);
});
