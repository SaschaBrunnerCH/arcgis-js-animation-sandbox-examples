import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPath, waypoints, type Point3 } from "../src/path.ts";

test("the flight travels smoothly through every authored waypoint and stops at both ends", () => {
  const path = buildPath(waypoints);
  assert.deepEqual(path.at(-0.2), waypoints[0]);
  assert.deepEqual(path.at(1.2), waypoints[waypoints.length - 1]);
  for (const point of waypoints) {
    const sample = path.samples.find((sample) => sample.point === point);
    assert.ok(sample);
    const actual = path.at(sample.metres / path.length);
    assert.ok(Math.hypot(...actual.map((coordinate, i) => coordinate - point[i])) < 0.0001);
  }
});

test("equal time steps advance nearly equal 3D distances despite uneven waypoint spacing", () => {
  const path = buildPath(waypoints);
  const slices = 100;
  for (let i = 1; i <= slices; i++) {
    const from = path.at((i - 1) / slices);
    const to = path.at(i / slices);
    const metres = Math.hypot(...to.map((coordinate, j) => coordinate - from[j]));
    assert.ok(Math.abs(metres / (path.length / slices) - 1) < 0.02);
  }
});

test("invalid waypoints fail rather than producing a camera with NaN coordinates", () => {
  const a: Point3 = [0, 0, 0];
  assert.throws(() => buildPath([a]), /at least two/);
  assert.throws(() => buildPath([a, a]), /duplicates/);
  assert.throws(() => buildPath([a, [1, 0, Infinity]]), /finite/);
});
