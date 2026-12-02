import { watch } from "@arcgis/core/core/reactiveUtils.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import { enablePeople, peopleInput } from "./people.ts";
import { defaultPeople, duration } from "./tracks.ts";

const play = document.querySelector<HTMLButtonElement>("#play")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const time = document.querySelector<HTMLInputElement>("#time")!;
const current = document.querySelector<HTMLOutputElement>("#current-time")!;
const status = document.querySelector("#status")!;

export function showReplayError(error: unknown, detail = "The 3D scene could not start.") {
  console.error(error);
  status.textContent = `${detail} Reload this page to try again.`;
  play.textContent = "Play";
  play.disabled = reset.disabled = time.disabled = peopleInput.disabled = true;
}

export function enableReplay(view: SceneView, draw: (seconds: number, people: number) => void) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let seconds = 0;
  let people = defaultPeople;
  let from = 0;
  let frame = 0;
  let start: number | undefined;
  let failed = false;
  time.max = String(duration);

  function drawAt(value: number) {
    seconds = Math.min(value, duration);
    time.value = String(seconds);
    current.value = `${seconds.toFixed(1)} / ${duration} s`;
    draw(seconds, people);
  }

  function pause() {
    start = undefined;
    cancelAnimationFrame(frame);
    play.textContent = "Play";
  }

  function tick(now: number) {
    if (start === undefined) return;
    drawAt(from + Math.max(0, now - start) / 1000);
    if (seconds === duration) {
      pause();
      status.textContent = "End of replay.";
    } else {
      frame = requestAnimationFrame(tick);
    }
  }

  function onMotion() {
    if (failed) return;
    if (reduced.matches) pause();
    play.disabled = reduced.matches;
    status.textContent = reduced.matches ? "Reduced motion: drag the timeline to explore." : "Ready to replay.";
  }

  function onFatal(error: unknown) {
    if (!error) return;
    pause();
    failed = true;
    showReplayError(error, "The 3D scene stopped rendering.");
  }
  view.addHandles(watch(() => view.fatalError, onFatal));
  if (view.fatalError) {
    onFatal(view.fatalError);
    return onFatal;
  }

  time.addEventListener("input", () => {
    pause();
    drawAt(time.valueAsNumber);
    status.textContent = "Paused at the selected time.";
  });
  reset.addEventListener("click", () => {
    pause();
    drawAt(0);
    status.textContent = "Reset to the first observation.";
  });
  play.addEventListener("click", () => {
    if (start !== undefined) {
      pause();
      status.textContent = "Paused.";
      return;
    }
    if (seconds === duration) drawAt(0);
    from = seconds;
    start = performance.now();
    frame = requestAnimationFrame(tick);
    play.textContent = "Pause";
    status.textContent = "Playing replay.";
  });
  reduced.addEventListener("change", onMotion);
  view.addHandles({ remove: () => reduced.removeEventListener("change", onMotion) });
  reset.disabled = time.disabled = false;
  enablePeople((count) => {
    people = count;
    draw(seconds, people);
  });
  drawAt(0);
  onMotion();
  return onFatal;
}
