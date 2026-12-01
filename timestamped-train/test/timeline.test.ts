import { deepEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import { interpolate, parseObservations, playbackTime } from "../src/timeline.ts";

const start = "2026-01-01T12:00:00Z";
const rows = [
  { time: start, x: 0, y: 0 },
  { time: "2026-01-01T12:00:10Z", x: 20, y: 10 },
  { time: "2026-01-01T12:00:50Z", x: 60, y: -10 },
];
const track = parseObservations(rows);
const first = Date.parse(start);

test("interpolates with the actual duration of each irregular interval", () => {
  deepEqual(interpolate(track, first + 5_000), { x: 10, y: 5 });
  deepEqual(interpolate(track, first + 10_000), { x: 20, y: 10 });
  deepEqual(interpolate(track, first + 20_000), { x: 30, y: 5 });
  deepEqual(interpolate(track, first - 10_000), { x: 0, y: 0 });
  deepEqual(interpolate(track, first + 55_000), { x: 60, y: -10 });
});

test("rejects observations whose timestamps cannot define an interval", () => {
  throws(() => parseObservations([rows[0], { ...rows[1], time: start }]), /strictly increasing/);
  throws(() => parseObservations([rows[0], { ...rows[1], time: "unknown" }]), /strictly increasing/);
});

test("maps elapsed playback to the timeline and wraps at the end", () => {
  equal(playbackTime(first, first + 50_000, 1_000, 20), first + 20_000);
  equal(playbackTime(first, first + 50_000, 2_500, 20), first);
});
