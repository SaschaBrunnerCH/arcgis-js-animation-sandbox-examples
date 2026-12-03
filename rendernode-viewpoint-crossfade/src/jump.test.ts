import assert from "node:assert/strict";
import { test } from "node:test";
import { Deadline, JumpController, within } from "./jump.ts";

const fast = { capture: 80, navigation: 80, settle: 80, play: 80 };
const never = () => new Promise<never>(() => {});

function harness(overrides: Partial<ConstructorParameters<typeof JumpController>[0]> = {}, deadlines = fast) {
  const calls: string[] = [];
  const playing = Promise.withResolvers<void>();
  const playback = Promise.withResolvers<void>();
  const controller = new JumpController({
    hold: (effect, durationMs) => {
      calls.push(`capture:${effect}:${durationMs}`);
      return {
        captured: Promise.resolve(),
        play: () => {
          playing.resolve();
          return playback.promise;
        },
        close: async (redraw) => { calls.push(`close:${redraw}`); },
      };
    },
    navigate: async (place) => { calls.push(`navigate:${place}`); },
    settle: async () => { calls.push("settle"); },
    arrived: (place) => { calls.push(`at:${place}`); },
    phase: (phase) => { calls.push(phase); },
    ...overrides,
  }, deadlines);
  return { controller, calls, playing: playing.promise, finish: playback.resolve };
}

test("holds before navigation and rejects overlap until cleanup; another deliberate jump works", async () => {
  const { controller, calls, playing, finish } = harness();
  const first = controller.jump("domplein", "crossfade", 250, false);
  await playing;
  assert.deepEqual(await controller.jump("lepelenburg", "swipe", 2000, false), { kind: "busy" });
  assert.deepEqual(calls, ["capturing", "capture:crossfade:250", "holding", "navigate:domplein", "at:domplein", "settle", "playing"]);
  finish();
  assert.deepEqual(await first, { kind: "played" });
  assert.deepEqual(await controller.jump("lepelenburg", "swipe", 2000, false), { kind: "played" });
  assert.ok(calls.includes("capture:swipe:2000"));
  assert.deepEqual(calls.filter((call) => call.startsWith("close")), ["close:true", "close:true"]);
});

test("a settle deadline releases the hold and reports an incomplete transition", async () => {
  let settleSignal: AbortSignal | undefined;
  const { controller, calls } = harness({ settle: (signal) => { settleSignal = signal; return never(); } }, { ...fast, settle: 5 });
  const result = await controller.jump("domplein", "crossfade", 800, false);
  assert.equal(result.kind, "settle-timeout");
  assert.ok(settleSignal?.reason instanceof Deadline);
  assert.ok(!calls.includes("playing"));
  assert.equal(calls.at(-1), "close:true");
});

test("a shader failure falls back to a real camera cut, not a reported effect", async () => {
  const error = new Error("shader failed");
  let closed = 0;
  const { controller, calls } = harness({
    hold: () => ({
      captured: Promise.reject(error),
      play: async () => { assert.fail("failed shaders must not play"); },
      close: async () => { closed++; },
    }),
  });
  assert.deepEqual(await controller.jump("domplein", "jpeg", 800, false), { kind: "effect-unavailable", error });
  assert.ok(calls.includes("at:domplein"));
  assert.equal(closed, 1);
});

test("reduced motion skips allocation and ends active playback without overlapping cleanup", async () => {
  const { controller, calls, playing } = harness();
  assert.deepEqual(await controller.jump("domplein", "crossfade", 800, true), { kind: "reduced-motion" });
  assert.ok(!calls.some((call) => call.startsWith("capture:")));
  const pending = controller.jump("lepelenburg", "crossfade", 800, false);
  await playing;
  controller.reduceMotion();
  assert.deepEqual(await pending, { kind: "reduced-motion" });
  assert.equal(calls.filter((call) => call === "close:true").length, 1);
  assert.deepEqual(await controller.jump("domplein", "cut", 800, false), { kind: "cut" });
});

test("a direct or newly requested reduced-motion cut does not wait for tiles", async () => {
  const settling = Promise.withResolvers<void>();
  const { controller, calls } = harness({
    settle: () => { settling.resolve(); return never(); },
  });
  assert.deepEqual(await controller.jump("domplein", "cut", 800, false), { kind: "cut" });
  assert.ok(!calls.some((call) => call.startsWith("capture:")));
  const pending = controller.jump("lepelenburg", "crossfade", 800, false);
  await settling.promise;
  controller.reduceMotion();
  assert.deepEqual(await pending, { kind: "reduced-motion" });
  assert.ok(!calls.includes("playing"));
  assert.equal(calls.at(-1), "close:true");
});

test("interrupt preserves cause and skips redraw on a lost context", async () => {
  const { controller, calls, playing } = harness();
  const pending = controller.jump("domplein", "crossfade", 800, false);
  await playing;
  controller.interrupt("WebGL context was lost.", false);
  assert.deepEqual(await pending, { kind: "interrupted", error: new Error("WebGL context was lost.") });
  assert.equal(calls.at(-1), "close:false");
  assert.deepEqual(await controller.jump("lepelenburg", "cut", 800, false), { kind: "cut" });
});

test("rejected async cleanup reports a failure and allows the next jump", async () => {
  const error = new Error("could not release the buffer");
  let closed = 0;
  const { controller } = harness({
    hold: () => ({
      captured: Promise.resolve(),
      play: async () => {},
      close: async () => { closed++; throw error; },
    }),
  });
  assert.deepEqual(await controller.jump("domplein", "crossfade", 800, false), { kind: "cleanup-failed", error });
  assert.equal(closed, 1);
  assert.deepEqual(await controller.jump("lepelenburg", "cut", 800, false), { kind: "cut" });
});

test("renderer teardown during cleanup replaces success with an interruption", async () => {
  const closing = Promise.withResolvers<void>();
  const closed = Promise.withResolvers<void>();
  const { controller } = harness({
    hold: () => ({
      captured: Promise.resolve(),
      play: async () => {},
      close: () => { closing.resolve(); return closed.promise; },
    }),
  });
  const result = controller.jump("domplein", "crossfade", 800, false);
  await closing.promise;
  controller.interrupt("The SceneView renderer was destroyed.", false);
  closed.resolve();
  assert.deepEqual(await result, { kind: "interrupted", error: new Error("The SceneView renderer was destroyed.") });
});

test("cancellation prevents work from starting or waiting on an uncooperative step", async () => {
  const abort = new AbortController();
  const reason = new Error("resize");
  const pending = within(abort.signal, fast.play, "time expired", never);
  abort.abort(reason);
  await assert.rejects(pending, (error) => error === reason);
  await assert.rejects(within(abort.signal, fast.play, "time expired", async () => assert.fail()), (error) => error === reason);
});
