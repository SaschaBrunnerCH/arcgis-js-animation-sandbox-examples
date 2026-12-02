const duration = 1500;
const maxFrameStep = 125;

// excerpt:start
const floorSpacing = 5; // metres of extra separation per level

export function explodedTranslation(
  rest: readonly [number, number, number],
  floor: number,
  progress: number,
): [number, number, number] {
  const [x, y, z] = rest;
  return [x, y, z + floor * floorSpacing * progress];
}
// excerpt:end

interface Clock {
  now: () => number;
  request: (tick: FrameRequestCallback) => number;
  cancel: (frame: number) => void;
}

export function createExplodeMotion(
  draw: (progress: number, target: 0 | 1 | null) => void,
  clock: Clock = {
    now: () => performance.now(),
    request: (tick) => requestAnimationFrame(tick),
    cancel: (frame) => cancelAnimationFrame(frame),
  },
) {
  let progress = 0;
  let frame: number | undefined;
  const cancel = () => {
    if (frame !== undefined) clock.cancel(frame);
    frame = undefined;
  };

  function seek(value: number) {
    cancel();
    progress = Math.max(0, Math.min(1, value));
    draw(progress, null);
  }

  function animate(target: 0 | 1, reducedMotion: boolean) {
    if (reducedMotion || progress === target) {
      seek(target);
      return;
    }

    cancel();
    const from = progress;
    let previous = clock.now();
    let elapsed = 0;
    const travelTime = duration * Math.abs(target - from);
    const tick: FrameRequestCallback = (now) => {
      // Keep the transition visible after a stalled frame or a hidden tab.
      elapsed += Math.max(0, Math.min(now - previous, maxFrameStep));
      previous = now;
      const t = elapsed / travelTime;
      if (t >= 1) {
        frame = undefined;
        seek(target);
      } else {
        const eased = t * t * (3 - 2 * t);
        progress = from + (target - from) * eased;
        draw(progress, target);
        frame = clock.request(tick);
      }
    };
    draw(progress, target);
    frame = clock.request(tick);
  }

  return { seek, animate, cancel };
}
