import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { createSelection } from "../src/selection.ts";
import type { SelectionState } from "../src/selection.ts";
import { windSlice } from "../src/slices.ts";

test("the labels and dimensions describe the two documented Living Atlas slices", () => {
  for (const [month, label, serviceSliceId] of [[1, "January", 0], [7, "July", 24]] as const) {
    const slice = windSlice(month);
    equal(slice.label, `${label} monthly average`);
    equal(slice.pressure, "175 hPa");
    equal(slice.serviceSliceId, serviceSliceId);
    deepEqual(slice.dimensions, [
      { variableName: "Vector-MagDir", dimensionName: "StdPressure", values: [17_500], isSlice: true },
      { variableName: "Vector-MagDir", dimensionName: "StdTime", values: [month], isSlice: true },
    ]);
  }
});

test("a stale load cannot win after switching, including when the same month is retried", async () => {
  const states: SelectionState[] = [];
  const jobs: { signal: AbortSignal; work: PromiseWithResolvers<boolean> }[] = [];
  const selection = createSelection((_slice, signal) => {
    const work = Promise.withResolvers<boolean>();
    jobs.push({ signal, work });
    return work.promise;
  }, state => states.push(state));

  const january = selection.select(1, true);
  const july = selection.select(7, true);
  equal(jobs[0].signal.aborted, true);
  jobs[1].work.reject(new Error("Tile request failed"));
  await july;
  equal(jobs[1].signal.aborted, true);
  equal(states.at(-1)?.phase, "error");
  equal(states.at(-1)?.slice.month, 7);

  const retry = selection.select(7, true);
  jobs[0].work.resolve(false);
  await january;
  equal(states.at(-1)?.phase, "loading");
  deepEqual(states.map(({ phase, slice }) => [phase, slice.month]), [
    ["loading", 1], ["loading", 7], ["error", 7], ["loading", 7],
  ]);
  jobs[2].work.resolve(false);
  await retry;
  equal(states.at(-1)?.phase, "ready");
  equal(states.at(-1)?.slice.month, 7);

  await selection.select(7, false);
  equal(jobs[2].signal.aborted, true);
  equal(states.at(-1)?.phase, "hidden");
  equal(states.at(-1)?.slice.month, 7);
  equal(jobs.length, 3);
});
