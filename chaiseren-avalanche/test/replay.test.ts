import assert from "node:assert/strict";
import test from "node:test";
import fixture from "../src/thickness.json" with { type: "json" };
import { MIN_THICKNESS, cellIndexAt, frameAt, thicknessAt } from "../src/replay.ts";

const { frames, grid } = fixture;

test("the model clock holds the latest saved state and is reversible", () => {
  assert.deepEqual([0, 9.99, 10, 29, 30, 35, 232.99, 233, 250, 0].map((time) => frameAt(frames, time)),
    [0, 1, 2, 5, 6, 7, 46, 47, 47, 0]);
});

test("the LV95 transform locates an upper-track cell and preserves its model values", () => {
  const index = cellIndexAt(grid, 2784556, 1184386);
  assert.equal(index, 182 * 260 + 75);
  assert.equal(cellIndexAt(grid, 2784178.49, 1184386), undefined);
  assert.equal(cellIndexAt(grid, 2784556, 1185298.51), undefined);
  assert.deepEqual([0, 10, 15, 20, 30, 55, 233].map((time) => thicknessAt(frames[frameAt(frames, time)], index!).toFixed(3)),
    ["0.000", "0.000", "2.978", "0.924", "0.549", "0.103", "0.000"]);
});

test("sparse grid encoding retains the source footprints in every frame", () => {
  const counts = frames.map(({ cells }) => {
    assert.ok(cells.every(([index, value], i) =>
      Number.isInteger(index) && index >= 0 && index < grid.width * grid.height &&
      Number.isFinite(value) && value > 0 && (i === 0 || index > cells[i - 1][0])));
    return cells.filter(([, value]) => value >= MIN_THICKNESS).length;
  });
  assert.deepEqual(frames.map(({ elapsedSeconds }) => elapsedSeconds), [
    ...Array.from({ length: 47 }, (_, i) => i * 5), 233,
  ]);
  assert.deepEqual(counts, [
    650, 678, 752, 1050, 1456, 1675, 1787, 1828, 1918, 2030, 2094, 2143, 2216, 2266, 2277, 2286, 2309,
    2363, 2377, 2352, 2341, 2269, 2201, 2076, 2023, 1901, 1810, 1693, 1605, 1527, 1400, 1345, 1275,
    1204, 1140, 1096, 1032, 1008, 962, 914, 902, 890, 864, 856, 833, 833, 814, 804,
  ]);
});
