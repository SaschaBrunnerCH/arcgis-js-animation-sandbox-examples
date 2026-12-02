import "./style.css";
import "@arcgis/core/assets/esri/themes/light/main.css";
import "@arcgis/map-components/components/arcgis-scene";
import ArcGISMap from "@arcgis/core/Map.js";
import Camera from "@arcgis/core/Camera.js";
import esriConfig from "@arcgis/core/config.js";
import { watch } from "@arcgis/core/core/reactiveUtils.js";
import Multipoint from "@arcgis/core/geometry/Multipoint.js";
import SunLighting from "@arcgis/core/views/3d/environment/SunLighting.js";
import { createEmitter, createFlame, driftAtBearing } from "./emitter.ts";
import { PlumeNode, pointEmitter, type FlameMode } from "./plume-node.ts";
import { preset, sampleFireSegment } from "./preset.ts";

esriConfig.assetsPath = new URL("./", document.baseURI).href;
esriConfig.request.useIdentity = false;

const scene = document.querySelector("arcgis-scene")!;
const play = document.querySelector<HTMLButtonElement>("#playback")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const nightToggle = document.querySelector<HTMLButtonElement>("#night")!;
const status = document.querySelector("#status")!;
const wind = document.querySelector<HTMLInputElement>("#wind-direction")!;
const windBearing = document.querySelector("#wind-bearing")!;
const strength = document.querySelector<HTMLInputElement>("#wind-strength")!;
const windPercent = document.querySelector("#wind-percent")!;
const flameModeInput = document.querySelector<HTMLSelectElement>("#flame-mode")!;
const flameMotionInput = document.querySelector<HTMLInputElement>("#flame-motion")!;
const flamePercent = document.querySelector("#flame-percent")!;
const compass = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const dayDate = "2025-06-15T20:00:00Z";
const nightDate = "2025-06-16T08:00:00Z";
const previewSeconds = 2.8;

function readWind() {
  const degrees = wind.valueAsNumber;
  const percent = strength.valueAsNumber;
  const direction = compass[Math.round(degrees / 45) % compass.length];
  windBearing.textContent = `Toward ${direction} (${degrees}°)`;
  wind.setAttribute("aria-valuetext", `Toward ${direction}, ${degrees} degrees`);
  windPercent.textContent = `${percent}%`;
  strength.setAttribute("aria-valuetext", percent ? `${percent} percent` : "0 percent, no wind drift");
  return { degrees, multiplier: percent / 100 };
}

function readFlameMotion() {
  const percent = flameMotionInput.valueAsNumber;
  flamePercent.textContent = `${percent}%`;
  flameMotionInput.setAttribute("aria-valuetext", percent ? `${percent} percent` : "0 percent, steady flames");
  return percent / 100;
}

function readFlameMode(): FlameMode {
  const mode = flameModeInput.value;
  if (mode === "rising" || mode === "low" || mode === "gusts") return mode;
  throw new Error(`Unknown flame mode: ${mode}`);
}

function report(error: unknown, message = "The plume could not start. Check WebGL2 and your internet connection.") {
  console.error(error);
  status.textContent = message;
  play.textContent = "Play";
  play.disabled = reset.disabled = nightToggle.disabled = wind.disabled = strength.disabled = true;
  flameModeInput.disabled = flameMotionInput.disabled = true;
}

async function setup() {
  const map = new ArcGISMap({ basemap: "satellite", ground: "world-elevation" });
  await map.ground.loadAll();
  const sites = [
    ...preset.sources.map((site) => ({ ...site, onLine: false })),
    ...preset.fireLine.flatMap(sampleFireSegment).map((location) => ({
      location, rise: preset.lineSmoke.rise, speed: preset.lineSmoke.speed, onLine: true,
    })),
  ];
  const { geometry } = await map.ground.queryElevation(new Multipoint({
    spatialReference: { wkid: 4326 },
    points: sites.map(({ location }) => [...location]),
  }), { noDataValue: NaN });
  const sources = sites.map((site, index) => {
    const height = geometry.points[index]?.[2];
    if (!Number.isFinite(height)) throw new Error(`No terrain elevation at particle source ${index + 1}.`);
    return { ...site, height };
  });
  scene.camera = new Camera(preset.camera);
  scene.map = map;
  await scene.componentOnReady();
  const { view } = scene;
  const { basemap } = map;
  if (!basemap) throw new Error("Could not initialize World Imagery.");
  const lighting = new SunLighting({ cameraTrackingEnabled: false, date: dayDate });
  view.environment.lighting = lighting;
  await Promise.all([view.when(), basemap.loadAll()]);
  await Promise.all(basemap.baseLayers.toArray().map((layer) => view.whenLayerView(layer)));
  const { degrees, multiplier } = readWind();
  let flameMode = readFlameMode();
  let flameMotion = readFlameMotion();
  const emitters = sources.map(({ location: [lon, lat], height, rise, speed, onLine }, index) => {
    const style = { ...preset.style, ...(onLine ? preset.lineSmoke : {}), rise, drift: driftAtBearing(degrees, speed * multiplier) };
    const seed = index * 4_001;
    const smoke = pointEmitter(view, [lon, lat, height + (onLine ? 34 : 24)], createEmitter(style, seed));
    const scale = onLine ? 0.7 + 0.23 * Math.sin(index * 2.1) + 0.17 * Math.cos(index * 0.51) : 1;
    const diameter = preset.flame.diameter * scale;
    const flame = pointEmitter(view, [lon, lat, height], createFlame(diameter, preset.flame.opacity, seed));
    return { style, speed, batches: [smoke, flame] };
  });

  let elapsed = 0;
  let start: number | undefined;
  let ready = false;
  let night = false;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const clock = () => ({
    seconds: previewSeconds + (elapsed + (start === undefined ? 0 : performance.now() - start)) / 1000,
    playing: start !== undefined,
    flameMode,
    flameMotion,
    night,
  });
  function stopRendering(error: unknown, message?: string) {
    ready = false;
    start = undefined;
    report(error, message);
  }
  const reloadMessage = "The 3D scene stopped rendering. Reload this page to restart.";
  if (view.fatalError) {
    stopRendering(view.fatalError, reloadMessage);
    return;
  }
  view.addHandles(watch(() => view.fatalError, (error) => {
    if (error) stopRendering(error, reloadMessage);
  }));
  const node = new PlumeNode(view, emitters.flatMap(({ batches }) => batches), preset.style.color, clock, () => {
    ready = true;
    nightToggle.disabled = false;
    syncMotionPreference();
  }, stopRendering);
  node.requestRender();

  nightToggle.addEventListener("click", () => {
    night = !night;
    lighting.date = night ? nightDate : dayDate;
    nightToggle.setAttribute("aria-pressed", String(night));
    node.requestRender();
  });

  function pause() {
    if (start === undefined) return;
    elapsed += performance.now() - start;
    start = undefined;
    play.textContent = "Play";
    status.textContent = "Paused. Live particles hold their positions.";
    node.requestRender();
  }
  function syncMotionPreference() {
    if (!ready) return;
    if (reducedMotion.matches) {
      pause();
      status.textContent = "Playback is unavailable while reduced motion is enabled.";
    } else {
      status.textContent = elapsed > 0
        ? "Paused. Live particles hold their positions."
        : "Ready. Select Play to animate the fire and smoke.";
      node.requestRender();
    }
    play.disabled = reset.disabled = wind.disabled = strength.disabled = reducedMotion.matches;
    flameModeInput.disabled = flameMotionInput.disabled = reducedMotion.matches;
  }
  reducedMotion.addEventListener("change", syncMotionPreference);
  function updateWind() {
    const { degrees, multiplier } = readWind();
    for (const { style, speed } of emitters) style.drift = driftAtBearing(degrees, speed * multiplier);
    node.requestRender();
  }
  wind.addEventListener("input", updateWind);
  strength.addEventListener("input", updateWind);
  flameModeInput.addEventListener("change", () => {
    flameMode = readFlameMode();
    node.requestRender();
  });
  flameMotionInput.addEventListener("input", () => {
    flameMotion = readFlameMotion();
    node.requestRender();
  });
  play.addEventListener("click", () => {
    if (start !== undefined) {
      pause();
    } else {
      start = performance.now();
      play.textContent = "Pause";
      status.textContent = "Playing. Particles move, grow, and fade.";
      node.requestRender();
    }
  });
  reset.addEventListener("click", () => {
    elapsed = 0;
    start = undefined;
    play.textContent = "Play";
    status.textContent = "Reset. Select Play to animate the fire and smoke.";
    node.requestRender();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !play.disabled) pause();
  });
}

void setup().catch(report);
