import { windSlice } from "./slices.ts";
import type { Month, WindSlice } from "./slices.ts";

export type SelectionState = { slice: WindSlice } & (
  { phase: "hidden" } |
  { phase: "loading" } |
  { phase: "preparing" } |
  { phase: "ready"; missingTiles: boolean } |
  { phase: "error"; error: unknown }
);

export function bindTrailVisibility(
  preference: Pick<MediaQueryList, "matches" | "addEventListener" | "removeEventListener">,
  setVisible: (visible: boolean) => void,
) {
  const sync = () => setVisible(!preference.matches);
  preference.addEventListener("change", sync);
  sync();
  return () => preference.removeEventListener("change", sync);
}

function untilCancelled<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  const stopped = Promise.withResolvers<never>();
  const abort = () => stopped.reject(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  return Promise.race([work, stopped.promise]).finally(() => signal.removeEventListener("abort", abort));
}

export function createSelection(
  load: (slice: WindSlice, signal: AbortSignal, reportMissingTile: () => void, reportPreparing: () => void) => Promise<void>,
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
      const reportPreparing = () => {
        if (active !== request || signal.aborted) return;
        clearTimeout(timer);
        render({ phase: "preparing", slice });
      };
      let ready = false;
      let missingTiles = false;
      const reportMissingTile = () => {
        if (active !== request || signal.aborted || missingTiles) return;
        missingTiles = true;
        if (ready) render({ phase: "ready", slice, missingTiles });
      };
      try {
        await untilCancelled(load(slice, signal, reportMissingTile, reportPreparing), signal);
        if (active === request && !signal.aborted) {
          ready = true;
          render({ phase: "ready", slice, missingTiles });
        }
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
