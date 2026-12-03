import type { Place } from "./bookmarks.ts";
import type { AnimatedEffect, EffectId } from "./presets.ts";

export class Deadline extends Error {}

export async function within<T>(
  parent: AbortSignal, ms: number, message: string, work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  parent.throwIfAborted();
  const timer = new AbortController();
  const signal = AbortSignal.any([parent, timer.signal]);
  const id = setTimeout(() => timer.abort(new Deadline(message)), ms);
  let onAbort: () => void = () => {};
  const stopped = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([stopped, Promise.resolve().then(() => {
      signal.throwIfAborted();
      return work(signal);
    })]);
  } finally {
    clearTimeout(id);
    signal.removeEventListener("abort", onAbort);
  }
}

export type Phase = "capturing" | "holding" | "playing";
export type Outcome =
  | { kind: "played" | "cut" | "reduced-motion" | "busy" }
  | { kind: "settle-timeout" | "effect-unavailable" | "interrupted" | "cleanup-failed"; error: unknown };

export interface HeldEffect {
  readonly captured: Promise<void>;
  play(): Promise<void>;
  close(redraw: boolean): Promise<void>;
}

interface JumpSteps {
  hold(effect: AnimatedEffect, durationMs: number): HeldEffect;
  navigate(place: Place, signal: AbortSignal): Promise<void>;
  settle(signal: AbortSignal): Promise<void>;
  arrived(place: Place): void;
  phase(phase: Phase): void;
}

const limits = { capture: 1800, navigation: 5000, settle: 15000, play: 3000 };

interface Run {
  readonly operation: AbortController;
  readonly motion: AbortController;
  effect?: HeldEffect;
  closed?: Promise<void>;
  reduced: boolean;
  redraw: boolean;
}

export class JumpController {
  #active?: Run;
  private readonly steps: JumpSteps;
  private readonly deadlines: typeof limits;

  constructor(steps: JumpSteps, deadlines = limits) {
    this.steps = steps;
    this.deadlines = deadlines;
  }

  interrupt(message: string, redraw = true) {
    const run = this.#active;
    if (!run) return;
    run.redraw = redraw;
    run.operation.abort(new Error(message));
  }

  reduceMotion() {
    const run = this.#active;
    if (!run || run.reduced) return;
    run.reduced = true;
    run.motion.abort();
    // Drop the hold now; the normal completion path still awaits its cleanup.
    void this.close(run).catch(() => {});
  }

  private close(run: Run) {
    return run.closed ??= Promise.resolve().then(() => run.effect?.close(run.redraw));
  }

  // excerpt:start
  async jump(place: Place, effect: EffectId, durationMs: number, reduced: boolean): Promise<Outcome> {
    if (this.#active) return { kind: "busy" };
    const run: Run = { operation: new AbortController(), motion: new AbortController(), reduced, redraw: true };
    this.#active = run;
    try {
      const result = await this.perform(run, place, effect, durationMs);
      try {
        await this.close(run);
      } catch (error) {
        return { kind: "cleanup-failed", error };
      }
      const { signal } = run.operation;
      return signal.aborted ? { kind: "interrupted", error: signal.reason } : result;
    } finally {
      this.#active = undefined;
    }
  }

  private async perform(run: Run, place: Place, effect: EffectId, durationMs: number): Promise<Outcome> {
    const signal = run.operation.signal;
    const motion = AbortSignal.any([signal, run.motion.signal]);
    let effectFailure: { error: unknown } | undefined;

    try {
      if (!run.reduced && effect !== "cut") {
        this.steps.phase("capturing");
        try {
          run.effect = this.steps.hold(effect, durationMs);
          const held = run.effect;
          await within(motion, this.deadlines.capture, "No outgoing GPU frame arrived.", () => held.captured);
        } catch (error) {
          signal.throwIfAborted();
          await this.close(run);
          if (!run.reduced) effectFailure = { error };
        }
      }

      this.steps.phase("holding");
      await within(signal, this.deadlines.navigation, "The camera cut timed out.", (step) => this.steps.navigate(place, step));
      signal.throwIfAborted();
      this.steps.arrived(place);
      if (run.reduced) return { kind: "reduced-motion" };
      if (effectFailure) return { kind: "effect-unavailable", ...effectFailure };
      if (!run.effect) return { kind: "cut" };
      try {
        await within(motion, this.deadlines.settle, "Destination tiles did not settle in time.", this.steps.settle);
      } catch (error) {
        signal.throwIfAborted();
        if (run.reduced) return { kind: "reduced-motion" };
        if (error instanceof Deadline) return { kind: "settle-timeout", error };
        throw error;
      }
      signal.throwIfAborted();
      if (run.reduced) return { kind: "reduced-motion" };

      this.steps.phase("playing");
      const held = run.effect;
      try {
        await within(motion, this.deadlines.play, "The GPU effect did not finish in time.", () => held.play());
      } catch (error) {
        signal.throwIfAborted();
        if (!run.reduced) return { kind: "effect-unavailable", error };
      }
      signal.throwIfAborted();
      return { kind: run.reduced ? "reduced-motion" : "played" };
    } catch (error) {
      return { kind: "interrupted", error };
    }
  }
  // excerpt:end
}
