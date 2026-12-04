import "./config.ts";
import "./style.css";
import "@arcgis/map-components/components/arcgis-scene";
import ArcGISMap from "@arcgis/core/Map.js";
import Basemap from "@arcgis/core/Basemap.js";
import Camera from "@arcgis/core/Camera.js";
import Extent from "@arcgis/core/geometry/Extent.js";
import Point from "@arcgis/core/geometry/Point.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import ElevationLayer from "@arcgis/core/layers/ElevationLayer.js";
import GeoJSONLayer from "@arcgis/core/layers/GeoJSONLayer.js";
import VectorTileLayer from "@arcgis/core/layers/VectorTileLayer.js";
import fixture from "./thickness.json";
import releaseUrl from "./release.json?url";
import outlineUrl from "./observed-dense-outline.json?url";
import { addOverlay } from "./overlay.ts";
import { cellIndexAt, frameAt, thicknessAt } from "./replay.ts";

const LOOP_HOLD_MS = 850;
const spatialReference = new SpatialReference({ wkid: 2056 });
const { frames, grid } = fixture;
const [dx, , xmin, , dy, ymax] = grid.affine;
const extent = new Extent({
  xmin, xmax: xmin + dx * grid.width, ymin: ymax + dy * grid.height, ymax, spatialReference,
});
const sampleIndex = cellIndexAt(grid, 2784556, 1184386);
const duration = frames[frames.length - 1].elapsedSeconds;

const scene = document.querySelector("arcgis-scene")!;
const play = document.querySelector<HTMLButtonElement>("#play")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const seek = document.querySelector<HTMLInputElement>("#seek")!;
const speed = document.querySelector<HTMLSelectElement>("#speed")!;
const loop = document.querySelector<HTMLInputElement>("#loop")!;
const observedToggle = document.querySelector<HTMLInputElement>("#observed")!;
const home = document.querySelector<HTMLButtonElement>("#home")!;
const readout = document.querySelector<HTMLOutputElement>("#model-time")!;
const thickness = document.querySelector<HTMLElement>("#sample")!;
const status = document.querySelector<HTMLElement>("#status")!;
const summary = document.querySelector<HTMLElement>("#run-summary")!;

const camera = new Camera({
  position: new Point({
    x: 2787718.4834010922,
    y: 1184869.9453662883,
    z: 3029.5871799863644,
    spatialReference,
  }),
  heading: 266.47269901007803,
  tilt: 68.8490171429953,
});

function homeCamera() {
  const home = camera.clone();
  const { width, height } = scene.getBoundingClientRect();
  const aspect = width / height;
  const referenceAspect = 1.9;
  if (height > 0 && aspect > referenceAspect) {
    // ArcGIS reports diagonal FOV. Preserve the vertical angle in short, wide scenes.
    const diagonal = Math.tan(home.fov * Math.PI / 360) * Math.hypot(aspect, 1) / Math.hypot(referenceAspect, 1);
    home.fov = Math.min(100, Math.atan(diagonal) * 360 / Math.PI);
  }
  return home;
}

function outline(url: string, title: string, color: string, style: "solid" | "dash") {
  return new GeoJSONLayer({
    url, title,
    elevationInfo: { mode: "on-the-ground" },
    renderer: {
      type: "simple",
      symbol: { type: "simple-fill", style: "none", outline: { color, width: 2, style } },
    },
  });
}

async function setup() {
  if (sampleIndex === undefined) throw new Error("The control cell is outside the model grid.");
  const controlCell = sampleIndex;
  const terrain = new ElevationLayer({
    url: "https://tiles.arcgis.com/tiles/oPre3pOfRfefL8y0/arcgis/rest/services/elevation_suisse/ImageServer",
    title: "LV95 Swiss Terrain 3D",
  });
  const basemapLayer = new VectorTileLayer({
    portalItem: { id: "2345743b15e04215aac3845d67b556da" },
  });
  const release = outline(releaseUrl, "Model release areas", "#8c3409", "solid");
  const observed = outline(outlineUrl, "Observed dense-flow outline", "#852888", "dash");
  observed.visible = observedToggle.checked;
  summary.textContent = `${frames.length} saved states from release to the solver's stopping point at ${duration.toFixed(2)} s.`;
  scene.spatialReference = spatialReference;
  scene.camera = homeCamera();
  const map = new ArcGISMap({
    basemap: new Basemap({ baseLayers: [basemapLayer], title: "LV95 Swiss Light Gray Canvas" }),
    ground: { layers: [terrain] },
    layers: [release, observed],
  });
  scene.map = map;

  await Promise.all([scene.viewOnReady(), terrain.load(), basemapLayer.load(), release.load(), observed.load()]);
  if (scene.view.viewingMode !== "local" || scene.view.spatialReference.wkid !== 2056) {
    throw new Error("The scene did not open in local LV95 mode.");
  }
  const overlay = await addOverlay(map, terrain, extent);
  await scene.view.whenLayerView(overlay.layer);

  let visibleFrame = -1;
  function showFrame(index: number) {
    if (index !== visibleFrame) {
      overlay.draw(index);
      visibleFrame = index;
    }
    const frame = frames[index];
    seek.value = String(index);
    const timeLabel = `${frame.elapsedSeconds.toFixed(2)} s`;
    seek.setAttribute("aria-valuetext", `${timeLabel} model time`);
    readout.value = timeLabel;
    thickness.textContent = `${thicknessAt(frame, controlCell).toFixed(3)} m`;
  }

  let elapsed = 0;
  let playbackRate = Number(speed.value);
  let lastUpdate = 0;
  let restartAt: number | undefined;
  let animationId: number | undefined;

  function updateTime(now: number) {
    const time = Math.max(lastUpdate, now);
    elapsed = Math.min(duration, elapsed + (time - lastUpdate) * playbackRate / 1000);
    lastUpdate = time;
    const index = frameAt(frames, elapsed);
    if (index !== visibleFrame) showFrame(index);
  }

  function pause() {
    if (animationId !== undefined) cancelAnimationFrame(animationId);
    animationId = undefined;
    restartAt = undefined;
    play.textContent = elapsed === duration ? "Replay" : "Play";
    status.textContent = elapsed === duration ? "Reached the last saved state." : "Paused.";
  }

  function tick(now: number) {
    if (restartAt !== undefined) {
      if (!loop.checked) {
        pause();
        return;
      }
      if (now >= restartAt) {
        restartAt = undefined;
        elapsed = 0;
        lastUpdate = now;
        showFrame(0);
      }
    } else {
      updateTime(now);
      if (elapsed === duration) {
        if (!loop.checked) {
          pause();
          return;
        }
        restartAt = now + LOOP_HOLD_MS;
      }
    }
    animationId = requestAnimationFrame(tick);
  }

  function seekTo(index: number) {
    elapsed = frames[index].elapsedSeconds;
    pause();
    showFrame(index);
  }

  play.addEventListener("click", () => {
    if (animationId !== undefined) {
      updateTime(performance.now());
      pause();
      return;
    }
    if (elapsed === duration) seekTo(0);
    lastUpdate = performance.now();
    play.textContent = "Pause";
    status.textContent = `Playing at ${playbackRate}x model speed.`;
    animationId = requestAnimationFrame(tick);
  });
  speed.addEventListener("change", () => {
    if (animationId !== undefined) updateTime(performance.now());
    playbackRate = Number(speed.value);
    if (animationId !== undefined) status.textContent = `Playing at ${playbackRate}x model speed.`;
  });
  reset.addEventListener("click", () => seekTo(0));
  seek.addEventListener("input", () => seekTo(Number(seek.value)));
  observedToggle.addEventListener("change", () => { observed.visible = observedToggle.checked; });
  home.addEventListener("click", () => { scene.camera = homeCamera(); });
  seek.max = String(frames.length - 1);
  showFrame(0);
  for (const control of [play, reset, seek, speed, loop, observedToggle, home]) control.disabled = false;
  status.textContent = "Ready. Select Play or choose a saved time.";
}

void setup().catch((error: unknown) => {
  status.textContent = "The scene could not start. Check your connection to ArcGIS Online and WebGL2 support.";
  console.error(error);
});
