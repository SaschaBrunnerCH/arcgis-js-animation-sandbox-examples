import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { createExplodeMotion, explodedTranslation } from "../src/explode.ts";

test("the base is fixed, upper parts separate in order, and all share the rest pose at zero", () => {
  const rest = [2, -1, 0.5] as const;
  const floors = [0, 1, 2, 3, 4];
  deepEqual(floors.map((floor) => explodedTranslation(rest, floor, 1)), [
    [2, -1, 0.5],
    [2, -1, 5.5],
    [2, -1, 10.5],
    [2, -1, 15.5],
    [2, -1, 20.5],
  ]);
  deepEqual(floors.map((floor) => explodedTranslation(rest, floor, 0)), floors.map(() => rest));
});

function harness() {
  let now = 0;
  let nextId = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const samples: Array<[number, 0 | 1 | null]> = [];
  const motion = createExplodeMotion((progress, target) => samples.push([progress, target]), {
    now: () => now,
    request(tick) { frames.set(++nextId, tick); return nextId; },
    cancel(id) { frames.delete(id); },
  });
  function advance(ms: number) {
    now += ms;
    for (const [id, frame] of [...frames]) {
      frames.delete(id);
      frame(now);
    }
  }
  return {
    motion,
    sample: () => samples.at(-1),
    pending: () => frames.size,
    advance,
    stepThrough(ms: number) {
      for (let elapsed = 0; elapsed < ms; elapsed += 25) advance(25);
    },
  };
}

test("reversing mid-flight keeps the rendered pose and finishes at exact rest", () => {
  const { motion, sample, pending, stepThrough } = harness();
  motion.animate(1, false);
  stepThrough(750);
  deepEqual(sample(), [0.5, 1]);
  motion.animate(0, false);
  deepEqual(sample(), [0.5, 0]);
  equal(pending(), 1);
  stepThrough(750);
  deepEqual(sample(), [0, null]);
  equal(pending(), 0);
});

test("resuming after a long frame does not skip the visible transition", () => {
  const { motion, sample, advance, stepThrough } = harness();
  motion.animate(1, false);
  advance(4000);
  const [progress, target] = sample()!;
  equal(target, 1);
  equal(progress > 0 && progress < 0.1, true);
  stepThrough(1500);
  deepEqual(sample(), [1, null]);
});

test("scrubbing interrupts the clock and reduced motion settles immediately", () => {
  const { motion, sample, pending, advance } = harness();
  motion.animate(1, false);
  advance(375);
  motion.seek(0.6);
  advance(1500);
  deepEqual(sample(), [0.6, null]);
  equal(pending(), 0);
  motion.animate(1, true);
  deepEqual(sample(), [1, null]);
  equal(pending(), 0);
});
