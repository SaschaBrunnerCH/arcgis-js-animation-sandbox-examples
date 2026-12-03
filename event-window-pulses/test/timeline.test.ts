import assert from "node:assert/strict";
import { test } from "node:test";
import events from "../src/ridgecrest.json" with { type: "json" };
import { advanceReplay, depthZ, eventsAt, markerSize, PULSE_MS, rippleFrame, RIPPLE_DELAYS } from "../src/timeline.ts";

test("the M6.4 is the largest marker and sits at its exact catalog depth below schematic zero", () => {
  const first = events[0];
  assert.deepEqual([first.longitude, first.latitude, first.magnitude, depthZ(first.depth_km)],
    [-117.5038333, 35.7053333, 6.4, -10_500]);
  assert.ok(events.slice(1).every(event => markerSize(event.magnitude) < markerSize(first.magnitude)));
  assert.equal(depthZ(20), -20_000);
});

test("the rolling window excludes its lower endpoint and includes its upper endpoint", () => {
  const rows = [
    { id: "lower", occurred_ms: 100 },
    { id: "inside", occurred_ms: 101 },
    { id: "upper", occurred_ms: 200 },
    { id: "future", occurred_ms: 201 },
  ];
  assert.deepEqual(eventsAt(rows, 200, 100).map(({ event }) => event.id), ["inside", "upper"]);
  assert.deepEqual(eventsAt(rows, 200, null).map(({ event }) => event.id), ["lower", "inside", "upper"]);
});

test("equal occurrence times retain both identities regardless of update time", () => {
  const rows = [
    { id: "one", occurred_ms: 500, updated_ms: 1000 },
    { id: "two", occurred_ms: 500, updated_ms: 2000 },
  ];
  assert.deepEqual(eventsAt(rows, 499, null), []);
  assert.deepEqual(eventsAt(rows, 500, null), rows.map((event) => ({ event, pulseProgress: 0 })));
});

test("seeking backward recomputes pulse age without keeping later events or stale rings", () => {
  const first = events[0];
  const t = first.occurred_ms;
  const halfway = t + PULSE_MS / 2;
  const window = PULSE_MS + 1;
  const initial = eventsAt(events, halfway, window);
  assert.deepEqual(initial, [{ event: first, pulseProgress: 0.5 }]);
  assert.equal(eventsAt(events, t + PULSE_MS, window)[0].pulseProgress, null);
  assert.ok(eventsAt(events, events[3].occurred_ms, window).some(({ event }) => event.id === events[2].id));
  assert.deepEqual(eventsAt(events, halfway, window), initial);
  assert.deepEqual(eventsAt(events, t - 1, window), []);
  assert.deepEqual(eventsAt(events, t, window), [{ event: first, pulseProgress: 0 }]);
});

test("the staggered ripples grow and fade together and are absent outside the cue", () => {
  const [first, second] = RIPPLE_DELAYS;
  assert.equal(rippleFrame(null, first), null);
  assert.equal(rippleFrame(0, second), null);
  assert.equal(rippleFrame(second, second)?.spread, 0);
  const earlier = rippleFrame(.4, first)!;
  const later = rippleFrame(.7, first)!;
  assert.ok(later.spread > earlier.spread && later.opacity < earlier.opacity);
  assert.ok(later.spread > rippleFrame(.7, second)!.spread);
  assert.equal(rippleFrame(1, first), null);
  assert.equal(rippleFrame(1, second), null);
});

test("the replay rate advances timestamp gaps without overshooting the end", () => {
  const t = events[0].occurred_ms;
  const end = events[1].occurred_ms;
  assert.equal(advanceReplay(t, 1_000, 60, end), t + 60_000);
  assert.equal(advanceReplay(t, 1_000, 240, end), end);
});
