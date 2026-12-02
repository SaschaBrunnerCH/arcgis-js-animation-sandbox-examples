import assert from "node:assert/strict";
import { test } from "node:test";
import { dates, observations } from "../src/snapshots.ts";
import { tracks } from "../src/tracks.ts";

test("each time instant has exactly one source feature per person and no IDs are reused", () => {
  assert.equal(new Set(observations.map(({ attributes }) => attributes.objectId)).size, observations.length);
  for (const [step, date] of dates.entries()) {
    const snapshot = observations.filter(({ attributes }) => attributes.observed === date.getTime());
    assert.deepEqual(snapshot.map(({ x, y, attributes }) => [attributes.person, attributes.personNumber, x, y, attributes.heading]),
      tracks.map(({ id, samples }, index) => [id, index + 1, samples[step].x, samples[step].y, samples[step].heading]));
  }
  assert.equal(observations.filter(({ attributes }) => attributes.observed === dates[0].getTime() + 1000).length, 0);
});
