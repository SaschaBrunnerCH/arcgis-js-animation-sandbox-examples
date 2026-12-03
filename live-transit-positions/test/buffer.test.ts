import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { VehicleBuffer } from "../src/buffer.ts";
import { emptySnapshot, MAX_VEHICLES, reconcileVehicles } from "../src/vehicles.ts";
import type { Observation } from "../src/vehicles.ts";

const start = Date.parse("2026-12-03T05:30:00Z");
const time = (seconds: number) => start + seconds * 1000;
const report = (id: string, seconds: number, longitude = 0): Observation =>
  ({ id, observedAt: time(seconds), longitude, latitude: 42 });

function fixture() {
  const buffer = new VehicleBuffer();
  let snapshot = emptySnapshot;
  return {
    buffer,
    poll(seconds: number, ...reports: Observation[]) {
      const received = new Map(reports.map(observation => [observation.id, observation]));
      snapshot = reconcileVehicles(snapshot, received, time(seconds));
      buffer.record(snapshot, received, time(seconds));
    },
    at: (seconds: number, step = false) => buffer.sample(time(seconds), time(seconds + 60), step),
  };
}

test("delayed sampling uses report time rather than poll time", () => {
  const { poll, at } = fixture();
  equal(at(0).hasSegment, false);
  poll(18, report("A", 10));
  poll(38, report("A", 30, 20));
  equal(at(9.999).markers.size, 0);
  equal(at(9.999).hasSegment, false);
  equal(at(10).hasSegment, true);
  for (const [seconds, longitude, state] of [
    [10, 0, "observed"], [15, 5, "interpolated"], [25, 15, "interpolated"], [30, 20, "observed"],
  ] as const) {
    equal(at(seconds).markers.get("A")?.position.longitude, longitude);
    equal(at(seconds).markers.get("A")?.state, state);
  }
});

test("smooth mode needs a report pair, not just one report or a usable hold", () => {
  const { poll, at } = fixture();
  poll(10, report("A", 10));
  equal(at(11).hasSegment, false);
  poll(20, report("A", 20));
  equal(at(15).hasSegment, true);
  equal(at(15, true).hasSegment, true);
  equal(at(20).hasSegment, false);
  equal(at(21).hasSegment, false);
});

test("the startup countdown targets the earliest usable pair already received", () => {
  const { buffer, poll } = fixture();
  const next = (playhead: number, now: number) => buffer.nextSegmentStart(time(playhead), time(now));
  poll(10, report("A", 10), report("B", 8));
  equal(next(0, 10), undefined);
  poll(25, report("A", 24), report("B", 23));
  equal(next(0, 25), time(8));
  equal(next(8, 25), time(10));
  equal(next(10, 25), undefined);
});

test("an omission, long interval or future report cannot start the countdown", () => {
  const { buffer, poll } = fixture();
  poll(1, report("A", 0), report("B", 0), report("C", 10));
  poll(20, report("B", 0), report("C", 10));
  poll(50, report("A", 44), report("B", 49), report("C", 55));
  equal(buffer.nextSegmentStart(time(-5), time(50)), undefined);
  equal(buffer.nextSegmentStart(time(-5), time(55)), time(10));
});

test("changing delay or reducing motion samples the chosen time with no extrapolation", () => {
  const { poll, at } = fixture();
  poll(18, report("A", 10));
  poll(38, report("A", 30, 20));
  const now = 75;
  equal(at(now - 60).markers.get("A")?.position.longitude, 5);
  equal(at(now - 30).markers.get("A")?.position.longitude, 20);
  equal(at(now - 30).markers.get("A")?.state, "last-known");
  equal(at(now - 60).moving, true);
  equal(at(now - 60, true).moving, false);
  equal(at(now - 60, true).markers.get("A")?.position.longitude, 0);
  equal(at(30, true).markers.get("A")?.position.longitude, 20);
  equal(at(60, true).markers.has("A"), false);
});

test("delayed stop markers use the report at map time, not future fixes or last-known holds", () => {
  const { poll, at } = fixture();
  poll(1, report("A", 0));
  poll(11, { ...report("A", 10, 10), atStop: true });
  poll(21, { ...report("A", 20, 10), atStop: true });
  poll(31, report("A", 30, 20));
  equal(at(5).markers.get("A")?.atStop, undefined);
  equal(at(15).markers.get("A")?.atStop, true);
  equal(at(25).markers.get("A")?.atStop, true);
  equal(at(25, true).markers.get("A")?.atStop, true);
  equal(at(31).markers.get("A")?.atStop, undefined);
  poll(41, { ...report("A", 40, 20), atStop: true });
  equal(at(41).markers.get("A")?.atStop, undefined);
});

test("trails end at the selected report and keep only the latest uninterrupted minute", () => {
  const { buffer, poll } = fixture();
  const trail = (end: number, now: number) => buffer.recentTrail("A", time(end), time(now)).map(point => point.longitude);
  poll(1, report("A", 0, 0));
  poll(21, report("A", 20, 20));
  poll(41, report("A", 40, 40));
  poll(61, report("A", 60, 60));
  deepEqual(trail(40, 45), [0, 20, 40]);
  deepEqual(trail(60, 59), []);
  deepEqual(trail(60, 61), [20, 40, 60]);
  poll(71);
  poll(81, report("A", 80, 80));
  poll(101, report("A", 100, 100));
  deepEqual(trail(100, 101), [80, 100]);
  poll(147, report("A", 146, 146));
  deepEqual(trail(146, 147), [146]);
});

test("only bridges report gaps of up to 45 seconds and hides each hold at 30 seconds", () => {
  const { poll, at } = fixture();
  poll(1, report("A", 0));
  poll(46, report("A", 45, 45));
  poll(92, report("A", 91, 80));
  equal(at(20).markers.get("A")?.position.longitude, 20);
  equal(at(60).hasSegment, false);
  equal(at(45).markers.get("A")?.state, "observed");
  equal(at(74.999).markers.get("A")?.state, "last-known");
  equal(at(74.999).markers.get("A")?.position.longitude, 45);
  equal(at(75).markers.has("A"), false);
  equal(at(91).markers.get("A")?.position.longitude, 80);
});

test("a successful omission breaks playback across a return but does not erase older segments", () => {
  const { poll, at } = fixture();
  poll(1, report("A", 0));
  poll(11, report("A", 10, 10));
  poll(20);
  poll(24, report("A", 10, 99));
  poll(27, report("A", 9, 99));
  poll(46, report("A", 45, 45));
  equal(at(5).markers.get("A")?.position.longitude, 5);
  equal(at(20).markers.get("A")?.position.longitude, 10);
  equal(at(20).markers.get("A")?.state, "last-known");
  equal(at(20).hasSegment, false);
  equal(at(40).markers.has("A"), false);
  equal(at(45).markers.get("A")?.position.longitude, 45);
});

test("a late report before an omission cannot reconnect playback across it", () => {
  const { buffer, poll, at } = fixture();
  poll(10, report("A", 10, 10));
  poll(30);
  poll(45, report("A", 25, 25));
  equal(buffer.inspectQueue(time(30), time(45)).gaps.get("A"), "missing");
  poll(60, report("A", 54, 54));
  equal(at(20).markers.get("A")?.position.longitude, 10);
  equal(at(20).markers.get("A")?.state, "last-known");
  equal(at(40).markers.has("A"), false);
  equal(at(54).markers.get("A")?.position.longitude, 54);
});

test("a report between two omissions does not end the known reporting gap", () => {
  const { buffer, poll, at } = fixture();
  poll(10, report("A", 10, 10));
  poll(30);
  poll(45);
  poll(60, report("A", 40, 40));
  equal(buffer.inspectQueue(time(30), time(60)).gaps.get("A"), "missing");
  poll(75, report("A", 65, 65));
  equal(at(45).markers.has("A"), false);
  equal(at(65).markers.get("A")?.position.longitude, 65);
});

test("future reports are not playback endpoints or usable queued reports until Now reaches them", () => {
  const { buffer, poll } = fixture();
  poll(70, report("A", 68));
  poll(100, report("A", 108, 40));

  const held = buffer.sample(time(70), time(100));
  equal(held.markers.get("A")?.position.longitude, 0);
  equal(held.markers.get("A")?.state, "last-known");
  equal(held.moving, false);
  deepEqual(buffer.inspectQueue(time(70), time(100)), {
    queued: [], busCount: 0, gaps: new Map([["A", "waiting"]]),
  });

  const playing = buffer.sample(time(78), time(108));
  equal(playing.markers.get("A")?.position.longitude, 10);
  equal(playing.markers.get("A")?.state, "interpolated");
  deepEqual(buffer.inspectQueue(time(78), time(108)), {
    queued: [time(108)], busCount: 1, gaps: new Map(),
  });
});

test("queue counts only accepted reports in the window and distinguishes waiting from omission", () => {
  const { buffer, poll } = fixture();
  poll(6, report("A", 0), report("B", 3));
  poll(16, report("A", 10), report("B", 15));
  deepEqual(buffer.inspectQueue(time(4), time(16)), {
    queued: [time(10), time(15)], busCount: 2, gaps: new Map(),
  });

  // An unsuccessful request does not record a snapshot.
  deepEqual(buffer.inspectQueue(time(10), time(22)), {
    queued: [time(15)], busCount: 1, gaps: new Map([["A", "waiting"]]),
  });
  poll(23, report("B", 20));
  deepEqual(buffer.inspectQueue(time(10), time(23)), {
    queued: [time(15), time(20)], busCount: 1, gaps: new Map([["A", "missing"]]),
  });
  poll(30, report("A", 25), report("B", 20), report("C", -100), report("D", 36));
  deepEqual(buffer.inspectQueue(time(10), time(30)), {
    queued: [time(15), time(20), time(25)], busCount: 2, gaps: new Map([["A", "omission-gap"]]),
  });
  deepEqual(buffer.inspectQueue(time(25), time(36)).queued, [time(36)]);
});

test("drops old reports and bounds history per bus and across changing IDs", () => {
  const { buffer, poll, at } = fixture();
  for (let second = 0; second <= 16; second++) poll(second, report("A", second));
  equal(at(0).markers.has("A"), false);
  equal(at(1).markers.has("A"), true);
  buffer.prune(time(197));
  equal(at(16).markers.has("A"), false);
  equal(at(16).hasSegment, false);

  for (let batch = 0; batch < 3; batch++) {
    poll(200 + batch, ...Array.from({ length: MAX_VEHICLES }, (_, i) => report(`${batch}-${i}`, 200 + batch)));
  }
  equal(at(210).markers.size, 2 * MAX_VEHICLES);
  equal(at(210).markers.has("0-0"), false);
  equal(at(210).markers.has("2-0"), true);
});
