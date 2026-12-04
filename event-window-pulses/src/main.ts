import "@esri/calcite-components/main.css";
import "./style.css";
import "@arcgis/map-components/components/arcgis-home";
import "@arcgis/map-components/components/arcgis-zoom";
import ArcGISMap from "@arcgis/core/Map.js";
import Basemap from "@arcgis/core/Basemap.js";
import Graphic from "@arcgis/core/Graphic.js";
import Viewpoint from "@arcgis/core/Viewpoint.js";
import { isAbortError } from "@arcgis/core/core/promiseUtils.js";
import { watch } from "@arcgis/core/core/reactiveUtils.js";
import Point from "@arcgis/core/geometry/Point.js";
import Polyline from "@arcgis/core/geometry/Polyline.js";
import { lngLatToXY } from "@arcgis/core/geometry/support/webMercatorUtils.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import TileLayer from "@arcgis/core/layers/TileLayer.js";
import type MapView from "@arcgis/core/views/MapView.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import MapViewConstraints from "@arcgis/core/views/2d/MapViewConstraints.js";
import ColorBackground from "@arcgis/core/webmap/background/ColorBackground.js";
import records from "./ridgecrest.json";
import { advanceReplay, depthZ, eventsAt, markerSize, PULSE_MS, rippleFrame, RIPPLE_DELAYS } from "./timeline.ts";

const demo = document.querySelector<HTMLElement>("#demo")!;
const atlas = document.querySelector("arcgis-map")!;
const play = document.querySelector<HTMLButtonElement>("#playback")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const seek = document.querySelector<HTMLInputElement>("#seek")!;
const clock = document.querySelector<HTMLTimeElement>("#clock")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const depthStatus = document.querySelector<HTMLParagraphElement>("#depth-status")!;
const count = document.querySelector<HTMLElement>("#event-count")!;
const list = document.querySelector<HTMLElement>("#events")!;
const detail = document.querySelector<HTMLElement>("#event-detail")!;
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const panels = document.querySelector<HTMLElement>("#panels")!;
const atlasPanel = document.querySelector<HTMLElement>("#epicenter-panel")!;
const depthPanel = document.querySelector<HTMLElement>("#depth-panel")!;
const modes = ["compare", "epicenters", "depth"] as const;
const modeButtons = modes.map(mode => document.querySelector<HTMLButtonElement>(`button[data-view="${mode}"]`)!);
const [compareButton, , depthButton] = modeButtons;
let viewRevision = 0;

function showView(mode: (typeof modes)[number]) {
  if (panels.dataset.viewMode === mode) return;
  viewRevision++;
  panels.dataset.viewMode = mode;
  for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.view === mode));
  atlasPanel.inert = mode === "depth";
  depthPanel.inert = mode === "epicenters";
  controls();
  if (playing && waitingForDepth()) stop(paused);
}

for (const [index, mode] of modes.entries()) modeButtons[index].onclick = () => showView(mode);

const sr = { wkid: 4326 };
const point = (x: number, y: number, z?: number) => new Point({ x, y, z, spatialReference: sr });
const line = (vertices: number[][], color: string, width: number) => new Graphic({
  geometry: new Polyline({ paths: [vertices], spatialReference: sr }),
  symbol: { type: "simple-line", color, width },
});
const label = (text: string, x: number, y: number, z?: number) => new Graphic({
  geometry: point(x, y, z),
  symbol: {
    type: "text", text, color: "#40342d", haloColor: "#fff8eb", haloSize: 1,
    horizontalAlignment: z == null ? "center" : "right", font: { size: 10, weight: "bold" },
  },
});
const start = records[0].occurred_ms - 1000;
const end = start + Math.ceil((records.at(-1)!.occurred_ms - start) / 1000) * 1000 + PULSE_MS;
seek.max = String(end - start);
const places = new GraphicsLayer({
  title: "Mojave landmarks",
  graphics: [
    label("Ridgecrest", -117.675, 35.623),
    label("Trona", -117.374, 35.769),
    label("Searles Lake", -117.32, 35.693),
    label("China Lake", -117.606, 35.798),
  ],
});
const epicenters = new GraphicsLayer({ title: "Recorded epicenters" });
const depths = new GraphicsLayer({ title: "Catalog depths", elevationInfo: { mode: "absolute-height" } });
const atlasRipples = new GraphicsLayer({ title: "Illustrative epicenter ripples" });
const depthRipples = new GraphicsLayer({ title: "Illustrative depth ripples", elevationInfo: { mode: "absolute-height" } });
const grid = new GraphicsLayer({ title: "Schematic depth grid", elevationInfo: { mode: "absolute-height" } });
const west = -117.67, east = -117.37, south = 35.595, north = 35.81;
const corners = [[west, south], [west, north], [east, north], [east, south], [west, south]];
// Leave a narrow margin so clipping does not cull graphics on the grid edges.
const [xmin, ymin] = lngLatToXY(west - .001, south - .001);
const [xmax, ymax] = lngLatToXY(east + .001, north + .001);
const clippingArea = { xmin, ymin, xmax, ymax, spatialReference: { wkid: 3857 } };
const reliefLayer = (opacity: number) => new TileLayer({
  url: "https://services.arcgisonline.com/arcgis/rest/services/Elevation/World_Hillshade/MapServer",
  opacity,
});
for (const km of [0, 5, 10, 15, 20]) {
  if (km > 0) grid.add(line(corners.map(([x, y]) => [x, y, depthZ(km)]), "#927f70", .6));
  grid.add(label(`${km} km`, west - .0005, south, depthZ(km)));
}
grid.add(line([[west, south, 0], [west, south, depthZ(20)]], "#927f70", 1));

const rippleStartMetres = 1400;
const unitRing = Array.from({ length: 49 }, (_, i) => {
  const angle = 2 * Math.PI * i / 48;
  return [Math.cos(angle), Math.sin(angle)];
});

function depthRing(x: number, y: number, z: number, metres: number) {
  const dx = metres / (111_320 * Math.cos(y * Math.PI / 180));
  // Keep the illustrative cross-section rings inside the depth grid.
  const dz = Math.min(metres, Math.max(0, Math.min(-z, z - depthZ(20)) - 100));
  return new Polyline({
    paths: [unitRing.map(([u, v]) => [x + u * dx, y, z + v * dz])],
    spatialReference: sr,
  });
}

const marker = (size: number, color: string, outline: string, width: number) => ({
  type: "simple-marker" as const, size, color, outline: { color: outline, width },
});

const events = records.map((event) => {
  const { id, longitude: x, latitude: y, depth_km: km } = event;
  const geometry = point(x, y);
  const attributes = { eventId: id };
  const size = markerSize(event.magnitude);
  const epicenter = new Graphic({ geometry, attributes, visible: false, symbol: marker(size, "#a13e30", "#fff4db", 1) });
  const focus = new Graphic({ geometry, attributes, visible: false, symbol: marker(size + 6, "transparent", "#1d5e64", 2) });
  const depthPoint = point(x, y, depthZ(km));
  const hypocenter = new Graphic({
    geometry: depthPoint, attributes, visible: false, symbol: marker(size, "#a13e30", "#fff4db", 1),
  });
  const ripples = RIPPLE_DELAYS.map(delay => {
    const surface = new Graphic({ geometry, visible: false });
    const depth = new Graphic({ geometry: depthRing(x, y, depthZ(km), rippleStartMetres), visible: false });
    atlasRipples.add(surface);
    depthRipples.add(depth);
    return { delay, surface, depth };
  });
  const stem = line([[x, y, 0], [x, y, depthZ(km)]], "#ab7a59", 1);
  stem.visible = false;
  epicenters.addMany([epicenter, focus]);
  depths.addMany([stem, hypocenter]);
  const tick = document.createElement("i");
  tick.style.left = `${100 * (event.occurred_ms - start) / (end - start)}%`;
  document.querySelector("#ticks")!.append(tick);
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = `M${event.magnitude}`;
  button.setAttribute("aria-label", `Select M${event.magnitude}, ${new Date(event.occurred_ms).toISOString().slice(11, 19)} UTC`);
  button.setAttribute("aria-pressed", "false");
  button.onclick = () => { selected = id; render(); };
  list.append(button);
  return { ...event, size, epicenter, focus, hypocenter, stem, ripples, tick, button };
});

let time = records[0].occurred_ms;
let selected: string | undefined = records[0].id;
let request = 0;
let playing = false;
let nextTick: HTMLElement | undefined;

function drawRipple(surface: Graphic, depth: Graphic, ripple: ReturnType<typeof rippleFrame>, event: typeof records[number], size: number) {
  if (!ripple) {
    surface.visible = depth.visible = false;
    return;
  }
  const startSize = size + 12;
  surface.symbol = {
    type: "simple-marker", size: `${startSize + (208 - startSize) * ripple.spread}px`, color: "transparent",
    outline: { color: [182, 91, 24, ripple.opacity], width: 2 },
  };
  const { longitude: x, latitude: y, depth_km: km } = event;
  depth.geometry = depthRing(x, y, depthZ(km), rippleStartMetres + 4900 * ripple.spread);
  depth.symbol = { type: "simple-line", color: [182, 91, 24, ripple.opacity], width: 2 };
  surface.visible = depth.visible = true;
}

function render() {
  const frame = eventsAt(events, time, null);
  const upcoming = events.find(event => event.occurred_ms > time)?.tick;
  if (upcoming !== nextTick) {
    nextTick?.removeAttribute("data-next");
    if (upcoming) upcoming.dataset.next = "true";
    nextTick = upcoming;
  }
  if (!frame.some(({ event }) => event.id === selected)) selected = undefined;
  for (const event of events) {
    const occurrence = frame.find((entry) => entry.event === event);
    const active = event.id === selected;
    const progress = playing && !motion.matches ? occurrence?.pulseProgress ?? null : null;
    const { size } = event;
    for (const { delay, surface, depth } of event.ripples) {
      drawRipple(surface, depth, rippleFrame(progress, delay), event, size);
    }
    const visible = Boolean(occurrence);
    const signature = `${active}/${visible}`;
    if (event.button.dataset.frame !== signature) {
      if (event.button.getAttribute("aria-pressed") !== String(active)) {
        event.hypocenter.symbol = marker(size, active ? "#1d5e64" : "#a13e30", "#fff4db", 1);
        event.button.setAttribute("aria-pressed", String(active));
      }
      event.focus.visible = visible && active;
      event.epicenter.visible = event.hypocenter.visible = event.stem.visible = visible;
      event.button.hidden = !visible;
      event.button.dataset.frame = signature;
      event.tick.dataset.occurred = String(visible);
    }
  }
  const event = events.find(({ id }) => id === selected);
  detail.textContent = event
    ? `M${event.magnitude} (${event.magnitude_type}) · ${event.depth_km} km catalog depth · ${event.id}`
    : "Select a recorded earthquake to highlight it in both views.";
  count.textContent = `${frame.length} of ${events.length} earthquakes`;
  const iso = new Date(time).toISOString();
  clock.dateTime = iso;
  clock.textContent = `${iso.slice(11, 19)} UTC`;
  seek.value = String(time - start);
  seek.setAttribute("aria-valuetext", clock.textContent);
}

function stop(message: string) {
  cancelAnimationFrame(request);
  playing = false;
  play.textContent = "Play";
  status.textContent = motion.matches && demo.dataset.mapState === "ready"
    ? "Reduced motion: scrub to compare the two views." : message;
  render();
}

const paused = "Scrub the timeline or select an earthquake to compare its position and depth.";
const waitingForDepth = () => panels.dataset.viewMode !== "epicenters" && demo.dataset.depthState === "loading";
const controls = () => {
  const ready = demo.dataset.mapState === "ready";
  play.disabled = !ready || motion.matches || waitingForDepth();
  seek.disabled = reset.disabled = !ready;
};
play.onclick = () => {
  if (playing) return stop(paused);
  if (time >= end) time = start;
  const anchor = time;
  const wall = performance.now();
  playing = true;
  play.textContent = "Pause";
  status.textContent = "Playing catalog occurrence times.";
  const animate = (now: number) => {
    time = advanceReplay(anchor, now - wall, 175, end);
    render();
    if (time >= end) stop("All six earthquakes shown. Play again or seek.");
    else request = requestAnimationFrame(animate);
  };
  request = requestAnimationFrame(animate);
};
seek.oninput = () => { time = start + Number(seek.value); stop(paused); };
reset.onclick = () => { time = records[0].occurred_ms; selected = records[0].id; stop(paused); };
motion.onchange = () => { controls(); stop(paused); };
document.addEventListener("visibilitychange", () => { if (document.hidden && playing) stop(paused); });
render();

function selectOnClick(view: MapView | SceneView, layer: GraphicsLayer, panel: HTMLElement) {
  view.on("click", async (event) => {
    const revision = viewRevision;
    try {
      const hit = (await view.hitTest(event, { include: layer })).results
        .find((result) => result.type === "graphic" && result.graphic.attributes?.eventId);
      if (revision === viewRevision && !panel.inert && hit?.type === "graphic" &&
          eventsAt(events, time, null).some(({ event }) => event.id === hit.graphic.attributes.eventId)) {
        selected = hit.graphic.attributes.eventId;
        render();
      }
    } catch (error) {
      if (!isAbortError(error)) console.warn("Could not select an earthquake from this view.", error);
    }
  });
}

function fitAtlasHome(view: MapView) {
  const home = atlas.querySelector("arcgis-home")!;
  const center = view.center.clone();
  const initialScale = view.scale;
  const scalePerMetrePerPixel = initialScale / view.resolution;
  const offsets = records.map(({ longitude, latitude }) => lngLatToXY(longitude, latitude));
  const spanX = 2 * Math.max(...offsets.map(([x]) => Math.abs(x - center.x)));
  const spanY = 2 * Math.max(...offsets.map(([, y]) => Math.abs(y - center.y)));
  let homeScale = initialScale;
  view.addHandles(watch(() => [view.width, view.height], ([width, height]) => {
    if (width <= 0 || height <= 0) return;
    // Reserve room for the point outline and the SDK attribution in compact panes.
    const resolution = Math.max(spanX / Math.max(1, width - 48), spanY / Math.max(1, height - 48));
    const scale = Math.max(initialScale, resolution * scalePerMetrePerPixel);
    const atHome = Math.abs(view.scale - homeScale) < homeScale * .002
      && Math.hypot(view.center.x - center.x, view.center.y - center.y) < 2 * view.resolution;
    homeScale = scale;
    const target = new Viewpoint({ targetGeometry: center, scale });
    home.viewpoint = target;
    if (atHome && Math.abs(view.scale - scale) > 1) view.viewpoint = target;
  }, { initial: true }));
}

async function prepareAtlas() {
  const fail = () => {
    demo.dataset.mapState = "unavailable";
    controls();
    stop("The 2D atlas could not render. Reload to try again.");
  };
  const timeout = setTimeout(fail, 25_000);
  try {
    await import("@arcgis/map-components/components/arcgis-map");
    if (demo.dataset.mapState === "unavailable") return;
    atlas.map = new ArcGISMap({ basemap: new Basemap({ baseLayers: [reliefLayer(.55)] }), layers: [places, atlasRipples, epicenters] });
    atlas.constraints = new MapViewConstraints({ snapToZoom: false, rotationEnabled: false });
    atlas.background = new ColorBackground({ color: "#ebe0cc" });
    atlas.viewpoint = new Viewpoint({
      targetGeometry: point(-117.505, 35.704), scale: innerWidth < 650 ? 610_000 : 310_000,
    });
    await atlas.viewOnReady();
    const view = atlas.view;
    await Promise.all([view.whenLayerView(epicenters), view.whenLayerView(atlasRipples)]);
    if (demo.dataset.mapState === "unavailable") return;
    fitAtlasHome(view);
    selectOnClick(view, epicenters, atlasPanel);
    watch(() => view.fatalError || view.readyState === "rendering-error", error => { if (error) fail(); });
    demo.dataset.mapState = "ready";
    controls();
    stop(paused);
  } catch {
    fail();
  } finally {
    clearTimeout(timeout);
  }
}

async function prepareDepth() {
  let view: SceneView | undefined;
  const fail = () => {
    if (demo.dataset.depthState === "unavailable") return;
    demo.dataset.depthState = "unavailable";
    depthStatus.hidden = false;
    depthStatus.textContent = "Depth view unavailable. The 2D atlas and timeline remain usable.";
    const restoreFocus = document.activeElement === depthButton;
    depthButton.disabled = true;
    if (panels.dataset.viewMode === "depth") showView("compare");
    if (restoreFocus) compareButton.focus();
    controls();
    view?.destroy();
    view = undefined;
  };
  const timeout = setTimeout(fail, 25_000);
  try {
    const { default: Scene } = await import("@arcgis/core/views/SceneView.js");
    if (demo.dataset.depthState === "unavailable") return;
    const relief = reliefLayer(.85);
    view = new Scene({
      container: "depth",
      map: new ArcGISMap({
        basemap: new Basemap({ baseLayers: [relief] }),
        ground: { surfaceColor: "#ebe0cc", opacity: 1, navigationConstraint: { type: "none" } },
        layers: [grid, depthRipples, depths],
      }),
      spatialReference: { wkid: 3857 },
      viewingMode: "local",
      clippingArea,
      // Start below the flat surface so it cannot hide shallow events.
      camera: { position: point(-117.61, 35.29, -9_400), heading: 10, tilt: 89, fov: innerWidth < 650 ? 78 : 64 },
      environment: { background: { type: "color", color: "#f0e2d0" }, atmosphereEnabled: false, starsEnabled: false },
      ui: { components: [] },
    });
    await view.when();
    await Promise.all([view.whenLayerView(depths), view.whenLayerView(depthRipples), view.whenLayerView(relief)]);
    if (demo.dataset.depthState === "unavailable" || !view) return;
    selectOnClick(view, depths, depthPanel);
    watch(() => view?.fatalError || view?.readyState === "rendering-error", error => { if (error) fail(); });
    demo.dataset.depthState = "ready";
    depthStatus.hidden = true;
    controls();
  } catch {
    fail();
  } finally {
    clearTimeout(timeout);
  }
}

const gl = document.createElement("canvas").getContext("webgl2");
if (gl) {
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  void prepareAtlas();
  void prepareDepth();
} else {
  demo.dataset.mapState = demo.dataset.depthState = "unavailable";
  depthButton.disabled = true;
  status.textContent = "The atlas requires WebGL2.";
  depthStatus.textContent = "The depth view requires WebGL2.";
}
