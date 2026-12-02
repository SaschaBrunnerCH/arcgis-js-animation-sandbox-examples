export type Phase = "holding" | "revealing";
export type JumpResult = "transition" | "cut" | "settle-timeout" | "snapshot-unavailable" | "effect-unavailable";

type Frame = HTMLImageElement;

export interface JumpSteps {
  capture(): Promise<Frame>;
  show(frame: Frame): Promise<void>;
  navigate(): Promise<void>;
  settle(): Promise<boolean>;
  animate(after: Frame, before: Frame): Promise<void>;
  clear(): void;
  phase(phase: Phase): void;
  cut(): boolean;
}

// excerpt:start
export async function jump(steps: JumpSteps): Promise<JumpResult> {
  try {
    const before = await captureFrame(steps.capture, "source");
    if (before) await steps.show(before);
    steps.phase("holding");

    await steps.navigate();
    if (!await steps.settle()) return "settle-timeout";
    if (steps.cut()) return "cut";
    if (!before) return "snapshot-unavailable";

    const after = await captureFrame(steps.capture, "destination");
    if (steps.cut()) return "cut";
    if (!after) return "snapshot-unavailable";
    steps.phase("revealing");
    try {
      await steps.animate(after, before);
      return steps.cut() ? "cut" : "transition";
    } catch (error) {
      console.warn("Transition effect unavailable; revealing the live view.", error);
      return "effect-unavailable";
    }
  } finally {
    steps.clear();
  }
}
// excerpt:end

async function captureFrame(capture: () => Promise<Frame>, role: "source" | "destination") {
  try {
    return await capture();
  } catch (error) {
    console.warn(`Could not capture the ${role} frame; using the live view.`, error);
    return undefined;
  }
}

export class NavigationTimeout extends Error {
  constructor() {
    super("The destination did not open in time.");
  }
}

export async function navigateWithin<T>(timeout: number, navigate: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new NavigationTimeout();
        reject(error);
        controller.abort(error);
      }, timeout);
    });
    return await Promise.race([deadline, navigate(controller.signal)]);
  } finally {
    clearTimeout(timer);
  }
}

export interface ViewState {
  readonly stationary: boolean;
  readonly updating: boolean;
}

export async function waitForView(
  view: ViewState, timeout: number, clock = () => performance.now(),
  frame = () => new Promise<number>(requestAnimationFrame),
): Promise<boolean> {
  const deadline = clock() + timeout;
  let stableFrames = 0;
  while (clock() < deadline) {
    await frame();
    if (clock() >= deadline) break;
    stableFrames = view.stationary && !view.updating ? stableFrames + 1 : 0;
    if (stableFrames === 3) return true;
  }
  return false;
}
