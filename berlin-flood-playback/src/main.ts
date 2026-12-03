import "@esri/calcite-components/main.css";
import "./style.css";
import "@esri/calcite-components/components/calcite-shell";
import "@arcgis/map-components/components/arcgis-scene";
import WebScene from "@arcgis/core/WebScene.js";
import esriConfig from "@arcgis/core/config.js";
import { isAbortError } from "@arcgis/core/core/promiseUtils.js";
import { on, watch, whenOnce } from "@arcgis/core/core/reactiveUtils.js";
import type { RequestInterceptor } from "@arcgis/core/request/types.js";
import { buildGrid, paintDepth } from "./grid.ts";
import {
  DEPTH_SCALE, DRY, NO_DATA, decodeFixture, formatTime, selectSample, updateDepth,
  type Fixture, type Mode, type Sample,
} from "./playback.ts";
import { cropTarget, registerCrop, waterGeometry } from "./terrain.ts";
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
const sceneItem = "037cceb0e24440179dbd00846d2a8c4f";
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
  const depths = new Float32Array(grid.positions.length / 2);
  const last = fixture.seconds[fixture.seconds.length - 1];
  const options = { signal: lifetime.signal };
  let node: WaterNode | undefined;
  let starting = "The public Esri WebScene did not load.";
  const timeout = window.setTimeout(
    () => fail(starting, new Error("Scene startup timeout.")),
    45_000,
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
  const map = new WebScene({ portalItem: { id: sceneItem } });
  let crop: Awaited<ReturnType<typeof registerCrop>>;
  let target: Awaited<ReturnType<typeof cropTarget>>;
  try {
    await map.load(options);
    starting = "Esri terrain did not load for the Berlin crop.";
    await map.ground.loadAll();
    starting = "The public Esri WebScene did not load.";
    await map.loadAll();
    const basemap = map.basemap?.baseLayers.find((layer) => layer.type === "vector-tile" && layer.visible);
    const buildings = map.allLayers.find((layer) => layer.title === "OpenStreetMap 3D Buildings"
      && layer.type === "scene" && layer.visible);
    if (!basemap || !buildings) throw new Error("The Esri WebScene is missing its public basemap or buildings.");
    lifetime.signal.throwIfAborted();
    starting = "Esri terrain did not load for the Berlin crop.";
    crop = await registerCrop(fixture, grid);
    target = await cropTarget(map.ground, crop.extent, lifetime.signal);
  } catch (error) {
    fail(starting, error);
    return;
  }
  lifetime.signal.throwIfAborted();
  // Layer metadata can load even when the SDK cannot fetch the tiles it needs to draw.
  const displayRequests: RequestInterceptor = {
    urls: [
      /\/OpenStreetMap3D_Buildings_v1\/SceneServer\/layers\/0\/(?:nodepages|nodes)\//i,
      /\/OpenStreetMap_v2\/VectorTileServer\/tile\//i,
    ],
    error(error) {
      if (!isAbortError(error)) fail("The public Esri scene display resources could not be loaded.", error);
    },
  };
  const interceptors = esriConfig.request.interceptors;
  const stopCheckingDisplay = () => {
    const index = interceptors.indexOf(displayRequests);
    if (index >= 0) interceptors.splice(index, 1);
  };
  interceptors.push(displayRequests);
  lifetime.signal.addEventListener("abort", stopCheckingDisplay, { once: true });
  starting = "The 3D scene could not start. Check that WebGL2 hardware acceleration is enabled.";
  scene.map = map;
  await scene.componentOnReady();
  lifetime.signal.throwIfAborted();
  const { view } = scene;
  view.addHandles(watch(() => view.fatalError, (error) => {
    if (error) fail("The 3D scene stopped rendering. Check that WebGL2 hardware acceleration is enabled.", error);
  }, { initial: true }));
  await view.when();
  lifetime.signal.throwIfAborted();
  starting = "The public Esri scene layers could not be displayed.";
  async function fitCrop() {
    await view.goTo({ target, heading: 330, tilt: 60 }, { animate: false, signal: lifetime.signal });
    const [width, height] = view.size;
    const fill = Math.max(...target.map((point) => {
      const screen = view.toScreen(point);
      if (!screen) throw new Error("Could not frame the Berlin crop.");
      return Math.max(Math.abs(2 * screen.x / width - 1), Math.abs(2 * screen.y / height - 1));
    }));
    const camera = view.camera.clone();
    // The perspective slopes scale with tan(fov / 2); leave a margin around the actual crop.
    camera.fov = 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * fill / 0.86) * 180 / Math.PI;
    view.camera = camera;
    return { camera: view.camera.clone(), width, height };
  }
  let fitted: Awaited<ReturnType<typeof fitCrop>>;
  try {
    fitted = await fitCrop();
    await Promise.all(map.allLayers.filter((layer) => layer.visible).map((layer) => view.whenLayerView(layer)));
  } catch (error) {
    fail(starting, error);
    return;
  }
  starting = "The displayed Esri terrain did not become ready for the Berlin crop.";
  await whenOnce(() => !view.updating && !view.groundView?.updating && !!view.groundView?.elevationSampler, options);
  lifetime.signal.throwIfAborted();

  const geometry = waterGeometry(view, crop.vertices, crop.extent);
  if (!geometry.sample(view.groundView.elevationSampler!, true)) {
    fail(starting, new Error("Displayed terrain is missing elevations within the crop."));
    return;
  }
  let resample: number | undefined;
  const refreshGround = () => {
    if (resample !== undefined) return;
    resample = requestAnimationFrame(() => {
      resample = undefined;
      try {
        const sampler = view.groundView.elevationSampler;
        if (sampler && geometry.sample(sampler)) node?.groundChanged();
      } catch (error) {
        fail("The displayed Esri terrain could not update the water surface.", error);
      }
    });
  };
  const followGround = on(() => view.groundView.elevationSampler, "changed", refreshGround);
  const settledGround = watch(() => view.stationary && !view.groundView.updating, (settled) => {
    if (settled) refreshGround();
  });
  lifetime.signal.addEventListener("abort", () => {
    followGround.remove();
    settledGround.remove();
    if (resample !== undefined) cancelAnimationFrame(resample);
  }, { once: true });
  starting = "The WebGL2 water pass did not finish starting.";
  const syncMode = () => { (mode === "smooth" ? smooth : exact).checked = true; };
  node = new WaterNode(view, geometry, grid.indices, depths, preference, () => {
    if (lifetime.signal.aborted) return;
    window.clearTimeout(timeout);
    stopCheckingDisplay();
    syncMode();
    status.dataset.phase = "ready";
    controls.disabled = false;
    present(0);
  }, (error) => fail("The WebGL2 water pass could not draw.", error));
  node.redraw();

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
    if (fitted.width === view.width && fitted.height === view.height) {
      view.camera = fitted.camera.clone();
      return;
    }
    void fitCrop().then((next) => {
      fitted = next;
    }).catch((error: unknown) => {
      if (!(error instanceof Error && error.name === "AbortError")) fail("The Berlin camera could not be reset.", error);
    });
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
