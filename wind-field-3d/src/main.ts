import "./style.css";
import "@arcgis/map-components/components/arcgis-scene";
import "@esri/calcite-components/components/calcite-shell";
import Basemap from "@arcgis/core/Basemap.js";
import Camera from "@arcgis/core/Camera.js";
import ArcGISMap from "@arcgis/core/Map.js";
import esriConfig from "@arcgis/core/config.js";
import { watch, whenOnce } from "@arcgis/core/core/reactiveUtils.js";
import ImageryTileLayer from "@arcgis/core/layers/ImageryTileLayer.js";
import type Layer from "@arcgis/core/layers/Layer.js";
import TileLayer from "@arcgis/core/layers/TileLayer.js";
import DimensionalDefinition from "@arcgis/core/layers/support/DimensionalDefinition.js";
import type PixelBlock from "@arcgis/core/layers/support/PixelBlock.js";
import FlowRenderer from "@arcgis/core/renderers/FlowRenderer.js";
import ColorVariable from "@arcgis/core/renderers/visualVariables/ColorVariable.js";
import Environment from "@arcgis/core/views/3d/environment/Environment.js";
import ColorBackground from "@arcgis/core/webscene/background/ColorBackground.js";
import { createSelection } from "./selection.ts";
import type { SelectionState } from "./selection.ts";
import { initialMonth, windSlice } from "./slices.ts";
import type { Month, WindSlice } from "./slices.ts";

esriConfig.request.useIdentity = false;

const windService =
  "https://tiledimageservices.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/Global_Average_Wind_Speeds_Month_Altitude/ImageServer";
const drawOffsetMeters = 8_000;
const speedStops = [
  { value: 0, color: "#1b57a6" },
  { value: 20, color: "#007f87" },
  { value: 40, color: "#bc9117" },
  { value: 60, color: "#bf5025" },
  { value: 80, color: "#981c57" },
];

const stage = document.querySelector<HTMLElement>("#view")!;
const monthControl = document.querySelector<HTMLSelectElement>("#month")!;
const motion = document.querySelector<HTMLButtonElement>("#motion")!;
const retry = document.querySelector<HTMLButtonElement>("#retry")!;
const status = document.querySelector<HTMLElement>("#status")!;
const selected = document.querySelector<HTMLElement>("#selected")!;
const pressure = document.querySelector<HTMLElement>("#pressure")!;
const legend = document.querySelector<HTMLOListElement>("#speeds")!;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let month: Month = initialMonth;
let showTrails = !reducedMotion.matches;
document.querySelector("#offset")!.textContent = `${drawOffsetMeters.toLocaleString("en")} m`;
legend.style.setProperty("--ramp", speedStops.map(({ color }) => color).join(", "));
for (const { value } of speedStops) {
  const tick = document.createElement("li");
  tick.textContent = value === speedStops.at(-1)?.value ? `${value}+` : String(value);
  legend.append(tick);
}

const scene = document.querySelector("arcgis-scene")!;
const map = new ArcGISMap({
  basemap: new Basemap({
    baseLayers: [new TileLayer({
      url: "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer",
    })],
  }),
});
scene.map = map;
scene.viewingMode = "global";
scene.camera = new Camera({
  position: { longitude: -39, latitude: 43, z: 9_000_000 },
  heading: 0,
  tilt: 0,
});
scene.environment = new Environment({
  atmosphereEnabled: false,
  starsEnabled: false,
  lighting: { type: "virtual" },
  background: new ColorBackground({ color: [225, 235, 239, 1] }),
});

const selection = createSelection(loadWind, renderSelection);
class GraphicsError extends Error {}

const sceneReady = scene.viewOnReady().then(() => {
  const { view } = scene;
  view.ui.components = [];
  watch(() => view.fatalError, (error) => {
    if (!error || !showTrails || stage.dataset.phase === "loading") return;
    selection.cancel();
    renderSelection({ phase: "error", slice: windSlice(month), error: new GraphicsError("The 3D scene lost its graphics context. Retry or reload the page.") });
  });
  return view;
});
void sceneReady.catch(() => { /* The active selection reports scene initialization failures. */ });

async function loadWind(slice: WindSlice, signal: AbortSignal) {
  let startupTimer: ReturnType<typeof setTimeout> | undefined;
  const startupTimeout = new Promise<never>((_, reject) => {
    startupTimer = setTimeout(reject, 12_000);
  });
  const view = await Promise.race([sceneReady, startupTimeout])
    .catch(() => { throw new GraphicsError("The 3D scene did not start. Check that your browser supports WebGL2 and has graphics acceleration enabled, then reload or retry."); })
    .finally(() => clearTimeout(startupTimer));
  signal.throwIfAborted();
  if (view.fatalError) {
    view.tryFatalErrorRecovery();
    await whenOnce(() => !view.fatalError, { signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]) })
      .catch(() => { throw new GraphicsError("The 3D scene could not recover its graphics context. Reload the page or try a WebGL2-capable browser."); });
  }

  const layer = new ImageryTileLayer({
    url: windService,
    title: slice.label,
    elevationInfo: { mode: "absolute-height", offset: drawOffsetMeters },
    multidimensionalDefinition: slice.dimensions.map(value => new DimensionalDefinition(value)),
    renderer: new FlowRenderer({
      flowSpeed: 3,
      trailLength: 20,
      trailWidth: "2px",
      visualVariables: [new ColorVariable({ field: "Magnitude", stops: speedStops })],
    }),
  });

  // An idle layer view alone can also mean every tile failed. Observe this
  // layer's decoded tiles without changing the properties or data it renders.
  const fetchTile = layer.fetchTile.bind(layer);
  const attempted = Promise.withResolvers<void>();
  let usable = 0;
  let failed = false;
  layer.fetchTile = async (...args) => {
    const pending = () => !signal.aborted && !args[3]?.signal?.aborted;
    try {
      const result: { pixelBlock?: PixelBlock } | null = await fetchTile(...args);
      const block = result?.pixelBlock;
      if (pending() && block?.pixels?.length && block.validPixelCount !== 0) usable++;
      return result;
    } catch (error) {
      if (pending() && !failed) {
        failed = true;
        if (stage.dataset.phase === "ready") {
          renderSelection({ phase: "ready", slice, missingTiles: true });
        }
      }
      throw error;
    } finally {
      if (pending()) attempted.resolve();
    }
  };

  signal.addEventListener("abort", () => {
    map.remove(layer);
    layer.destroy();
  }, { once: true });
  map.add(layer);
  const layerView = await view.whenLayerView<Layer>(layer);
  if (layerView.spatialReferenceSupported === false) {
    throw new Error("The wind layer cannot render in this scene.");
  }
  await Promise.race([attempted.promise, whenOnce(() => view.fatalError, { signal })]);
  signal.throwIfAborted();
  await whenOnce(() => view.fatalError || (!layerView.updating && !view.updating), { signal });
  if (view.fatalError) throw new GraphicsError("The 3D scene lost its graphics context. Retry or reload the page.");
  if (layerView.suspended) throw new Error("The 3D scene could not render wind trails.");
  if (!usable) throw new Error("No usable wind tiles arrived.");
  return failed;
}

function renderSelection(state: SelectionState) {
  const { slice, phase } = state;
  stage.dataset.phase = phase;
  selected.textContent = slice.label;
  pressure.textContent = slice.pressure;
  motion.textContent = showTrails ? "Hide trails" : "Show trails";
  retry.hidden = !showTrails;
  if (phase === "ready") {
    stage.dataset.renderedMonth = String(slice.month);
    status.textContent = state.missingTiles
      ? "Wind data loaded, but some tiles did not load. Retry to request them again."
      : "Wind data loaded. If trails are missing, retry.";
  } else {
    delete stage.dataset.renderedMonth;
    status.textContent = phase === "hidden" ? "Trails hidden. The monthly average stays selected."
      : phase === "loading" ? `Loading ${slice.label}…`
      : state.error instanceof GraphicsError ? state.error.message
      : `${state.error instanceof Error ? state.error.message : "The wind field could not load."} Check your connection and retry.`;
  }
}

const refresh = () => void selection.select(month, showTrails);
monthControl.value = String(month);
monthControl.addEventListener("change", () => {
  month = monthControl.value === "7" ? 7 : 1;
  refresh();
});
motion.addEventListener("click", () => {
  showTrails = !showTrails;
  refresh();
});
retry.addEventListener("click", refresh);
reducedMotion.addEventListener("change", (event) => {
  if (event.matches && showTrails) {
    showTrails = false;
    refresh();
  }
});
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) selection.cancel();
});
refresh();
