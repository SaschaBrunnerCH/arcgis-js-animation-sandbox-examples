import assert from "node:assert/strict";
import test from "node:test";
import { jump, navigateWithin, NavigationTimeout, waitForView } from "../src/jump.ts";
import type { JumpSteps } from "../src/jump.ts";

function harness(overrides: Partial<JumpSteps> = {}) {
  const calls: string[] = [];
  const before = {} as HTMLImageElement;
  const after = {} as HTMLImageElement;
  let captures = 0;
  const steps: JumpSteps = {
    async capture() { calls.push("capture"); return captures++ ? after : before; },
    async show(frame) {
      assert.equal(frame, before);
      calls.push("show");
      await Promise.resolve();
      calls.push("paint");
    },
    async navigate() { calls.push("navigate"); },
    async settle() { calls.push("settle"); return true; },
    async animate(destination, source) {
      assert.equal(destination, after);
      assert.equal(source, before);
      calls.push("animate");
    },
    clear() { calls.push("clear"); },
    phase(phase) { calls.push(phase); },
    cut: () => false,
    ...overrides,
  };
  return { calls, steps };
}

test("the old frame is shown before navigation and the new frame is captured after settling", async () => {
  const { calls, steps } = harness();
  assert.equal(await jump(steps), "transition");
  assert.deepEqual(calls, ["capture", "show", "paint", "holding", "navigate", "settle", "capture", "revealing", "animate", "clear"]);
});

test("a reduced-motion cut skips the destination capture and effect", async () => {
  const { calls, steps } = harness({ cut: () => true });
  assert.equal(await jump(steps), "cut");
  assert.deepEqual(calls, ["capture", "show", "paint", "holding", "navigate", "settle", "clear"]);
});

test("a settling timeout does not transition to a partial or stale snapshot", async () => {
  const { calls, steps } = harness({ async settle() { return false; } });
  assert.equal(await jump(steps), "settle-timeout");
  assert.deepEqual(calls, ["capture", "show", "paint", "holding", "navigate", "clear"]);
});

test("a failed effect clears the overlay and reports a live-view fallback", async (t) => {
  const warning = t.mock.method(console, "warn", () => {});
  const failure = new Error("shader unavailable");
  const { calls, steps } = harness({ async animate() { throw failure; } });
  assert.equal(await jump(steps), "effect-unavailable");
  assert.equal(calls.at(-1), "clear");
  assert.equal(warning.mock.calls[0]?.arguments[1], failure);
});

test("navigation failures clear the held frame and propagate to the caller", async () => {
  const { calls, steps } = harness({ async navigate() { throw new Error("unavailable"); } });
  await assert.rejects(jump(steps), /unavailable/);
  assert.equal(calls.at(-1), "clear");
});

test("a missing source image does not prevent navigation or require a destination image", async (t) => {
  const warning = t.mock.method(console, "warn", () => {});
  const { calls, steps } = harness();
  steps.capture = async () => { calls.push("capture"); throw new Error("source unavailable"); };
  steps.cut = () => true;
  assert.equal(await jump(steps), "cut");
  assert.deepEqual(calls, ["capture", "holding", "navigate", "settle", "clear"]);
  assert.match(warning.mock.calls[0]?.arguments[0], /source frame/);
});

test("a missing destination image reports a live fallback after successful navigation", async (t) => {
  const warning = t.mock.method(console, "warn", () => {});
  const { calls, steps } = harness();
  const capture = steps.capture;
  steps.capture = async () => {
    if (calls.includes("navigate")) throw new Error("destination unavailable");
    return capture();
  };
  assert.equal(await jump(steps), "snapshot-unavailable");
  assert.deepEqual(calls, ["capture", "show", "paint", "holding", "navigate", "settle", "clear"]);
  assert.match(warning.mock.calls[0]?.arguments[0], /destination frame/);
});

test("turning on reduced motion while the destination image is decoding skips the reveal", async () => {
  const { calls, steps } = harness();
  const capture = steps.capture;
  let reduce = false;
  steps.cut = () => reduce;
  steps.capture = async () => {
    const frame = await capture();
    if (calls.includes("navigate")) reduce = true;
    return frame;
  };
  assert.equal(await jump(steps), "cut");
  assert(!calls.includes("revealing"));
  assert(!calls.includes("animate"));
});

test("a stalled navigation releases the caller and aborts work that finishes late", async () => {
  let finish!: () => void;
  let late: Promise<void> | undefined;
  let committed = false;
  const stalled = new Promise<void>(resolve => { finish = resolve; });
  await assert.rejects(navigateWithin(5, signal => late = stalled.then(() => {
    signal.throwIfAborted();
    committed = true;
  })), NavigationTimeout);
  finish();
  await assert.rejects(late!, NavigationTimeout);
  assert.equal(committed, false);
});

test("a transient idle frame does not settle the view", async () => {
  let count = 0;
  const state = { stationary: true, get updating() { return count === 3; } };
  assert.equal(await waitForView(state, 110, () => count * 10, async () => ++count), true);
  assert.equal(count, 6);
  assert.equal(await waitForView({ stationary: false, updating: false },
    70, () => count * 10, async () => ++count), false);
});
