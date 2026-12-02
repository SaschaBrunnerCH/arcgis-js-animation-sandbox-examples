import "./style.css";
import "@arcgis/core/assets/esri/themes/light/main.css";
import "@arcgis/map-components/components/arcgis-scene";
import ArcGISMap from "@arcgis/core/Map.js";
import Camera from "@arcgis/core/Camera.js";
import Graphic from "@arcgis/core/Graphic.js";
import esriConfig from "@arcgis/core/config.js";
import { watch } from "@arcgis/core/core/reactiveUtils.js";
import Point from "@arcgis/core/geometry/Point.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import SunLighting from "@arcgis/core/views/3d/environment/SunLighting.js";
import { createLava } from "./lava.ts";
import { PlumeNode, pointEmitter } from "./plume-node.ts";
import { createEruptionStyles, preset } from "./preset.ts";

esriConfig.assetsPath = new URL("./", document.baseURI).href;
esriConfig.request.useIdentity = false;

const scene = document.querySelector("arcgis-scene")!;
const play = document.querySelector<HTMLButtonElement>("#playback")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const nightToggle = document.querySelector<HTMLButtonElement>("#night")!;
const heightInput = document.querySelector<HTMLInputElement>("#eruption-height")!;
const powerInput = document.querySelector<HTMLInputElement>("#explosion-power")!;
const heightOutput = document.querySelector<HTMLOutputElement>("#height-percent")!;
const powerOutput = document.querySelector<HTMLOutputElement>("#power-percent")!;
const status = document.querySelector("#status")!;
const dayDate = "2025-06-15T11:00:00Z";
const nightDate = "2025-06-15T23:00:00Z";
const nightGlow = { intensity: 0.35 };

function readPercent(input: HTMLInputElement, output: HTMLOutputElement) {
  const value = input.valueAsNumber;
  output.value = `${value}%`;
  input.setAttribute("aria-valuetext", `${value} percent`);
  return value / 100;
}

function report(error: unknown, message = "The plume could not start. Check WebGL2 and your internet connection.") {
  console.error(error);
  status.textContent = message;
  play.textContent = "Play";
  play.disabled = reset.disabled = nightToggle.disabled = heightInput.disabled = powerInput.disabled = true;
}

async function setup() {
  const [longitude, latitude] = preset.source;
  const source = new Point({ longitude, latitude });
  const map = new ArcGISMap({ basemap: "satellite", ground: "world-elevation" });
  await map.ground.loadAll();
  const { geometry } = await map.ground.queryElevation(source, { noDataValue: NaN });
  const groundHeight = geometry.z;
  if (groundHeight === undefined || !Number.isFinite(groundHeight)) throw new Error("No terrain elevation at the plume source.");
  const z = groundHeight + 24;
  const lava = createLava(preset.lavaRoute, preset.lavaBranch);
  lava.glow.visible = false;
  const ventLight = new GraphicsLayer({
    title: "Illustrative vent glow",
    elevationInfo: { mode: "absolute-height" },
    graphics: [new Graphic({
      geometry: new Point({ longitude, latitude, z: groundHeight + 9 }),
      symbol: {
        type: "point-3d",
        symbolLayers: [{
          type: "object",
          resource: { primitive: "sphere" },
          width: 48,
          depth: 48,
          height: 24,
          material: { color: "#ff5a14", emissive: { strength: 3, source: "color" } },
        }],
      },
    })],
  });
  map.addMany([lava.layer, lava.glow, ventLight]);
  scene.camera = new Camera({
    position: new Point({
      longitude: preset.camera.longitude,
      latitude: preset.camera.latitude,
      z: groundHeight + preset.camera.height,
    }),
    heading: preset.camera.heading,
    tilt: preset.camera.tilt,
    fov: preset.camera.fov,
  });
  scene.map = map;
  await scene.componentOnReady();
  const { view } = scene;
  const { basemap } = map;
  if (!basemap) throw new Error("Could not initialize World Imagery.");
  const lighting = new SunLighting({
    cameraTrackingEnabled: false,
    date: dayDate,
  });
  view.environment.lighting = lighting;
  await Promise.all([view.when(), basemap.loadAll()]);
  await Promise.all([...basemap.baseLayers.toArray(), lava.layer, lava.glow, ventLight].map((layer) => view.whenLayerView(layer)));
  const anchor = [longitude, latitude, z] as const;
  const { styles, setControls } = createEruptionStyles();
  function updateEruption() {
    setControls(readPercent(heightInput, heightOutput), readPercent(powerInput, powerOutput));
  }
  updateEruption();
  const batches = [
    pointEmitter(view, anchor, styles.style, "ash"),
    pointEmitter(view, anchor, styles.ashBurst, "ash", 1_003),
    pointEmitter(view, anchor, styles.ventGlow, "flare", 2_003),
    pointEmitter(view, anchor, styles.ejecta, "rock", 4_001),
  ];

  let elapsed = 0;
  let start: number | undefined;
  let ready = false;
  let lavaFrame = 0;
  let night = false;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const clock = () => ({
    seconds: (elapsed + (start === undefined ? 0 : performance.now() - start)) / 1000,
    playing: start !== undefined,
    night,
  });
  function drawLava() {
    const { seconds, playing } = clock();
    const complete = lava.showAt(seconds);
    lavaFrame = playing && !complete ? requestAnimationFrame(drawLava) : 0;
  }
  function stopRendering(error: unknown, message?: string) {
    ready = false;
    start = undefined;
    cancelAnimationFrame(lavaFrame);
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
  const node = new PlumeNode(view, batches, clock, () => {
    ready = true;
    nightToggle.disabled = false;
    syncMotionPreference();
  }, stopRendering);
  node.requestRender();

  nightToggle.addEventListener("click", () => {
    night = !night;
    lighting.date = night ? nightDate : dayDate;
    lighting.glow = night ? nightGlow : null;
    lava.glow.visible = night;
    nightToggle.setAttribute("aria-pressed", String(night));
    node.requestRender();
  });

  function pause() {
    if (start === undefined) return;
    elapsed += performance.now() - start;
    start = undefined;
    cancelAnimationFrame(lavaFrame);
    drawLava();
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
        : "Ready. Select Play to emit particles.";
      node.requestRender();
    }
    play.disabled = reset.disabled = heightInput.disabled = powerInput.disabled = reducedMotion.matches;
  }
  reducedMotion.addEventListener("change", syncMotionPreference);
  function steerEruption() {
    updateEruption();
    node.requestRender();
  }
  heightInput.addEventListener("input", steerEruption);
  powerInput.addEventListener("input", steerEruption);
  play.addEventListener("click", () => {
    if (start !== undefined) {
      pause();
    } else {
      start = performance.now();
      drawLava();
      play.textContent = "Pause";
      status.textContent = "Playing. Particles move, grow, and fade.";
      node.requestRender();
    }
  });
  reset.addEventListener("click", () => {
    elapsed = 0;
    start = undefined;
    cancelAnimationFrame(lavaFrame);
    drawLava();
    play.textContent = "Play";
    status.textContent = "Reset. Select Play to emit particles.";
    node.requestRender();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !play.disabled) pause();
  });
}

void setup().catch(report);
