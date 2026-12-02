import assert from "node:assert/strict";
import { test } from "node:test";
import { duration, maxPeople, replayArea, sampleTrack, times, tracks, type Track } from "../src/tracks.ts";

function closestDistance(x: number, y: number, dx: number, dy: number) {
  const speedSquared = dx * dx + dy * dy;
  const fraction = speedSquared ? Math.max(0, Math.min(1, -(x * dx + y * dy) / speedSquared)) : 0;
  return Math.hypot(x + fraction * dx, y + fraction * dy);
}

test("the full roster stays inside the replay area and keeps space between people even between stops", () => {
  assert.equal(tracks.length, maxPeople);
  for (const [index, a] of tracks.entries()) {
    for (const { x, y } of a.samples) {
      for (const [i, [bx, by]] of replayArea.slice(1).entries()) {
        const [ax, ay] = replayArea[i];
        assert.ok((bx - ax) * (y - ay) - (by - ay) * (x - ax) <= 0, `${a.id} left the replay area`);
      }
    }
    for (const b of tracks.slice(index + 1)) {
      for (let i = 0; i < times.length - 1; i++) {
        const x = a.samples[i].x - b.samples[i].x;
        const y = a.samples[i].y - b.samples[i].y;
        const dx = a.samples[i + 1].x - b.samples[i + 1].x - x;
        const dy = a.samples[i + 1].y - b.samples[i + 1].y - y;
        assert.ok(closestDistance(x, y, dx, dy) >= .9,
          `${a.id} and ${b.id} got too close in the segment at ${times[i]} s`);
      }
    }
  }
});

test("the path lanes clear the raised object even between observations", () => {
  for (const { id, samples } of tracks) {
    for (let i = 0; i < samples.length - 1; i++) {
      const { x, y } = samples[i];
      const next = samples[i + 1];
      assert.ok(closestDistance(x + 26.1, y + 10.7, next.x - x, next.y - y) >= .95,
        `${id} got too close to the west path obstacle at ${times[i]} s`);
    }
  }
});

test("path visitors pass and the lawn meetup faces inwards before breaking up", () => {
  const [north, south] = tracks;
  assert.ok(sampleTrack(north, 0).y < sampleTrack(south, 0).y);
  assert.ok(sampleTrack(north, duration).y > sampleTrack(south, duration).y);

  const meetup = [tracks[4], tracks[5], tracks[10]];
  const together = meetup.map((track) => sampleTrack(track, 12));
  const centerX = together.reduce((sum, { x }) => sum + x, 0) / together.length;
  const centerY = together.reduce((sum, { y }) => sum + y, 0) / together.length;
  for (const [i, track] of meetup.entries()) {
    const here = together[i];
    assert.deepEqual(here, sampleTrack(track, 9));
    const angle = here.heading * Math.PI / 180;
    assert.ok((centerX - here.x) * Math.sin(angle) + (centerY - here.y) * Math.cos(angle) > 0);
    assert.ok(Math.hypot(here.x - sampleTrack(track, duration).x, here.y - sampleTrack(track, duration).y) > 3);
  }
});

test("replay passes through the saved samples and holds its endpoints", () => {
  for (const track of tracks) {
    for (const [step, seconds] of times.entries()) assert.deepEqual(sampleTrack(track, seconds), track.samples[step]);
    assert.deepEqual(sampleTrack(track, -1), track.samples[0]);
    assert.deepEqual(sampleTrack(track, duration + 1), track.samples.at(-1));
  }
});

test("the figure faces the direction of travel and turns only at the corner", () => {
  const track: Track = { id: "turn", group: 0, samples: [
    { x: 2, y: -3, heading: 90, distance: 0 },
    { x: 6, y: -3, heading: 0, distance: 4 },
    { x: 6, y: 1, heading: 0, distance: 8 },
  ] };
  assert.deepEqual(sampleTrack(track, 1), { x: 4, y: -3, heading: 90, distance: 2 });
  assert.equal(sampleTrack(track, 1.99).heading, 90);
  assert.equal(sampleTrack(track, 2).heading, 0);
  assert.deepEqual(sampleTrack(track, 3), { x: 6, y: -1, heading: 0, distance: 6 });
});

test("a stationary figure does not turn before it starts moving again", () => {
  const track: Track = { id: "pause", group: 0, samples: [
    { x: 2, y: 3, heading: 0, distance: 0 },
    { x: 2, y: 3, heading: 270, distance: 0 },
    { x: -2, y: 3, heading: 270, distance: 4 },
  ] };
  assert.deepEqual(sampleTrack(track, 1.99), track.samples[0]);
  assert.equal(sampleTrack(track, 2).heading, 270);
});
