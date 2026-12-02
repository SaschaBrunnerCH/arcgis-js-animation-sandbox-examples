import assert from "node:assert/strict";
import { test } from "node:test";
import { capacity, createEmitter, stride } from "../src/emitter.ts";
import { createParticleOrder, sortedStride } from "../src/particle-order.ts";
import { createEruptionStyles, preset } from "../src/preset.ts";

test("ash and ejecta interleave by depth and keep their material when the camera turns", () => {
  const matrix = (z: number) => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1]);
  const source = (z: number, depths: number[], seed: number) => ({
    origin: matrix(z),
    vertices: new Float32Array(depths.flatMap((depth) => [0, 0, depth, 1, 0.25, 1, seed])),
    sample: (seconds: number) => seconds > 0 ? depths.length : 0,
  });
  const { collect, vertices } = createParticleOrder([
    source(-6_000_000, [-60, 10], 0.125),
    source(-5_999_990, [-50, 25], 0.5),
  ]);
  const read = () => Array.from({ length: 4 }, (_, i) =>
    [vertices[i * sortedStride + 2], vertices[i * sortedStride + 6], vertices[i * sortedStride + 7]]);
  assert.equal(collect(1, matrix(5_999_000)), 4);
  assert.deepEqual(read(), [[-1060, 0.125, 0], [-1040, 0.5, 1], [-990, 0.125, 0], [-965, 0.5, 1]]);

  const reverse = matrix(-6_001_000);
  reverse[0] = reverse[10] = -1;
  assert.equal(collect(1, reverse), 4);
  assert.deepEqual(read(), [[-1035, 0.5, 1], [-1010, 0.125, 0], [-960, 0.5, 1], [-940, 0.125, 0]]);
  assert.equal(collect(0, reverse), 0);
});

test("the source begins empty, emits an ascending particle, and expires it", () => {
  const emitter = createEmitter({ ...preset.style, interval: 1, lifetime: 0.9 });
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
  const emitter = createEmitter(preset.style);
  const count = emitter.sample(10.03);
  assert.ok(count > 0 && count <= capacity);
  const samples = emitter.vertices.slice(0, count * stride);
  assert.ok(samples.every(Number.isFinite));
  assert.ok(emitter.sample(100_000) <= capacity);
  assert.equal(emitter.sample(0), 0);
  assert.equal(emitter.sample(10.03), count);
  assert.deepEqual(emitter.vertices.slice(0, count * stride), samples);
  assert.throws(() => createEmitter({ ...preset.style, lifetime: capacity * 2 }), /fixed particle buffer/);
});

test("ejecta rise, fall, and stop emitting between bursts", () => {
  const { vertices, sample } = createEmitter({
    ...preset.ejecta,
    interval: 0.1,
    lifetime: 2,
    burst: { period: 4, duration: 0.09 },
  });
  assert.equal(sample(0.5), 1);
  const climbing = vertices[2];
  assert.equal(sample(1.95), 1);
  assert.ok(vertices[2] < climbing);
  assert.equal(sample(2.5), 0);
  assert.equal(sample(4.5), 1);
});

test("the flare and rock fragments share a short burst and leave a quiet gap", () => {
  for (const style of [preset.ventGlow, preset.ejecta]) {
    const emitter = createEmitter(style);
    assert.ok(emitter.sample(0.45) > 10);
    assert.equal(emitter.sample(3.5), 0);
    assert.ok(emitter.sample(4.25) > 10);
  }
});

test("rock material seeds stay attached to fragments as the burst ages", () => {
  const { vertices, sample } = createEmitter({
    ...preset.ejecta, interval: 0.1, lifetime: 2.7,
  });
  const readSeeds = (seconds: number) =>
    Array.from({ length: sample(seconds) }, (_, index) => vertices[index * stride + 6]);
  const seeds = readSeeds(0.65);
  assert.ok(seeds.length > 1);
  assert.equal(new Set(seeds).size, seeds.length);
  assert.ok(seeds.every((seed) => seed >= 0 && seed < 1));
  assert.deepEqual(readSeeds(1.7), seeds);
});

test("the Etna burst includes both small chips and larger fragments", () => {
  const { vertices, sample } = createEmitter(preset.ejecta, 4_001);
  const diameters = Array.from({ length: sample(0.65) }, (_, index) => vertices[index * stride + 3]);
  const smallest = Math.min(...diameters);
  const largest = Math.max(...diameters);

  assert.ok(diameters.length > 20);
  assert.ok(smallest < 40 && largest > 65 && largest < 100);
  assert.ok(largest / smallest > 2.5);
});

test("fresh lava fragments are already visible but smoke still fades in", () => {
  const rock = createEmitter(preset.ejecta);
  const ash = createEmitter(preset.ashBurst);
  assert.equal(rock.sample(0.01), 1);
  assert.equal(ash.sample(0.01), 1);
  assert.ok(rock.vertices[5] > 0.95);
  assert.ok(ash.vertices[5] < 0.05);
  rock.sample(2.6);
  assert.ok(rock.vertices[5] < 0.02);
});

test("height and power independently steer live fragments without changing their age or size", () => {
  const { styles, setControls } = createEruptionStyles();
  const { vertices, sample } = createEmitter(styles.ejecta, 4_001);
  const time = 0.58;
  const count = sample(time);
  const original = vertices.slice(0, count * stride);

  setControls(1.5, 1);
  assert.equal(sample(time), count);
  for (let i = 0; i < original.length; i += stride) {
    assert.ok(Math.abs(vertices[i + 2] - original[i + 2] * 1.5) < 0.0001);
    assert.deepEqual(vertices.slice(i, i + 2), original.slice(i, i + 2));
    assert.deepEqual(vertices.slice(i + 3, i + stride), original.slice(i + 3, i + stride));
  }

  setControls(1, 2);
  assert.equal(sample(time), count);
  assert.ok(Math.hypot(vertices[0], vertices[1]) > Math.hypot(original[0], original[1]) * 1.6);
  for (let i = 0; i < original.length; i += stride) {
    assert.deepEqual(vertices.slice(i + 2, i + stride), original.slice(i + 2, i + stride));
  }
  assert.ok(styles.ashBurst.diameter[0] > preset.ashBurst.diameter[0]);
  assert.equal(styles.style.spread, preset.style.spread);
  setControls(1, 1);
  assert.equal(sample(time), count);
  assert.deepEqual(vertices.slice(0, count * stride), original);
});
