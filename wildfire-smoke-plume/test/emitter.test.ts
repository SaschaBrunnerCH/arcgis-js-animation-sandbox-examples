import assert from "node:assert/strict";
import { test } from "node:test";
import { capacity, createEmitter, createFlame, driftAtBearing, stride } from "../src/emitter.ts";
import { preset, sampleFireSegment } from "../src/preset.ts";
import { createSmokeOrder } from "../src/smoke-order.ts";

const { rise, speed } = preset.sources[0];
const style = { ...preset.style, rise, drift: driftAtBearing(80, speed) };

test("the source begins empty, emits an ascending particle, and expires it", () => {
  const emitter = createEmitter({ ...style, interval: 1, lifetime: 0.9 });
  assert.equal(emitter.sample(0), 0);
  assert.equal(emitter.sample(0.2), 1);
  const [, , earlyZ, earlySize] = emitter.vertices;
  assert.ok(earlyZ > 0);
  assert.equal(emitter.sample(0.7), 1);
  const [, , laterZ, laterSize] = emitter.vertices;
  assert.ok(laterZ > earlyZ && laterSize > earlySize);
  assert.equal(emitter.sample(0.95), 0);
  assert.equal(emitter.sample(1.2), 1);
});

test("sampling is deterministic after reset and capacity stays fixed", () => {
  const emitter = createEmitter(style);
  const count = emitter.sample(10.03);
  assert.ok(count > 0 && count <= capacity);
  const samples = emitter.vertices.slice(0, count * stride);
  assert.ok(samples.every(Number.isFinite));
  assert.ok(emitter.sample(100_000) <= capacity);
  assert.equal(emitter.sample(0), 0);
  assert.equal(emitter.sample(10.03), count);
  assert.deepEqual(emitter.vertices.slice(0, count * stride), samples);
  assert.throws(() => createEmitter({ ...style, lifetime: capacity * 2 }), /fixed particle buffer/);
});

test("sites using the same style do not emit identical copies", () => {
  const left = createEmitter(style, 0);
  const right = createEmitter(style, 4_001);
  const count = left.sample(1.2);
  assert.equal(right.sample(1.2), count);
  assert.notDeepEqual(left.vertices.slice(0, count * stride), right.vertices.slice(0, count * stride));
});

test("compass changes redirect live particles without changing age or rise", () => {
  const settings = { ...style, drift: driftAtBearing(0, speed), spread: 0 };
  const { vertices, sample } = createEmitter(settings);
  const count = sample(1);
  assert.ok(count > 0);
  const [east, north, up, size, age, opacity] = vertices;
  assert.equal(east, 0);
  assert.equal(north, speed);

  settings.drift = driftAtBearing(270, speed);
  assert.equal(sample(1), count);
  assert.equal(vertices[0], -speed);
  assert.ok(Math.abs(vertices[1]) < 1e-8);
  assert.deepEqual([...vertices.slice(2, 6)], [up, size, age, opacity]);
});

test("calm wind removes drift without removing rise or spread", () => {
  const settings = { ...style, drift: driftAtBearing(90, 0) };
  const { vertices, sample } = createEmitter(settings);
  assert.ok(sample(1) > 0);
  const [east, north, up] = vertices;
  assert.ok(Math.hypot(east, north) > 0 && up > 0);
  settings.drift = driftAtBearing(90, 2 * speed);
  sample(1);
  assert.ok(Math.abs(vertices[0] - east - 2 * speed) < 0.0001);
  assert.equal(vertices[1], north);
  assert.equal(vertices[2], up);
});

test("overlapping flame and smoke sources interleave by particle depth and reverse as the camera turns", () => {
  const matrix = (z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1];
  const source = (z: number, ages: readonly [number, number], flame: number) => ({
    origin: new Float64Array(matrix(z)),
    vertices: new Float32Array([0, 0, -30, 2, ages[0], 1, flame, 0, 0, 15, 2, ages[1], 1, flame]),
    sample: (seconds: number) => seconds > 0 ? 2 : 0,
  });
  const { collect, vertices } = createSmokeOrder([source(-6_000_000, [1, 2], 0), source(-5_999_990, [3, 4], 1)]);
  const field = (column: number) => Array.from({ length: 4 }, (_, row) => vertices[row * stride + column]);

  assert.equal(collect(1, matrix(5_999_000)), 4);
  assert.deepEqual(field(4), [1, 3, 2, 4]);
  assert.deepEqual(field(6), [0, 1, 0, 1]);
  const opposite = matrix(-6_001_000);
  opposite[0] = opposite[10] = -1;
  assert.equal(collect(1, opposite), 4);
  assert.deepEqual(field(4), [4, 2, 3, 1]);
  assert.equal(collect(0, opposite), 0);
});

test("fire-line anchors preserve a bend without bridging separate stretches", () => {
  const first = [[0, 0], [0.001, 0], [0.001, 0.001]] as const;
  const second = [[0, 0.003], [0, 0.004]] as const;
  const points = [first, second].flatMap(sampleFireSegment);
  assert.deepEqual(points[0], first[0]);
  assert.deepEqual(points.at(-1), second[1]);
  assert.ok(points.includes(first[1]));
  assert.ok(points.some(([lon, lat]) => lon > 0 && lon < 0.001 && lat === 0));
  assert.ok(points.some(([, lat]) => lat > 0 && lat < 0.001));
  assert.ok(points.some(([, lat]) => lat > 0.003 && lat < 0.004));
  assert.ok(points.every(([, lat]) => lat <= 0.001 || lat >= 0.003));
});

test("the flame fades in once and drives uninterrupted upward flow from a fixed anchor", () => {
  const { vertices, sample } = createFlame(preset.flame.diameter, preset.flame.opacity, 1103);
  assert.equal(sample(0), 0);
  assert.equal(sample(.25), 1);
  const initialOpacity = vertices[5];
  assert.equal(sample(2), 1);
  const steady = vertices.slice();
  assert.ok(initialOpacity > 0 && initialOpacity < steady[5]);
  let flow = steady[4];
  for (const second of [2.1, 3, 4, 5, 6, 7, 8, 13, 61]) {
    assert.equal(sample(second), 1);
    assert.deepEqual(vertices.slice(0, 4), steady.slice(0, 4));
    assert.equal(vertices[5], steady[5]);
    assert.ok(vertices[4] > flow);
    flow = vertices[4];
  }
  assert.equal(sample(0), 0);
  assert.equal(sample(2), 1);
  assert.deepEqual(vertices, steady);
});
