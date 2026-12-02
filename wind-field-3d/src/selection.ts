import { windSlice } from "./slices.ts";
import type { Month, WindSlice } from "./slices.ts";

export type SelectionState = { slice: WindSlice } & (
  { phase: "hidden" } |
  { phase: "loading" } |
  { phase: "ready"; missingTiles: boolean } |
  { phase: "error"; error: unknown }
);

function untilCancelled<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  const stopped = Promise.withResolvers<never>();
  const abort = () => stopped.reject(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  return Promise.race([work, stopped.promise]).finally(() => signal.removeEventListener("abort", abort));
}

export function createSelection(
  load: (slice: WindSlice, signal: AbortSignal) => Promise<boolean>,
  render: (state: SelectionState) => void,
  timeout = 20_000,
) {
  let active: AbortController | undefined;

  function cancel() {
    const previous = active;
    active = undefined;
    previous?.abort();
  }

  return {
    cancel,
    async select(month: Month, showTrails: boolean) {
      cancel();
      const slice = windSlice(month);
      if (!showTrails) {
        render({ phase: "hidden", slice });
        return;
      }

      const request = active = new AbortController();
      const { signal } = request;
      render({ phase: "loading", slice });
      const timer = setTimeout(() => {
        request.abort(new Error("Wind tiles or the 3D scene took too long to load."));
      }, timeout);
      try {
        const missingTiles = await untilCancelled(load(slice, signal), signal);
        if (active === request) render({ phase: "ready", slice, missingTiles });
      } catch (error) {
        if (active === request) {
          cancel();
          render({ phase: "error", slice, error });
        }
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
