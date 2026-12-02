import type {
  Effect, EffectContext, EffectRenderTarget, Transition, TransitionEffectContext, TransitionRun, VFX,
} from "@vfx-js/core";

const nextFrame = () => new Promise<number>(requestAnimationFrame);

export class EffectPlayer {
  #engine?: VFX;

  constructor(private readonly layer: HTMLDivElement) {}

  async fade(next: HTMLImageElement, signal: AbortSignal) {
    if (signal.aborted) return;
    next.classList.add("fade-in");
    next.style.opacity = "0";
    this.layer.append(next);
    const animation = next.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: 800, easing: "ease-in-out", fill: "both" });
    const stop = () => animation.cancel();
    signal.addEventListener("abort", stop, { once: true });
    try {
      await animation.finished;
    } catch (error) {
      if (!signal.aborted || !(error instanceof DOMException) || error.name !== "AbortError") throw error;
    } finally {
      signal.removeEventListener("abort", stop);
    }
  }

  async play(previous: HTMLImageElement, next: HTMLImageElement, transition: Transition, duration: number, signal: AbortSignal) {
    if (signal.aborted) return;
    if (!this.#engine) {
      const { VFX } = await import("@vfx-js/core");
      if (signal.aborted) return;
      this.#engine = new VFX({ zIndex: 5, pixelRatio: 1, autoplay: false });
    }
    const engine = this.#engine;
    const old = await engine.capture(previous);
    if (signal.aborted) {
      old.dispose();
      return;
    }
    const run: TransitionRun = { duration, reverse: false, overflow: 0 };
    let from: EffectRenderTarget;
    let copied = false;
    let progress = { x: 0, t: 0 };
    let drewFrame = false;
    let drewBetween = false;
    let cut = false;
    const context = (ctx: EffectContext): TransitionEffectContext => ({
      ...ctx, from, progress, holding: false, reverse: run.reverse, run,
      cut() { cut = true; },
    });
    const effect: Effect = {
      init(ctx) {
        from = ctx.createRenderTarget();
        return transition.init?.(ctx);
      },
      update(ctx) { transition.update?.(context(ctx)); },
      render(ctx) {
        if (!copied) {
          ctx.blit(old.texture, from);
          copied = true;
        }
        transition.render?.(context(ctx));
        drewFrame = !ctx.gl.isContextLost();
      },
      outputRect: transition.outputRect?.bind(transition),
      dispose: transition.dispose?.bind(transition),
    };
    next.style.opacity = "0";
    this.layer.append(next);
    try {
      await engine.add(next, { effect });
      if (signal.aborted) return;
      transition.start?.(run);
      const start = await nextFrame();
      let now = start;
      while (this.#engine === engine && !signal.aborted) {
        const x = Math.min((now - start) / (duration * 1000), 1);
        const ease = transition.ease;
        progress = { x, t: typeof ease === "function" ? ease(x) : ease === "linear" ? x : x * x * (3 - 2 * x) };
        drewFrame = false;
        engine.setTime((now - start) / 1000);
        engine.render();
        if (!drewFrame || cut) throw new Error("VFX-JS could not draw the selected reveal.");
        if (x > 0 && x < 1) drewBetween = true;
        if (x === 1) break;
        now = await nextFrame();
      }
      if (!signal.aborted && !drewBetween) throw new Error("VFX-JS did not draw an intermediate frame.");
    } finally {
      try {
        transition.end?.();
      } finally {
        engine.remove(next);
        old.dispose();
        engine.render();
      }
    }
  }

  destroy() {
    this.#engine?.destroy();
    this.#engine = undefined;
  }
}
