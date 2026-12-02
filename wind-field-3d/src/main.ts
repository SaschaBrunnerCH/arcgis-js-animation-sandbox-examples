import "./style.css";
import "@arcgis/map-components/components/arcgis-scene";
import "@esri/calcite-components/components/calcite-shell";
import Basemap from "@arcgis/core/Basemap.js";
import Camera from "@arcgis/core/Camera.js";
import ArcGISMap from "@arcgis/core/Map.js";
import esriConfig from "@arcgis/core/config.js";
import { watch } from "@arcgis/core/core/reactiveUtils.js";
import TileLayer from "@arcgis/core/layers/TileLayer.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import Constraints from "@arcgis/core/views/3d/constraints/Constraints.js";
import Environment from "@arcgis/core/views/3d/environment/Environment.js";
import ColorBackground from "@arcgis/core/webscene/background/ColorBackground.js";
import { coordinateCameras } from "./camera-sync.ts";
import { bindTrailVisibility, createSelection } from "./selection.ts";
import type { SelectionState } from "./selection.ts";
import { windSlice } from "./slices.ts";
import type { Month } from "./slices.ts";
import { bindSwipe } from "./swipe.ts";
import { drawOffsetMeters, loadWind, speedStops } from "./wind-layer.ts";

esriConfig.request.useIdentity = false;

const stage = document.querySelector<HTMLElement>("#view")!;
const viewWait = document.querySelector<HTMLElement>("#view-wait")!;
const legend = document.querySelector<HTMLOListElement>("#speeds")!;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const waiting: Record<"January" | "July", "scene" | "loading" | "preparing" | undefined> = { January: "scene", July: "scene" };

function showLoading() {
  const months = (phase: "loading" | "preparing") =>
    (["January", "July"] as const).filter(month => waiting[month] === phase).join(" and ");
  const loading = months("loading");
  const preparing = months("preparing");
  const message = loading ? `Loading ${loading} wind data…`
    : preparing ? `Preparing ${preparing} wind trails…`
    : waiting.January || waiting.July ? "Opening the 3D scenes…" : "";
  viewWait.hidden = !message;
  if (viewWait.textContent !== message) viewWait.textContent = message;
}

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
const startupError = new GraphicsError("The 3D scene did not start. Check WebGL2 and graphics acceleration, then reload the page.");
const contextError = new GraphicsError("The 3D scene lost its graphics context. Reload the page.");

function createSide(month: Month, graphicsChanged: () => void, passiveSurface?: HTMLElement) {
  const name = month === 1 ? "January" : "July";
  const id = name.toLowerCase();
  const scene = document.querySelector<HTMLElementTagNameMap["arcgis-scene"]>(`#${id}`)!;
  const status = document.querySelector<HTMLElement>(`#status-${id}`)!;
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
  scene.aria = { label: "Interactive 3D wind globe" };

  let disposed = false;
  let view: SceneView | undefined;
  let sceneError: GraphicsError | undefined;
  let watchGraphics: { remove(): void } | undefined;
  let state: SelectionState = { phase: "hidden", slice };
  const render = () => {
    const { phase } = state;
    let message = phase === "hidden" ? "Trails hidden by your reduced-motion setting."
      : phase === "loading" ? "Loading wind tiles…"
      : phase === "preparing" ? "Preparing wind trails…"
      : phase === "ready" ? state.missingTiles ? "Some wind tiles did not load. Reload if tiles stay missing." : "Wind data loaded."
      : state.error instanceof GraphicsError ? state.error.message
      : `${state.error instanceof Error ? state.error.message : "The wind field could not load."} Check your connection and reload the page.`;
    const graphics = sceneError?.message ?? (!view && phase !== "error" ? "Opening the 3D scene…" : undefined);
    if (graphics) {
      message = phase === "hidden" ? `${graphics} ${message}` : graphics;
    }
    const text = `${name}: ${message}`;
    if (status.textContent !== text) status.textContent = text;
    status.dataset.phase = sceneError || phase === "error" ? "error" : phase;
    passiveSurface?.toggleAttribute("data-ready", Boolean(view && !sceneError));
    waiting[name] = sceneError ? undefined : !view ? "scene"
      : phase === "loading" || phase === "preparing" ? phase : undefined;
    showLoading();
  };
  const update = (next: SelectionState) => {
    state = next;
    render();
  };
  const selection = createSelection(async (slice, signal, reportMissingTile, reportPreparing) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(startupError), 12_000);
    });
    const readyView = await Promise.race([ready, timeout]).finally(() => clearTimeout(timer));
    if (readyView.fatalError) throw contextError;
    return loadWind(map, readyView, slice, signal, reportMissingTile, reportPreparing);
  }, update);

  const startupTimer = setTimeout(() => {
    sceneError = startupError;
    render();
    graphicsChanged();
  }, 12_000);
  const ready = scene.viewOnReady().then(() => {
    if (disposed) return scene.view;
    clearTimeout(startupTimer);
    const readyView = view = scene.view;
    readyView.ui.components = [];
    if (passiveSurface) readyView.navigation.gamepad.enabled = false;
    watchGraphics = watch(() => readyView.fatalError, error => {
      const hadError = Boolean(sceneError);
      sceneError = error ? contextError : undefined;
      if (error && (state.phase === "ready" || state.phase === "loading" || state.phase === "preparing")) {
        selection.cancel();
        update({ phase: "error", slice, error: contextError });
      } else {
        render();
      }
      graphicsChanged();
      if (!error && hadError && !reducedMotion.matches && state.phase === "error" && state.error instanceof GraphicsError) {
        void selection.select(month, true);
      }
    }, { initial: true });
    return readyView;
  }, () => {
    clearTimeout(startupTimer);
    if (!disposed) {
      sceneError = startupError;
      render();
      graphicsChanged();
    }
    throw startupError;
  });

  void ready.catch(() => { /* The side reports its scene initialization failure. */ });
  return {
    get health() { return { view, failed: Boolean(sceneError) }; },
    setInteractive(interactive: boolean) {
      const surface = passiveSurface ?? scene;
      surface.inert = !interactive;
      if (interactive) surface.removeAttribute("aria-hidden");
      else surface.setAttribute("aria-hidden", "true");
      if (view) view.navigation.gamepad.enabled = interactive;
    },
    setVisibility: (visible: boolean) => void selection.select(month, visible),
    dispose() {
      disposed = true;
      clearTimeout(startupTimer);
      watchGraphics?.remove();
      selection.cancel();
    },
  };
}

const setSwipeMode = bindSwipe(
  stage, document.querySelector<HTMLElement>("#divider")!, document.querySelector<HTMLInputElement>("#swipe")!,
);
const instructions = document.querySelector<HTMLElement>("#instructions")!;
const fallbackInstructions = document.querySelector<HTMLElement>("#fallback-instructions")!;
const cameras = coordinateCameras(mode => {
  july.setInteractive(mode === "compare" || mode === "july");
  january.setInteractive(mode === "january");
  setSwipeMode(mode);
  instructions.hidden = mode !== "compare";
  fallbackInstructions.hidden = mode === "compare";
  fallbackInstructions.textContent = mode === "january" ? "July’s 3D scene is unavailable. You can still navigate January."
    : mode === "july" ? "January’s 3D scene is unavailable. You can still navigate July."
    : mode === "unavailable" ? "The 3D comparison is unavailable. Check the scene status below." : "";
});
const graphicsChanged = () => cameras.update(july.health, january.health);
const july = createSide(7, graphicsChanged);
const january = createSide(1, graphicsChanged, document.querySelector<HTMLElement>("#january-mask")!);

const stopVisibility = bindTrailVisibility(reducedMotion, visible => {
  january.setVisibility(visible);
  july.setVisibility(visible);
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  stopVisibility();
  cameras.stop();
  january.dispose();
  july.dispose();
});
