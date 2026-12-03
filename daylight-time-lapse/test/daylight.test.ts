import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createSun, setSun } from "../src/lighting.ts";
import { footprint } from "../src/site.ts";
import { advanceMinute, clockLabel, PRESETS, sunDate } from "../src/timeline.ts";

const buildings = JSON.parse(readFileSync(new URL("../src/brest-buildings.json", import.meta.url), "utf8")) as
  { height: number; polygons: number[][][][] }[];

test("the full sweep and a resumed sweep converge on the same UTC end and never wrap", () => {
  const half = advanceMinute(0, 2_000);
  assert.equal(sunDate(half).toISOString(), "2026-06-21T12:30:00.000Z");
  assert.equal(sunDate(advanceMinute(half, 2_000)).toISOString(), "2026-06-21T17:30:00.000Z");
  assert.equal(sunDate(advanceMinute(half, 99_000)).toISOString(), "2026-06-21T17:30:00.000Z");
  assert.equal(sunDate(advanceMinute(0, -500)).toISOString(), "2026-06-21T07:30:00.000Z");
});

test("displaying the scenario in another timezone does not alter the instant", () => {
  const instant = sunDate(300);
  assert.equal(clockLabel(instant), "12:30 UTC");
  assert.match(clockLabel(instant, "Europe/Paris"), /^14:30 /u);
  assert.equal(instant.toISOString(), "2026-06-21T12:30:00.000Z");
});

test("object shadows toggle independently of the date and reset restores both", () => {
  const lighting = createSun();
  setSun(lighting, 480, true);
  const instant = setSun(lighting, 480, false);
  assert.equal(lighting.date.toISOString(), "2026-06-21T15:30:00.000Z");
  assert.equal(lighting.date.getTime(), instant.getTime());
  assert.equal(lighting.directShadowsEnabled, false);

  setSun(lighting, 0, true);
  assert.equal(lighting.date.toISOString(), "2026-06-21T07:30:00.000Z");
  assert.equal(lighting.directShadowsEnabled, true);
});

test("the three presets select the same simulated day in morning, near solar noon and evening", () => {
  assert.deepEqual(Object.values(PRESETS).map(minute => sunDate(minute).toISOString()), [
    "2026-06-21T07:30:00.000Z", "2026-06-21T12:30:00.000Z", "2026-06-21T17:30:00.000Z",
  ]);
});

test("rendered footprints preserve real XY and height while dropping source elevation and orienting holes", () => {
  const building = buildings.find(b => b.polygons.some(p => p.length > 1));
  assert.ok(building && building.height > 0);
  const polygon = building.polygons.find(p => p.length > 1)!;
  const rings = footprint(polygon);
  const signedArea = (ring: number[][]) => ring.slice(1).reduce((sum, [x, y], i) =>
    sum + ring[i][0] * y - x * ring[i][1], 0);
  assert.ok(signedArea(rings[0]) < 0 && signedArea(rings[1]) > 0);
  for (const [i, ring] of rings.entries()) {
    assert.deepEqual(ring[0], ring.at(-1));
    assert.deepEqual(ring.map(([x,y]) => `${x},${y}`).sort(), polygon[i].map(([x,y]) => `${x},${y}`).sort());
    assert.ok(ring.every(([,, z]) => z === 0));
  }
});
