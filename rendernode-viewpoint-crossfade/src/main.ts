import "./style.css";
import "@arcgis/map-components/components/arcgis-scene";
import ArcGISMap from "@arcgis/core/Map.js";
import Basemap from "@arcgis/core/Basemap.js";
import esriConfig from "@arcgis/core/config.js";
import { watch } from "@arcgis/core/core/reactiveUtils.js";
import IntegratedMesh3DTilesLayer from "@arcgis/core/layers/IntegratedMesh3DTilesLayer.js";
import type Layer from "@arcgis/core/layers/Layer.js";
import TileLayer from "@arcgis/core/layers/TileLayer.js";
import VirtualLighting from "@arcgis/core/views/3d/environment/VirtualLighting.js";
import { bookmarks, goToBookmark, initialCamera } from "./bookmarks.ts";
import type { Place } from "./bookmarks.ts";
import { mountEffectPicker } from "./effect-picker.ts";
import { Deadline, JumpController, within } from "./jump.ts";
import type { Outcome } from "./jump.ts";
import { effectIds, effects, isEffectId } from "./presets.ts";
import type { EffectId } from "./presets.ts";
import { ViewpointTransition } from "./transition-node.ts";

const scene = document.querySelector("arcgis-scene")!;
const stage = document.querySelector<HTMLElement>("#view")!;
const controls = document.querySelector<HTMLFieldSetElement>("#settings")!;
const select = document.querySelector<HTMLSelectElement>("#effect")!;
const duration = document.querySelector<HTMLInputElement>("#duration")!;
const seconds = document.querySelector<HTMLOutputElement>("#seconds")!;
const play = document.querySelector<HTMLButtonElement>("#replay")!;
const overview = document.querySelector<HTMLButtonElement>("#overview")!;
const caption = document.querySelector("#place")!;
const viewWait = document.querySelector<HTMLElement>("#view-wait")!;
const status = document.querySelector<HTMLElement>("#status")!;
const attribution = document.querySelector("#attribution")!;
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const lifetime = new AbortController();

const firstPlace = "domplein";
let current: Place | undefined;
let lastComparison: Exclude<Place, "overview"> = firstPlace;
let movedDuringJump = false;
let controller: JumpController | undefined;
let usable = false;
let lost = false;
let busy = false;
let viewDestroyed = false;

const groups = new Map<string, HTMLOptGroupElement>();
for (const id of effectIds) {
  const { family, label } = effects[id];
  let group = groups.get(family);
  if (!group) {
    group = document.createElement("optgroup");
    group.label = family;
    groups.set(family, group);
    select.append(group);
  }
  group.append(new Option(label, id));
}
select.value = "crossfade";
const closePicker = mountEffectPicker(select, document.querySelector<HTMLButtonElement>("#effect-trigger")!,
  document.querySelector<HTMLElement>("#effect-options")!);
duration.addEventListener("input", () => { seconds.value = `${duration.valueAsNumber.toFixed(2)} s`; });
const nextPlace = () => lastComparison === "domplein" ? "lepelenburg" : "domplein";

play.addEventListener("click", () => void jump(nextPlace()));
overview.addEventListener("click", () => void jump("overview"));

function report(phase: string, message: string) {
  status.dataset.phase = phase;
  status.textContent = message;
  viewWait.hidden = phase !== "holding";
}

function updateControls() {
  const locked = !usable || lost || busy || viewDestroyed;
  controls.disabled = locked;
  if (locked) closePicker?.();
  scene.inert = !usable || busy || viewDestroyed;
}

function updateCaption() {
  const label = current ? bookmarks[current].label : "Current view";
  caption.textContent = label;
  if (current) stage.dataset.place = current;
  else delete stage.dataset.place;
  play.textContent = `Play ${label} → ${bookmarks[nextPlace()].label}`;
  overview.disabled = current === "overview";
}

function describe(result: Outcome, place: Place, effect: EffectId) {
  const label = bookmarks[place].label;
  if (result.kind === "played") return `At ${label} · ${effects[effect].label} complete.`;
  if (result.kind === "cut") return `At ${label} · direct cut to the live scene.`;
  if (result.kind === "reduced-motion") return `At ${label} · reduced-motion cut to the live scene.`;
  if (result.kind === "settle-timeout") return "Transition incomplete. Showing the live scene while tiles finish loading.";
  if (result.kind === "effect-unavailable") {
    console.warn("GPU effect unavailable; showing the live scene.", result.error);
    return `${effects[effect].label} unavailable; cut to the live scene.`;
  }
  if (result.kind === "interrupted") {
    const reason = result.error instanceof Error ? result.error.message : "The camera could not move.";
    return `Transition interrupted: ${reason}`;
  }
  if (result.kind === "cleanup-failed") {
    console.warn("GPU transition cleanup failed.", result.error);
    return "Could not finish cleaning up the GPU transition.";
  }
  return "";
}

async function jump(place: Place) {
  if (!controller || !usable || lost || busy || viewDestroyed || current === place) return;
  const effect = isEffectId(select.value) ? select.value : "crossfade";
  const durationMs = duration.valueAsNumber * 1000;
  busy = true;
  movedDuringJump = false;
  updateControls();
  try {
    const result = await controller.jump(place, effect, durationMs, motion.matches);
    if (!lifetime.signal.aborted && !viewDestroyed && !lost) report(result.kind, describe(result, place, effect));
  } finally {
    if (movedDuringJump) current = undefined;
    busy = false;
    updateCaption();
    updateControls();
  }
}

function frame(signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      cancelAnimationFrame(id);
      reject(signal.reason);
    };
    const id = requestAnimationFrame(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    });
    signal.addEventListener("abort", abort, { once: true });
  });
}

updateControls();
motion.addEventListener("change", (event) => {
  if (event.matches) controller?.reduceMotion();
}, { signal: lifetime.signal });
window.addEventListener("pagehide", (event) => {
  controller?.interrupt("The page was closed.", false);
  if (!event.persisted) lifetime.abort();
});

async function start() {
  esriConfig.request.useIdentity = false;
  const mesh = new IntegratedMesh3DTilesLayer({ portalItem: { id: "8659b0469b684ff7bdef26ab7740b7d1" } });
  scene.map = new ArcGISMap({
    basemap: new Basemap({
      baseLayers: [new TileLayer({ url: "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer" })],
    }),
    ground: "world-elevation",
    layers: [mesh],
  });
  scene.viewingMode = "global";
  scene.camera = initialCamera();

  const { signal } = lifetime;
  const { view, layer } = await within(signal, 25000, "The scene or Utrecht mesh did not load in time.", async (startup) => {
    await scene.viewOnReady();
    startup.throwIfAborted();
    const view = scene.view;
    view.environment.lighting = new VirtualLighting();
    view.ui.components = [];
    const layer = await view.whenLayerView<Layer>(mesh);
    startup.throwIfAborted();
    return { view, layer };
  });

  const settle = async (step: AbortSignal) => {
    let steady = 0;
    while (steady < 3) {
      await frame(step);
      steady = view.stationary && !view.updating && !layer.updating ? steady + 1 : 0;
    }
  };
  controller = new JumpController({
    hold: (effect, durationMs) =>
      new ViewpointTransition(view, effect, durationMs, (message, redraw) => controller?.interrupt(message, redraw)),
    navigate: (place, step) => goToBookmark(view, place, step),
    settle,
    arrived: (place) => {
      movedDuringJump = false;
      current = place;
      if (place !== "overview") lastComparison = place;
    },
    phase: (phase) => {
      if (phase === "capturing") report(phase, "Holding the outgoing GPU frame…");
      if (phase === "holding") {
        viewWait.textContent = "Opening the destination…";
        report(phase, "Opening the destination viewpoint…");
      }
      if (phase === "playing") report(phase, "Playing the GPU transition…");
    },
  });

  view.addHandles({
    remove() {
      viewDestroyed = true;
      controller?.interrupt("The SceneView was destroyed.", false);
      if (!signal.aborted) report("interrupted", "The SceneView was destroyed. Reload to restart it.");
      updateControls();
    },
  }, "bookmark-view-lifetime");
  const handles = [
    watch(() => {
      const camera = view.camera;
      return camera && [camera.position?.x, camera.position?.y, camera.position?.z, camera.heading, camera.tilt, camera.fov];
    }, () => {
      if (!usable || viewDestroyed) return;
      if (busy) {
        movedDuringJump = true;
        return;
      }
      if (!current) return;
      current = undefined;
      updateCaption();
      if (!lost && ["ready", "played", "cut", "reduced-motion"].includes(status.dataset.phase ?? "")) {
        report("ready", "Navigating freely. Play to return to the bookmark comparison.");
      }
    }, { sync: true }),
    watch(() => [view.width, view.height], () => controller?.interrupt("Scene size changed.")),
    watch(() => view.fatalError, (error) => {
      if (viewDestroyed) return;
      lost = Boolean(error);
      if (lost) {
        controller?.interrupt("WebGL context was lost.", false);
        report("interrupted", "WebGL context was lost. Reload if the live scene does not recover.");
      } else if (usable && !busy) {
        report("ready", "The live scene recovered. Play to try again.");
      }
      updateControls();
    }, { initial: true }),
    watch(() => view.attributionItems.map(({ text }) => text).filter(Boolean).join(" · "), (text) => {
      if (text) attribution.textContent = text;
    }, { initial: true }),
  ];
  signal.addEventListener("abort", () => handles.forEach((handle) => handle.remove()), { once: true });

  await within(signal, 6000, "Domplein did not open.", (step) => goToBookmark(view, firstPlace, step));
  current = firstPlace;
  updateCaption();
  try {
    await within(signal, 14000, "Initial Utrecht tiles are still loading.", settle);
    if (!lost && !viewDestroyed) report("ready", "Choose an effect and duration, then play the comparison.");
  } catch (error) {
    if (!(error instanceof Deadline)) throw error;
    if (!lost && !viewDestroyed) report("ready", "The live scene is available, but some Utrecht tiles are still loading.");
  }
  usable = true;
  updateControls();
}

void start().catch((error: unknown) => {
  if (lifetime.signal.aborted || viewDestroyed) return;
  const detail = error instanceof Error ? error.message : "The Utrecht scene could not load.";
  report("failed", `${detail} Reload to retry.`);
  console.warn("Could not start the Utrecht scene.", error);
});
