import "@esri/calcite-components/main.css";
import "./style.css";
import "@arcgis/map-components/components/arcgis-home";
import "@arcgis/map-components/components/arcgis-zoom";
import "@esri/calcite-components/components/calcite-button";
import ArcGISMap from "@arcgis/core/Map.js";
import Graphic from "@arcgis/core/Graphic.js";
import { isAbortError } from "@arcgis/core/core/promiseUtils.js";
import Extent from "@arcgis/core/geometry/Extent.js";
import Point from "@arcgis/core/geometry/Point.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import { watch, whenOnce } from "@arcgis/core/core/reactiveUtils.js";
import source from "./energy-charts.json";
import { borderName, EDGES, NODES } from "./network.ts";
import { createLinkGraphics, drawLink } from "./symbols.ts";
import { compileTimeline, frameAt, MINUTE_MS, WALL_MS_PER_INTERVAL } from "./timeline.ts";

const view = document.querySelector("arcgis-map")!;
const play = document.querySelector<HTMLCalciteButtonElement>("#play")!;
const reset = document.querySelector<HTMLCalciteButtonElement>("#reset")!;
const seek = document.querySelector<HTMLInputElement>("#seek")!;
const stops = document.querySelector("#stops")!;
const clock = document.querySelector("#time-readout")!;
const hold = document.querySelector("#interval")!;
const links = document.querySelector("#links")!;
const playbackStatus = document.querySelector("#playback-status")!;
const mapStatus = document.querySelector<HTMLParagraphElement>("#map-status")!;
const focusStatus = document.querySelector<HTMLParagraphElement>("#focus-status")!;
const focus = document.querySelector<HTMLSelectElement>("#border")!;
const coverage = document.querySelector("#coverage")!;
const overview = new Extent({
  xmin: -11.2, ymin: 37.4, xmax: 30.2, ymax: 65.5, spatialReference: { wkid: 4326 },
});
const motion = matchMedia("(prefers-reduced-motion: reduce)");

const timeline = compileTimeline(source);
const origin = timeline[0].start;
const end = timeline[timeline.length - 1].end;
const resetTime = timeline[1].start;
const replayRate = source.interval_minutes * MINUTE_MS / WALL_MS_PER_INTERVAL;
const timeLabel = (time: number) => new Date(time).toISOString().slice(11, 16);
const signedLabel = (gw: number) => `${gw < 0 ? "−" : gw > 0 ? "+" : ""}${Math.abs(gw).toFixed(3)} GW`;
const pausedMessage = () => motion.matches ? "Paused · reduced motion keeps arrows static." : "Paused · select Play to animate the arrows.";
const playingMessage = () => motion.matches ? "Playing time only · reduced motion." : "Playing · 15 minutes every 2.5 seconds.";

const graphics = new Map(EDGES.map((edge) => [edge.id, createLinkGraphics(edge)]));
const paths = new GraphicsLayer({
  title: "Indicative electricity interfaces",
  graphics: Array.from(graphics.values(), ({ stroke }) => stroke),
});
const arrows = new GraphicsLayer({
  title: "Flow direction",
  graphics: Array.from(graphics.values()).flatMap(({ inward, outward }) => [inward, outward]),
});
const anchors = new GraphicsLayer({
  title: "Country anchors",
  graphics: Object.entries(NODES).flatMap(([nodeId, { coordinate: [longitude, latitude], code }]) => {
    const geometry = new Point({ longitude, latitude, spatialReference: { wkid: 4326 } });
    const attributes = { nodeId };
    return [
      new Graphic({
        geometry,
        attributes,
        symbol: { type: "simple-marker", color: "#283d50", size: 7, outline: { color: "white", width: 1.3 } },
      }),
      new Graphic({
        geometry,
        attributes,
        symbol: {
          type: "text", text: code, color: "#233344", haloColor: "white", haloSize: 1.5,
          font: { family: "Arial", size: 10, weight: "bold" },
          yoffset: 10, horizontalAlignment: "center", verticalAlignment: "bottom",
        },
      }),
    ];
  }),
});

const rows = new Map(EDGES.map((edge) => {
  const { id } = edge;
  focus.add(new Option(borderName(edge), id));
  const row = document.createElement("div");
  row.dataset.edge = id;
  const country = document.createElement("dt");
  country.textContent = borderName(edge);
  const details = document.createElement("dd");
  const direction = document.createElement("span");
  direction.className = "direction";
  const value = document.createElement("span");
  value.className = "value";
  details.append(direction, value);
  row.append(country, details);
  links.append(row);
  return [id, { row, direction, value }];
}));

const stopButtons = timeline.map(({ start }) => {
  const button = document.createElement("button");
  const label = timeLabel(start);
  button.type = "button";
  button.id = `seek-${label.replace(":", "")}`;
  button.textContent = label;
  button.setAttribute("aria-label", `Seek to ${label} UTC`);
  button.addEventListener("click", () => selectTime(start));
  stops.append(button);
  return { start, button };
});

let time = resetTime;
let timer: number | undefined;
let mapReady = false;
let paintedInterval: ReturnType<typeof frameAt>["interval"];
let paintedMoving: boolean | undefined;
let paintedOverview: boolean | undefined;
let framingRequest = 0;

function render() {
  const frame = frameAt(timeline, time);
  const moving = mapReady && timer !== undefined && !motion.matches;
  const overviewOn = !focus.value;
  if (frame.interval !== paintedInterval || moving !== paintedMoving || overviewOn !== paintedOverview) {
    for (const { edge, reading, reporter } of frame.links) {
      drawLink(graphics.get(edge.id)!, reading, moving, overviewOn);
      const { row, direction, value } = rows.get(edge.id)!;
      const from = NODES[edge.from].code;
      const to = NODES[edge.to].code;
      row.dataset.flow = reading.kind;
      row.dataset.reporter = reporter ?? "";
      direction.textContent = reading.kind === "inward" ? `${to} → ${from}`
        : reading.kind === "outward" ? `${from} → ${to}`
        : reading.kind === "zero" ? "No flow" : "Missing";
      value.textContent = reading.forwardGW === null ? "—" : signedLabel(reading.forwardGW);
    }
    coverage.textContent = `${frame.links.filter(({ reporter }) => reporter).length}/${EDGES.length} interfaces reported · 6 source countries`;
    hold.textContent = frame.interval
      ? `${timeLabel(frame.interval.start)}–${timeLabel(frame.interval.end)} hold`
      : "No report for this time";
    for (const { start, button } of stopButtons) {
      button.setAttribute("aria-current", String(start === frame.interval?.start));
    }
    paintedInterval = frame.interval;
    paintedMoving = moving;
    paintedOverview = overviewOn;
  }
  for (const { edge, reading } of frame.links) {
    const selected = !focus.value || focus.value === edge.id;
    const link = graphics.get(edge.id)!;
    link.stroke.visible = selected;
    link.inward.visible = selected && reading.kind === "inward";
    link.outward.visible = selected && reading.kind === "outward";
    rows.get(edge.id)!.row.hidden = !selected;
  }
  const label = `${timeLabel(time)} UTC`;
  clock.textContent = label;
  seek.value = String(Math.floor((time - origin) / MINUTE_MS));
  seek.setAttribute("aria-valuetext", label);
}

function updateControls(message: string) {
  play.disabled = !mapReady;
  play.textContent = timer === undefined ? "Play" : "Pause";
  play.iconStart = timer === undefined ? "play" : "pause";
  playbackStatus.textContent = mapReady ? message : view.dataset.mapState === "failed"
    ? "Map unavailable · you can still seek through the readings."
    : "Paused · map loading.";
}

function stop(message: string) {
  window.clearInterval(timer);
  timer = undefined;
  render();
  updateControls(message);
}

function selectTime(nextTime: number) {
  time = nextTime;
  stop(pausedMessage());
}

play.addEventListener("click", () => {
  if (!mapReady) return;
  if (timer !== undefined) {
    stop(pausedMessage());
    return;
  }
  if (time >= end - 1) time = origin;
  const startTime = time;
  const startedAt = performance.now();
  timer = window.setInterval(() => {
    time = Math.min(end - 1, startTime + (performance.now() - startedAt) * replayRate);
    if (time >= end - 1) stop("End of playback · Play restarts at 07:30 UTC.");
    else render();
  }, 80);
  render();
  updateControls(playingMessage());
});
reset.addEventListener("click", () => selectTime(resetTime));
seek.addEventListener("input", () => selectTime(origin + seek.valueAsNumber * MINUTE_MS));
async function frameBorder() {
  const request = ++framingRequest;
  focusStatus.hidden = true;
  if (!mapReady) return;
  try {
    const link = graphics.get(focus.value);
    const extent = link?.stroke.geometry?.extent?.clone().expand(1.7);
    await view.view.goTo(extent ?? overview, { animate: false });
  } catch (error) {
    if (isAbortError(error)) return;
    console.warn("Could not frame the electricity border selection.", error);
    if (request === framingRequest && mapReady) {
      focusStatus.textContent = "Could not reframe the map. The selected readings are still available.";
      focusStatus.hidden = false;
    }
  }
}

focus.addEventListener("change", () => {
  render();
  void frameBorder();
});
document.addEventListener("visibilitychange", () => { if (document.hidden && timer !== undefined) stop(pausedMessage()); });
motion.addEventListener("change", () => {
  if (motion.matches) stop(pausedMessage());
  else {
    render();
    updateControls(timer === undefined ? pausedMessage() : playingMessage());
  }
});
seek.max = String((end - origin) / MINUTE_MS - 1);
seek.disabled = reset.disabled = false;
selectTime(resetTime);

function mapFailed(message: string) {
  mapReady = false;
  focusStatus.hidden = true;
  view.dataset.mapState = "failed";
  mapStatus.hidden = false;
  mapStatus.textContent = message;
  stop(pausedMessage());
}

async function prepareMap() {
  view.dataset.mapState = "loading";
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) {
    mapFailed("This flow map needs WebGL2. Check your browser's graphics support and reload.");
    return;
  }
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  const deadline = AbortSignal.timeout(25_000);
  const load = async () => {
    await import("@arcgis/map-components/components/arcgis-map");
    deadline.throwIfAborted();
    view.map = new ArcGISMap({ basemap: "gray-vector", layers: [paths, arrows, anchors] });
    view.extent = overview;
    await view.viewOnReady();
    view.view.constraints.snapToZoom = false;
    view.view.constraints.rotationEnabled = false;
    await Promise.all([paths, arrows, anchors].map((layer) => view.view.whenLayerView(layer)));
    await whenOnce(() => !view.view.updating && view.view.stationary, { signal: deadline });
  };
  await Promise.race([
    load(),
    new Promise<never>((_, reject) => {
      deadline.addEventListener("abort", () => reject(deadline.reason), { once: true });
    }),
  ]);
  if (view.view.fatalError) throw view.view.fatalError;
  watch(() => view.view.fatalError, (error) => {
    if (error) mapFailed("Map rendering stopped. Reload this page to recover.");
  });
  mapReady = true;
  mapStatus.hidden = true;
  view.dataset.mapState = "ready";
  render();
  updateControls(pausedMessage());
  if (focus.value) void frameBorder();
}

void prepareMap().catch((error: unknown) => {
  mapFailed("Map could not start. Check WebGL2 and your connection, then reload.");
  console.error(error);
});
