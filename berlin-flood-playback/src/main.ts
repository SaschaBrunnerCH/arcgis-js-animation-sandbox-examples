import "@esri/calcite-components/main.css";
import "./style.css";
import "@esri/calcite-components/components/calcite-shell";
import "@arcgis/map-components/components/arcgis-scene";
import ArcGISMap from "@arcgis/core/Map.js";
import Camera from "@arcgis/core/Camera.js";
import esriConfig from "@arcgis/core/config.js";
import { watch, whenOnce } from "@arcgis/core/core/reactiveUtils.js";
import Point from "@arcgis/core/geometry/Point.js";
import { renderCoordinateTransformAt } from "@arcgis/core/views/3d/webgl.js";
import Environment from "@arcgis/core/views/3d/environment/Environment.js";
import { buildGrid, paintDepth } from "./grid.ts";
import {
  DEPTH_SCALE, DRY, NO_DATA, decodeFixture, formatTime, selectSample, updateDepth,
  type Fixture, type Mode, type Sample,
} from "./playback.ts";
import { makeSite, spatialReference } from "./terrain.ts";
import { WaterNode } from "./water-node.ts";

esriConfig.request.useIdentity = false;

const scene = document.querySelector("arcgis-scene")!;
const canvas = document.querySelector<HTMLCanvasElement>("#depth")!;
const controls = document.querySelector<HTMLFieldSetElement>("#controls")!;
const play = document.querySelector<HTMLButtonElement>("#play")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const exact = document.querySelector<HTMLInputElement>("#exact")!;
const smooth = document.querySelector<HTMLInputElement>("#smooth")!;
const seek = document.querySelector<HTMLInputElement>("#time")!;
const readout = document.querySelector("#readout")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const preference = matchMedia("(prefers-reduced-motion: reduce)");

const modelSecondsPerSecond = 240;
const defaultMode: Mode = "smooth";
const lifetime = new AbortController();
let animation: number | undefined;
let mode: Mode = defaultMode;
let seconds = 0;
let current: Sample | undefined;

function pause() {
  if (animation !== undefined) cancelAnimationFrame(animation);
  animation = undefined;
}

function fail(message: string, error: unknown) {
  if (lifetime.signal.aborted) return;
  lifetime.abort();
  pause();
  controls.disabled = true;
  play.textContent = "Play";
  status.dataset.phase = "error";
  status.textContent = `${message} Reload to try again.`;
  console.error(message, error);
}

const color = (rgb: readonly number[]) => `rgb(${rgb.join(" ")})`;

async function setup(fixture: Fixture) {
  const grid = buildGrid(fixture);
  const drawDepth = paintDepth(canvas, fixture, grid);
  const centers = new Float32Array(fixture.domain.length);
  const depths = new Float32Array(grid.positions.length / 3);
  const last = fixture.seconds[fixture.seconds.length - 1];
  const options = { signal: lifetime.signal };
  let node: WaterNode | undefined;
  const timeout = window.setTimeout(
    () => fail("The 3D scene did not finish starting. Check that WebGL2 hardware acceleration is enabled.", new Error("Scene startup timeout.")),
    30_000,
  );
  lifetime.signal.addEventListener("abort", () => window.clearTimeout(timeout), { once: true });

  document.querySelector<HTMLElement>("#dry")!.style.backgroundColor = color(DRY);
  document.querySelector<HTMLElement>("#outside")!.style.backgroundColor = color(NO_DATA);
  const min = DEPTH_SCALE[0].meters;
  const max = DEPTH_SCALE[DEPTH_SCALE.length - 1].meters;
  document.querySelector("#dry-label")!.textContent = `Dry / ≤ ${min} m`;
  document.querySelector("#depth-range")!.textContent = `>${min}–${max} m`;
  const stops = DEPTH_SCALE.map(({ meters, rgb }) => `${color(rgb)} ${(meters - min) / (max - min) * 100}%`);
  document.querySelector<HTMLElement>("#water-scale")!.style.background = `linear-gradient(to right, ${stops.join(", ")})`;
  seek.max = String(last);
  document.querySelector("#stops")!.replaceChildren(...fixture.seconds.map((time) => new Option("", String(time))));

  function present(next: number) {
    seconds = Math.floor(next);
    const sample = selectSample(fixture.seconds, seconds, mode);
    if (sample.before !== current?.before || sample.after !== current?.after || sample.mix !== current?.mix) {
      updateDepth(fixture, sample, centers);
      grid.vertexDepth(centers, depths);
      drawDepth(depths);
      node?.depthChanged();
      current = sample;
    }

    const clock = formatTime(seconds);
    if (readout.textContent !== clock) {
      readout.textContent = clock;
      seek.setAttribute("aria-valuetext", `${clock} elapsed model time`);
    }
    seek.value = String(seconds);
    if (controls.disabled) return;
    const action = animation !== undefined ? "Pause" : seconds === last ? "Replay" : "Play";
    if (play.textContent !== action) play.textContent = action;
    play.disabled = preference.matches;
    const phase = preference.matches ? "Reduced motion: seek to compare stills."
      : animation !== undefined ? "Playing." : seconds === last ? "Complete. Holding the last frame." : "Paused.";
    const detail = sample.before !== sample.after ? "Smooth: interpolating between saved frames."
      : seconds === fixture.seconds[sample.before] || mode === "smooth" ? "At a saved model time."
        : "Exact: holding the preceding saved frame.";
    // Keep the live region quiet while the animation clock is running.
    const message = animation !== undefined ? `${phase} ${mode === "exact" ? "Exact frames." : "Visual interpolation."}` : `${phase} ${detail}`;
    if (status.textContent !== message) status.textContent = message;
  }

  present(0);
  seek.setAttribute("aria-valuetext", "00:00:00 elapsed model time");
  scene.addEventListener("webglcontextlost", (error) => {
    fail("The 3D scene lost its WebGL context.", error);
  }, { ...options, capture: true });
  const site = makeSite(grid, fixture);
  scene.spatialReference = spatialReference;
  scene.environment = new Environment({
    background: { type: "color", color: [...NO_DATA, 1] },
    starsEnabled: false,
    atmosphereEnabled: false,
    lighting: { type: "virtual" },
  });
  scene.map = new ArcGISMap({ ground: { layers: [], opacity: 0 }, layers: [site] });
  await scene.componentOnReady();
  lifetime.signal.throwIfAborted();
  const { view } = scene;
  view.addHandles(watch(() => view.fatalError, (error) => {
    if (error) fail("The 3D scene stopped rendering. Check that WebGL2 hardware acceleration is enabled.", error);
  }, { initial: true }));
  await view.when();
  lifetime.signal.throwIfAborted();
  view.camera = new Camera({
    position: new Point({ x: 68, y: -118, z: 88, spatialReference }),
    heading: 330,
    tilt: 60,
    fov: 54,
  });
  await view.whenLayerView(site);
  await whenOnce(() => !view.updating, options);
  lifetime.signal.throwIfAborted();
  view.addHandles(watch(() => view.size, ([width, height]) => {
    if (width <= 0 || height <= 0) return;
    const diagonal = Math.hypot(width, height);
    const halfAngle = Math.max(0.48 * diagonal / width, 0.32 * diagonal / height);
    scene.cameraFov = Math.min(115, Math.atan(halfAngle) * 360 / Math.PI);
  }, { initial: true }));

  const origin = renderCoordinateTransformAt(view, [0, 0, 0], spatialReference, new Float64Array(16));
  if (!origin) throw new Error("Could not register the water mesh in the local SceneView.");
  const syncMode = () => { (mode === "smooth" ? smooth : exact).checked = true; };
  node = new WaterNode(view, origin, grid, depths, () => {
    if (lifetime.signal.aborted) return;
    window.clearTimeout(timeout);
    syncMode();
    status.dataset.phase = "ready";
    controls.disabled = false;
    present(0);
  }, (error) => fail("The WebGL2 water pass could not draw.", error));
  node.requestRender();

  function hold() {
    pause();
    present(seconds);
  }

  seek.addEventListener("input", () => {
    pause();
    present(seek.valueAsNumber);
  }, options);
  for (const [radio, selected] of [[exact, "exact"], [smooth, "smooth"]] as const) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      mode = selected;
      present(seconds);
    }, options);
  }
  reset.addEventListener("click", () => {
    pause();
    mode = defaultMode;
    syncMode();
    present(0);
  }, options);
  play.addEventListener("click", () => {
    if (animation !== undefined) return hold();
    if (preference.matches) return;
    const initial = seconds === last ? 0 : seconds;
    const started = performance.now();
    const tick = (now: number) => {
      const next = Math.min(last, initial + Math.max(0, now - started) * modelSecondsPerSecond / 1000);
      animation = next < last ? requestAnimationFrame(tick) : undefined;
      present(next);
    };
    animation = requestAnimationFrame(tick);
    present(initial);
  }, options);
  preference.addEventListener("change", hold, options);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && animation !== undefined) hold();
  }, options);
  window.addEventListener("pagehide", hold, options);
}

async function start() {
  let fixture: Fixture;
  try {
    const { default: source } = await import("./berlin-depth.json");
    fixture = await decodeFixture(source);
  } catch (error) {
    fail("The Berlin I depth fixture could not be loaded or is invalid. Verification requires HTTPS or localhost.", error);
    return;
  }
  void setup(fixture).catch((error: unknown) => {
    fail("The depth views could not start. Check that WebGL2 hardware acceleration is enabled.", error);
  });
}

void start();
