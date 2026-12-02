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
  const jobs: { signal: AbortSignal; work: PromiseWithResolvers<void> }[] = [];
  const selection = createSelection((_slice, signal) => {
    const work = Promise.withResolvers<void>();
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
  jobs[0].work.resolve();
  await january;
  equal(states.at(-1)?.phase, "loading");
  deepEqual(states.map(({ phase, slice }) => [phase, slice.month]), [
    ["loading", 1], ["loading", 7], ["error", 7], ["loading", 7],
  ]);
  jobs[2].work.resolve();
  await retry;
  equal(states.at(-1)?.phase, "ready");
  equal(states.at(-1)?.slice.month, 7);

  await selection.select(7, false);
  equal(jobs[2].signal.aborted, true);
  equal(states.at(-1)?.phase, "hidden");
  equal(states.at(-1)?.slice.month, 7);
  equal(jobs.length, 3);
});

test("the two loads and retries stay independent, including late tile failures", async () => {
  const januaryStates: SelectionState[] = [];
  const julyStates: SelectionState[] = [];
  const januaryJob = Promise.withResolvers<void>();
  const january = createSelection(() => januaryJob.promise, state => januaryStates.push(state));
  const julyJobs: { signal: AbortSignal; failTile: () => void; work: PromiseWithResolvers<void> }[] = [];
  const july = createSelection((_slice, signal, failTile) => {
    const work = Promise.withResolvers<void>();
    julyJobs.push({ signal, failTile, work });
    return work.promise;
  }, state => julyStates.push(state));

  const januaryLoad = january.select(1, true);
  const julyLoad = july.select(7, true);
  januaryJob.resolve();
  await januaryLoad;
  equal(januaryStates.at(-1)?.phase, "ready");
  equal(julyStates.at(-1)?.phase, "loading");
  julyJobs[0].work.reject(new Error("No usable July tiles"));
  await julyLoad;
  equal(julyStates.at(-1)?.phase, "error");

  const retry = july.select(7, true);
  julyJobs[0].failTile();
  julyJobs[1].work.resolve();
  await retry;
  deepEqual(julyStates.at(-1), { slice: windSlice(7), phase: "ready", missingTiles: false });
  julyJobs[1].failTile();
  deepEqual(julyStates.at(-1), { slice: windSlice(7), phase: "ready", missingTiles: true });

  const partial = july.select(7, true);
  julyJobs[2].failTile();
  equal(julyStates.at(-1)?.phase, "loading");
  julyJobs[2].work.resolve();
  await partial;
  deepEqual(julyStates.at(-1), { slice: windSlice(7), phase: "ready", missingTiles: true });
  deepEqual(januaryStates.map(state => state.phase), ["loading", "ready"]);
  january.cancel();
  july.cancel();
});

test("hiding both fields cancels in-flight loads until explicit motion opt-in", async () => {
  const states: SelectionState[] = [];
  const signals: AbortSignal[] = [];
  const delayed = Promise.withResolvers<void>();
  const side = () => createSelection((_slice, signal) => {
    signals.push(signal);
    return delayed.promise;
  }, state => states.push(state));
  const january = side();
  const july = side();

  await Promise.all([january.select(1, false), july.select(7, false)]);
  equal(signals.length, 0);
  const loads = [january.select(1, true), july.select(7, true)];
  await Promise.all([january.select(1, false), july.select(7, false)]);
  delayed.resolve();
  await Promise.all(loads);
  equal(signals.length, 2);
  equal(signals.every(signal => signal.aborted), true);
  deepEqual(states.map(({ slice, phase }) => [slice.month, phase]), [
    [1, "hidden"], [7, "hidden"], [1, "loading"], [7, "loading"], [1, "hidden"], [7, "hidden"],
  ]);
});

test("a timed-out field can be retried without accepting its late completion", async () => {
  const states: SelectionState[] = [];
  const first = Promise.withResolvers<void>();
  const retry = Promise.withResolvers<void>();
  const jobs = [first, retry];
  const selection = createSelection(() => jobs.shift()!.promise, state => states.push(state), 10);

  await selection.select(7, true);
  const failure = states.at(-1);
  equal(failure?.phase, "error");
  if (failure?.phase === "error") equal((failure.error as Error).message, "Wind tiles or the 3D scene took too long to load.");
  const loading = selection.select(7, true);
  first.resolve();
  await Promise.resolve();
  equal(states.at(-1)?.phase, "loading");
  retry.resolve();
  await loading;
  equal(states.at(-1)?.phase, "ready");
  selection.cancel();
});
