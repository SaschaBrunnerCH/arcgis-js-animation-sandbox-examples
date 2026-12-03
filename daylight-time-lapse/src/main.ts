import "@esri/calcite-components/main.css";
import "./style.css";

import "@arcgis/map-components/components/arcgis-home";
import "@arcgis/map-components/components/arcgis-scene";
import "@arcgis/map-components/components/arcgis-zoom";
import "@esri/calcite-components/components/calcite-button";
import "@esri/calcite-components/components/calcite-navigation";
import "@esri/calcite-components/components/calcite-navigation-logo";
import "@esri/calcite-components/components/calcite-shell";

import Camera from "@arcgis/core/Camera.js";
import Graphic from "@arcgis/core/Graphic.js";
import ArcGISMap from "@arcgis/core/Map.js";
import { watch, whenOnce } from "@arcgis/core/core/reactiveUtils.js";
import Polygon from "@arcgis/core/geometry/Polygon.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import Environment from "@arcgis/core/views/3d/environment/Environment.js";
import { createSun, setSun } from "./lighting.ts";
import buildings from "./brest-buildings.json";
import { footprint, positionAt } from "./site.ts";
import { advanceMinute, clockLabel, LAST_MINUTE, PRESETS, sunDate } from "./timeline.ts";

const scene = document.querySelector("arcgis-scene")!;
const playback = document.querySelector<HTMLElementTagNameMap["calcite-button"]>("#playback")!;
const reset = document.querySelector<HTMLElementTagNameMap["calcite-button"]>("#reset")!;
const time = document.querySelector<HTMLInputElement>("#time")!;
const shadows = document.querySelector<HTMLInputElement>("#shadows")!;
const clock = document.querySelector<HTMLTimeElement>("#clock")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const presets = [...document.querySelectorAll<HTMLButtonElement>("[data-preset]")];

const dayLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
document.querySelector("#day")!.textContent = dayLabel.format(sunDate(0));
document.querySelector("#range-start")!.textContent = clockLabel(sunDate(0));
document.querySelector("#range-end")!.textContent = clockLabel(sunDate(LAST_MINUTE));
time.max = String(LAST_MINUTE);

const spatialReference = SpatialReference.WGS84;
const buildingsLayer = new GraphicsLayer({
  title: "IGN BD TOPO® buildings · simplified extrusion",
  elevationInfo: { mode: "absolute-height" },
  graphics: buildings.flatMap((building) => building.polygons.map((polygon) => new Graphic({
    attributes: { id: building.id, heightMetres: building.height },
    geometry: new Polygon({ hasZ: true, rings: footprint(polygon), spatialReference }),
    symbol: {
      type: "polygon-3d",
      symbolLayers: [{
        type: "extrude",
        size: building.height,
        material: { color: building.height >= 20 ? "#be9a77" : "#d7bda2" },
        castShadows: true,
      }],
    },
  }))),
});

let minute = 0;
let frame: number | undefined;
let drawnMinute = -1;
const initialization = new AbortController();
const timeout = window.setTimeout(() => {
  unavailable("The 3D scene did not finish loading. Check WebGL2 and access to the ArcGIS SDK assets, then reload.");
}, 25_000);

function draw(nextMinute = minute) {
  minute = nextMinute;
  const rounded = Math.round(minute);
  const sun = scene.environment.lighting;
  if (sun.type !== "sun") {
    unavailable("Date-based SunLighting is unavailable in this 3D scene.");
    return;
  }
  const instant = setSun(sun, rounded, shadows.checked);
  if (sun.date.getTime() !== instant.getTime() || sun.directShadowsEnabled !== shadows.checked) {
    unavailable("The 3D scene could not apply the sun time or object-shadow setting.");
    return;
  }
  if (drawnMinute !== rounded) {
    drawnMinute = rounded;
    const label = clockLabel(instant);
    time.value = String(rounded);
    time.setAttribute("aria-valuetext", label);
    clock.dateTime = instant.toISOString();
    clock.textContent = label;
    for (const button of presets) {
      button.setAttribute("aria-pressed", String(PRESETS[button.dataset.preset as keyof typeof PRESETS] === rounded));
    }
  }
}

function pause(message: string) {
  if (frame !== undefined) cancelAnimationFrame(frame);
  frame = undefined;
  playback.textContent = "Play";
  playback.iconStart = "play";
  status.textContent = message;
}

function pausedMessage() {
  return reducedMotion.matches ? "Reduced motion: scrub to change the sun time." : "Paused. Scrub or play to change the sun time.";
}

function unavailable(message: string) {
  initialization.abort();
  clearTimeout(timeout);
  scene.dataset.state = "unavailable";
  pause(message);
  playback.disabled = reset.disabled = time.disabled = shadows.disabled = true;
  for (const button of presets) button.disabled = true;
}

function play() {
  if (drawnMinute === LAST_MINUTE) draw(0);
  if (scene.dataset.state !== "ready") return;
  const initial = minute;
  const start = performance.now();
  playback.textContent = "Pause";
  playback.iconStart = "pause";
  status.textContent = "Playing. Only the sun time changes.";

  function tick(now: number) {
    draw(advanceMinute(initial, now - start));
    if (scene.dataset.state !== "ready") return;
    if (minute === LAST_MINUTE) {
      pause("End of the sweep. Play again or scrub to another time.");
    } else {
      frame = requestAnimationFrame(tick);
    }
  }

  frame = requestAnimationFrame(tick);
}

async function prepare() {
  scene.viewingMode = "global";
  scene.spatialReference = spatialReference;
  scene.map = new ArcGISMap({ ground: { layers: [], surfaceColor: "#e5e0d1" }, layers: [buildingsLayer] });
  scene.environment = new Environment({ lighting: createSun(), atmosphereEnabled: false, starsEnabled: false });
  const [longitude, latitude, z] = positionAt(-73, -305, 290);
  scene.camera = new Camera({ position: { longitude, latitude, z, spatialReference }, heading: 13.5, tilt: 47, fov: 54 });
  scene.addEventListener("arcgisViewReadyError", () => {
    unavailable("The 3D scene could not load. This example needs a WebGL2-capable browser.");
  });

  await scene.viewOnReady();
  initialization.signal.throwIfAborted();
  const { view } = scene;
  watch(() => view.fatalError, (error) => {
    if (error) unavailable("The 3D rendering context stopped. Reload to try again.");
  }, { initial: true });

  const layerView = await view.whenLayerView(buildingsLayer);
  await whenOnce(() => !view.updating && !layerView.updating, { signal: initialization.signal });
  clearTimeout(timeout);
  draw();
  if (initialization.signal.aborted) return;

  scene.dataset.state = "ready";
  scene.inert = false;
  playback.disabled = reducedMotion.matches;
  reset.disabled = time.disabled = shadows.disabled = false;
  for (const button of presets) button.disabled = false;
  status.textContent = pausedMessage();
}

playback.addEventListener("click", () => {
  if (scene.dataset.state !== "ready" || reducedMotion.matches) return;
  if (frame !== undefined) pause(pausedMessage());
  else play();
});
time.addEventListener("input", () => {
  if (scene.dataset.state !== "ready") return;
  pause(pausedMessage());
  draw(time.valueAsNumber);
});
reset.addEventListener("click", () => {
  if (scene.dataset.state !== "ready") return;
  pause(pausedMessage());
  shadows.checked = true;
  draw(0);
});
for (const button of presets) button.onclick = () => {
  if (scene.dataset.state !== "ready") return;
  pause(pausedMessage());
  draw(PRESETS[button.dataset.preset as keyof typeof PRESETS]);
};
shadows.addEventListener("change", () => {
  if (scene.dataset.state === "ready") draw();
});
reducedMotion.addEventListener("change", () => {
  if (scene.dataset.state !== "ready") return;
  playback.disabled = reducedMotion.matches;
  if (reducedMotion.matches || frame === undefined) pause(pausedMessage());
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && frame !== undefined) pause(pausedMessage());
});

void prepare().catch((error: unknown) => {
  if (initialization.signal.aborted) return;
  unavailable("Could not start the 3D scene. Check WebGL2 and access to the ArcGIS SDK assets, then reload.");
  console.error(error);
});
