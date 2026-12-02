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
import type SceneView from "@arcgis/core/views/SceneView.js";
import Constraints from "@arcgis/core/views/3d/constraints/Constraints.js";
import Environment from "@arcgis/core/views/3d/environment/Environment.js";
import ColorBackground from "@arcgis/core/webscene/background/ColorBackground.js";
import { followCamera } from "./camera-sync.ts";
import { createSelection } from "./selection.ts";
import type { SelectionState } from "./selection.ts";
import { windSlice } from "./slices.ts";
import type { Month, WindSlice } from "./slices.ts";
import { bindSwipe } from "./swipe.ts";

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
const motion = document.querySelector<HTMLButtonElement>("#motion")!;
const legend = document.querySelector<HTMLOListElement>("#speeds")!;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let showTrails = !reducedMotion.matches;
document.querySelector("#pressure")!.textContent = windSlice(1).pressure;
document.querySelector("#offset")!.textContent = `${drawOffsetMeters.toLocaleString("en")} m`;
legend.style.setProperty("--ramp", speedStops.map(({ color }) => color).join(", "));
for (const { value } of speedStops) {
  const tick = document.createElement("li");
  tick.textContent = value === speedStops.at(-1)?.value ? `${value}+` : String(value);
  legend.append(tick);
}

const openingCamera = new Camera({
  position: { longitude: -39, latitude: 43, z: 9_000_000 },
  heading: 0,
  tilt: 0,
});
const altitude = { min: 650_000, max: 36_000_000 };
const createEnvironment = () => new Environment({
  atmosphereEnabled: false,
  starsEnabled: false,
  lighting: { type: "virtual" },
  background: new ColorBackground({ color: [225, 235, 239, 1] }),
});

class GraphicsError extends Error {}
const startupError = new GraphicsError("The 3D scene did not start. Check WebGL2 and graphics acceleration, then retry or reload.");
const contextError = new GraphicsError("The 3D scene lost its graphics context. Retry or reload.");

function createSide(month: Month, passiveSurface?: HTMLElement) {
  const name = month === 1 ? "January" : "July";
  const id = name.toLowerCase();
  const scene = document.querySelector<HTMLElementTagNameMap["arcgis-scene"]>(`#${id}`)!;
  const status = document.querySelector<HTMLElement>(`#status-${id}`)!;
  const retry = document.querySelector<HTMLButtonElement>(`#retry-${id}`)!;
  const slice = windSlice(month);
  const map = new ArcGISMap({
    basemap: new Basemap({
      baseLayers: [new TileLayer({
        url: "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer",
      })],
    }),
  });

  scene.map = map;
  scene.viewingMode = "global";
  scene.camera = openingCamera.clone();
  scene.constraints = new Constraints({ altitude });
  scene.environment = createEnvironment();
  if (!passiveSurface) scene.aria = { label: "Interactive 3D wind globe" };

  let disposed = false;
  let sceneError: GraphicsError | undefined;
  let sceneOpened = false;
  let watchGraphics: { remove(): void } | undefined;
  let state: SelectionState = { phase: "hidden", slice };
  const render = () => {
    const { phase } = state;
    let message = phase === "hidden" ? "Trails hidden."
      : phase === "loading" ? "Loading wind tiles…"
      : phase === "ready" ? state.missingTiles ? "Some wind tiles did not load." : "Wind data loaded."
      : state.error instanceof GraphicsError ? state.error.message
      : `${state.error instanceof Error ? state.error.message : "The wind field could not load."} Check your connection and retry.`;
    if (phase !== "error" && (sceneError || !sceneOpened)) {
      const graphics = sceneError?.message ?? "Opening the 3D scene…";
      message = phase === "hidden" ? `${graphics} ${message}` : graphics;
    }
    const text = `${name}: ${message}`;
    if (status.textContent !== text) status.textContent = text;
    status.dataset.phase = sceneError || phase === "error" ? "error" : phase;
    retry.hidden = phase === "hidden" || phase === "loading";
    passiveSurface?.toggleAttribute("data-ready", sceneOpened && !sceneError);
  };
  const update = (next: SelectionState) => {
    state = next;
    render();
  };
  const selection = createSelection(async (slice, signal, reportMissingTile) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(startupError), 12_000);
    });
    const view = await Promise.race([ready, timeout]).finally(() => clearTimeout(timer));
    signal.throwIfAborted();
    if (view.fatalError) {
      view.tryFatalErrorRecovery();
      await whenOnce(() => !view.fatalError, { signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]) })
        .catch(() => { throw new GraphicsError("The 3D scene could not recover its graphics context. Reload or try a WebGL2-capable browser."); });
    }
    return loadWind(map, view, slice, signal, reportMissingTile);
  }, update);

  const startupTimer = setTimeout(() => {
    sceneError = startupError;
    render();
  }, 12_000);
  const ready = scene.viewOnReady().then(() => {
    const { view } = scene;
    if (disposed) return view;
    clearTimeout(startupTimer);
    sceneOpened = true;
    view.ui.components = [];
    if (passiveSurface) view.navigation.gamepad.enabled = false;
    watchGraphics = watch(() => view.fatalError, error => {
      sceneError = error ? contextError : undefined;
      if (error && state.phase === "ready") {
        selection.cancel();
        update({ phase: "error", slice, error: contextError });
      } else {
        render();
      }
    }, { initial: true });
    return view;
  }, () => {
    clearTimeout(startupTimer);
    if (!disposed) {
      sceneError = startupError;
      render();
    }
    throw startupError;
  });

  retry.addEventListener("click", () => void selection.select(month, showTrails));
  return {
    ready,
    setVisibility: () => void selection.select(month, showTrails),
    dispose() {
      disposed = true;
      clearTimeout(startupTimer);
      watchGraphics?.remove();
      selection.cancel();
    },
  };
}

async function loadWind(
  map: ArcGISMap, view: SceneView, slice: WindSlice, signal: AbortSignal, reportMissingTile: () => void,
) {
  signal.throwIfAborted();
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
  layer.fetchTile = async (...args) => {
    const pending = () => !signal.aborted && !args[3]?.signal?.aborted;
    try {
      const result: { pixelBlock?: PixelBlock } | null = await fetchTile(...args);
      const block = result?.pixelBlock;
      if (pending() && block?.pixels?.length && block.validPixelCount !== 0) usable++;
      return result;
    } catch (error) {
      if (pending()) reportMissingTile();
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
  await whenOnce(() => view.fatalError || !layerView.updating, { signal });
  if (view.fatalError) throw contextError;
  if (layerView.suspended) throw new Error("The 3D scene could not render wind trails.");
  if (!usable) throw new Error("No usable wind tiles arrived.");
}

const july = createSide(7);
const january = createSide(1, document.querySelector<HTMLElement>("#january-mask")!);
let watchCamera: { remove(): void } | undefined;
let disposed = false;
void Promise.all([july.ready, january.ready]).then(([source, target]) => {
  if (!disposed) watchCamera = followCamera(source, target);
}, () => { /* Each side reports its own scene initialization failure. */ });

bindSwipe(stage, document.querySelector<HTMLElement>("#divider")!, document.querySelector<HTMLInputElement>("#swipe")!);
const refresh = () => {
  motion.textContent = showTrails ? "Hide trails" : "Show trails";
  january.setVisibility();
  july.setVisibility();
};
motion.addEventListener("click", () => {
  showTrails = !showTrails;
  refresh();
});
reducedMotion.addEventListener("change", (event) => {
  if (event.matches && showTrails) {
    showTrails = false;
    refresh();
  }
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  watchCamera?.remove();
  january.dispose();
  july.dispose();
});
refresh();
