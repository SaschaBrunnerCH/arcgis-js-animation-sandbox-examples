import assert from "node:assert/strict";
import { test } from "node:test";
import { createLava } from "../src/lava.ts";

test("the side channel starts only after the lava front reaches the fork", () => {
  const fork = [0, -0.003] as const;
  const lava = createLava([[0, 0], fork, [0, -0.009]], [fork, [0.006, -0.003]]);
  const branches = () => new Set(lava.layer.graphics.map((graphic) => graphic.attributes.branch));
  const litChannels = () => lava.glow.graphics.length;

  assert.equal(lava.showAt(2), false);
  assert.deepEqual(branches(), new Set(["main"]));
  assert.equal(litChannels(), 1);

  assert.equal(lava.showAt(4), false);
  assert.deepEqual(branches(), new Set(["main", "branch"]));
  assert.equal(litChannels(), 2);

  assert.equal(lava.showAt(10), true);
  assert.deepEqual(branches(), new Set(["main", "branch"]));

  assert.equal(lava.showAt(0), false);
  assert.equal(lava.layer.graphics.length, 0);
  assert.equal(litChannels(), 0);
});
