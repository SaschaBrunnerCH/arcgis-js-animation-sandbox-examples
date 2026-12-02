import assert from "node:assert/strict";
import { test } from "node:test";
import { cycleDistance, pose, walkAmount, walkClip } from "../src/rig.ts";
import { sampleTrack, tracks } from "../src/tracks.ts";

const shoeColor = "#24313f";

test("supporting feet plant in world space while the body advances", () => {
  for (const phase of [.05, .2, .5]) {
    const distance = phase * cycleDistance;
    const foot = walkClip(distance);
    assert.equal(foot.lift, 0);
    assert.ok(Math.abs(distance + foot.forward - walkClip(0).forward) < 1e-10);
  }
});

test("the swing lifts above ground and rejoins the next stance without a jump", () => {
  assert.ok(walkClip(.79 * cycleDistance).lift > .15);
  const foot = walkClip(cycleDistance - 1e-8);
  assert.ok(foot.lift < 1e-8);
  assert.ok(Math.abs(foot.forward - walkClip(0).forward) < 1e-8);
});

test("idle shifts upper-body parts but keeps both soles on the ground", () => {
  const first = pose(0, 0, 0, "#087d82");
  const second = pose(1, 0, 1, "#087d82");
  const shoes = (parts: typeof first) => parts.filter(({ color }) => color === shoeColor);
  assert.deepEqual(shoes(first), shoes(second));
  for (const { center, size } of shoes(second)) assert.equal(center[2] - size[2] / 2, 0);
  assert.notDeepEqual(first, second);
});

test("the posed support shoe of a slow walker stays planted as the body moves", () => {
  const track = tracks[34];
  assert.ok(sampleTrack(track, 10.5).distance - sampleTrack(track, 9).distance > .4);
  const support = (seconds: number) => {
    const { x, y, heading, distance } = sampleTrack(track, seconds);
    const shoe = pose(distance, walkAmount(track, seconds), seconds, "#087d82").find(({ color }) => color === shoeColor)!;
    const [side, forward, z] = shoe.center;
    assert.equal(z - shoe.size[2] / 2, 0);
    const angle = heading * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    return [x + side * c + forward * s, y - side * s + forward * c];
  };
  const [x, y] = support(9);
  for (const seconds of [9.5, 10, 10.5]) {
    const [nx, ny] = support(seconds);
    assert.ok(Math.hypot(nx - x, ny - y) < 1e-10);
  }
});

test("the gait fades out and back in at an actual pause", () => {
  const track = tracks[4];
  assert.equal(walkAmount(track, 7), 1);
  assert.ok(walkAmount(track, 7.9) > 0 && walkAmount(track, 7.9) < 1);
  assert.equal(walkAmount(track, 8), 0);
  assert.equal(walkAmount(track, 12), 0);
  assert.equal(walkAmount(track, 16), 0);
  assert.ok(walkAmount(track, 16.1) > 0 && walkAmount(track, 16.1) < 1);
  assert.equal(walkAmount(track, 17), 1);
});
