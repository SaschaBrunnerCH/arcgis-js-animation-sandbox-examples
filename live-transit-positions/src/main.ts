import "@esri/calcite-components/main.css";
import "./style.css";
import "@arcgis/map-components/components/arcgis-map";
import "@arcgis/map-components/components/arcgis-zoom";
import "@arcgis/map-components/components/arcgis-home";
import Graphic from "@arcgis/core/Graphic.js";
import ArcGISMap from "@arcgis/core/Map.js";
import { watch } from "@arcgis/core/core/reactiveUtils.js";
import Extent from "@arcgis/core/geometry/Extent.js";
import Point from "@arcgis/core/geometry/Point.js";
import Polyline from "@arcgis/core/geometry/Polyline.js";
import { lngLatToXY } from "@arcgis/core/geometry/support/webMercatorUtils.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import SimpleMarkerSymbol from "@arcgis/core/symbols/SimpleMarkerSymbol.js";
import SimpleLineSymbol from "@arcgis/core/symbols/SimpleLineSymbol.js";
import MapViewConstraints from "@arcgis/core/views/2d/MapViewConstraints.js";
import { VehicleBuffer } from "./buffer.ts";
import { parseRoutePaths } from "./route-shapes.ts";
import { easePosition, emptySnapshot, isFresh, parseVehicles, POLL_MS, reconcileVehicles, retryDelay, TWEEN_MS } from "./vehicles.ts";
import type { Observation, Position, Vehicle } from "./vehicles.ts";

const endpoint = new URL("https://api-v3.mbta.com/vehicles");
const routeFilter = { "filter[route]": ["1", "15", "23", "28", "66"].join(",") };
endpoint.search = new URLSearchParams({
  ...routeFilter, "fields[vehicle]": "latitude,longitude,updated_at,current_status",
}).toString();
const shapesEndpoint = new URL("https://api-v3.mbta.com/shapes");
shapesEndpoint.search = new URLSearchParams({ ...routeFilter, "fields[shape]": "polyline" }).toString();
const REQUEST_TIMEOUT_MS = 8_000;
const mapElement = document.querySelector("arcgis-map")!;
const mapStatus = document.querySelector<HTMLElement>("#map-status")!;
const routeStatus = document.querySelector<HTMLElement>("#route-status")!;
const feedStatus = document.querySelector<HTMLElement>("#feed-status")!;
const reportAge = document.querySelector<HTMLElement>("#report-age")!;
const modeControl = document.querySelector<HTMLSelectElement>("#display-mode")!;
const playhead = document.querySelector<HTMLTimeElement>("#playhead")!;
const mapClock = document.querySelector<HTMLElement>("#map-clock")!;
const mapClockLabel = document.querySelector<HTMLElement>("#map-clock-label")!;
const trafficStatus = document.querySelector<HTMLElement>("#traffic-status")!;
const trafficMessage = document.querySelector<HTMLElement>("#traffic-message")!;
const warmupCountdown = document.querySelector<HTMLElement>("#warmup-countdown")!;
const countdownAnnouncement = document.querySelector<HTMLElement>("#countdown-announcement")!;
const bufferPanel = document.querySelector<HTMLElement>("#buffer-panel")!;
const bufferWindow = document.querySelector<HTMLElement>("#buffer-window")!;
const bufferStartLabel = document.querySelector<HTMLElement>("#buffer-start-label")!;
const bufferStrip = document.querySelector<HTMLElement>("#buffer-strip")!;
const bufferQueue = document.querySelector<HTMLElement>("#buffer-queue")!;
const bufferGapCount = document.querySelector<HTMLElement>("#buffer-gap-count")!;
const bufferGapDetails = document.querySelector<HTMLUListElement>("#buffer-gap-details")!;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const formatTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", timeZoneName: "short", hour: "numeric", minute: "2-digit", second: "2-digit",
});

const layer = new GraphicsLayer({ id: "vehicles", title: "MBTA buses" });
const trailLayer = new GraphicsLayer({ id: "vehicle-trails", title: "Recent MBTA bus reports" });
const routeLayer = new GraphicsLayer({ id: "bus-routes", title: "MBTA bus routes", opacity: 0.6 });
const recentSymbol = new SimpleMarkerSymbol({
  style: "circle", color: "#12639b", size: 15, outline: { color: "#ffffff", width: 2 },
});
const knownSymbol = new SimpleMarkerSymbol({
  style: "circle", color: "#fff3db", size: 15, outline: { color: "#86440e", width: 2 },
});
const stopSymbol = new SimpleMarkerSymbol({
  style: "square", color: "#12639b", size: 15, outline: { color: "#ffffff", width: 2 },
});
const trailSymbol = new SimpleLineSymbol({ color: [18, 99, 155, 0.64], width: 2 });
const map = new ArcGISMap({ basemap: "streets-vector", layers: [routeLayer, trailLayer, layer] });
const [xmin, ymin] = lngLatToXY(-71.192, 42.260);
const [xmax, ymax] = lngLatToXY(-71.050, 42.381);
mapElement.map = map;
mapElement.constraints = new MapViewConstraints({ snapToZoom: false, rotationEnabled: false });
mapElement.extent = new Extent({ xmin, ymin, xmax, ymax, spatialReference: { wkid: 3857 } });

type Marker = {
  graphic: Graphic;
  displayed: Position;
  trail?: { graphic: Graphic; points: readonly Position[] };
  tween?: { from: Position; to: Observation; started: number };
};
type PositionState = "current" | "observed" | "interpolated" | "last-known";
type Outcome = "waiting" | "paused" | "recovering" | "observed" | "empty" | "stale" | "timeout" | "error" | "rate-limited";

const markers = new Map<string, Marker>();
const buffer = new VehicleBuffer();
let snapshot = emptySnapshot;
let outcome: Outcome = "waiting";
let frame = 0;
let bufferTimer = 0;
let mapReady = false;
let request: AbortController | undefined;
let pollTimer = 0;
let ageTimer = 0;
let nextRequestAt = 0;
let rateLimitStreak = 0;
let staleReportAt = -Infinity;
let displayedSecond = -Infinity;
let bufferReady = false;
const paused = Symbol("polling paused");
const canPoll = () => mapReady && !document.hidden;
const displayDelay = () => modeControl.value === "live" ? 0 : Number(modeControl.value) * 1000;
const busCount = (count: number) => `${count} ${count === 1 ? "bus" : "buses"}`;

function place(marker: Marker, position: Position) {
  if (marker.displayed.longitude === position.longitude && marker.displayed.latitude === position.latitude) return;
  marker.displayed = position;
  marker.graphic.geometry = new Point({ longitude: position.longitude, latitude: position.latitude });
}

function markerFor(id: string, position: Position, observedAt: number, positionState: PositionState, atStop = false): Marker {
  const attributes = { vehicleId: id, observedAt, positionState, atStop };
  const symbol = positionState === "last-known" ? knownSymbol : atStop ? stopSymbol : recentSymbol;
  const marker = markers.get(id);
  if (marker) {
    const previous = marker.graphic.attributes;
    const styleChanged = previous.positionState !== positionState || previous.atStop !== atStop;
    if (styleChanged) marker.graphic.symbol = symbol;
    if (styleChanged || previous.observedAt !== observedAt) marker.graphic.attributes = attributes;
    return marker;
  }
  const graphic = new Graphic({
    symbol, attributes, geometry: new Point({ longitude: position.longitude, latitude: position.latitude }),
  });
  const newMarker = { graphic, displayed: position };
  markers.set(id, newMarker);
  layer.add(graphic);
  return newMarker;
}

function drawTrail(id: string, marker: Marker, time: number) {
  const { observedAt, positionState } = marker.graphic.attributes;
  const points = buffer.recentTrail(id, observedAt, time);
  if (points.length && positionState === "interpolated") points.push(marker.displayed);
  else if (points.length && marker.tween) points[points.length - 1] = marker.displayed;
  const first = points[0];
  if (points.length < 2 || !points.some(p => p.longitude !== first.longitude || p.latitude !== first.latitude)) {
    if (marker.trail) trailLayer.remove(marker.trail.graphic);
    marker.trail = undefined;
    return;
  }
  if (marker.trail?.points.length === points.length && marker.trail.points.every((p, index) =>
    p.longitude === points[index].longitude && p.latitude === points[index].latitude)) return;
  const geometry = new Polyline({
    paths: [points.map(p => [p.longitude, p.latitude])], spatialReference: { wkid: 4326 },
  });
  if (marker.trail) {
    marker.trail.graphic.geometry = geometry;
    marker.trail.points = points;
  } else {
    const graphic = new Graphic({ geometry, symbol: trailSymbol, attributes: { vehicleId: id } });
    marker.trail = { graphic, points };
    trailLayer.add(graphic);
  }
}

function removeUnused(shown: { has(id: string): boolean }) {
  for (const [id, marker] of markers) {
    if (shown.has(id)) continue;
    layer.remove(marker.graphic);
    if (marker.trail) trailLayer.remove(marker.trail.graphic);
    markers.delete(id);
  }
}

function animateLive(now: number) {
  frame = 0;
  if (!canPoll()) return;
  let tweening = false;
  const time = Date.now();
  for (const [id, marker] of markers) {
    if (!marker.tween) continue;
    const elapsed = now - marker.tween.started;
    place(marker, easePosition(marker.tween.from, marker.tween.to, elapsed));
    if (elapsed >= TWEEN_MS) marker.tween = undefined;
    else tweening = true;
    drawTrail(id, marker, time);
  }
  if (tweening) frame = requestAnimationFrame(animateLive);
}

function stopMotion() {
  cancelAnimationFrame(frame);
  window.clearTimeout(bufferTimer);
  frame = 0;
  for (const marker of markers.values()) marker.tween = undefined;
}

function setTraffic(state: string, message: string) {
  if (trafficStatus.dataset.state !== state) trafficStatus.dataset.state = state;
  if (trafficMessage.textContent !== message) trafficMessage.textContent = message;
}

function updateCountdown(seconds?: number) {
  const message = seconds === undefined ? "" : ` · Smooth playback in ${seconds} s`;
  if (warmupCountdown.hidden !== !message) {
    warmupCountdown.hidden = !message;
    countdownAnnouncement.textContent = message ? ". Smooth playback starts soon." : "";
  }
  if (warmupCountdown.textContent !== message) warmupCountdown.textContent = message;
}

function updateClock(time: number) {
  const second = Math.floor(time / 1000) * 1000;
  if (second === displayedSecond) return false;
  displayedSecond = second;
  playhead.dateTime = new Date(second).toISOString();
  playhead.textContent = formatTime.format(second);
  return true;
}

function renderBufferPanel(now: number, delay: number) {
  const time = now - delay;
  const { queued, busCount: buses, gaps } = buffer.inspectQueue(time, now);
  const ticks = queued.map(observedAt => {
    const tick = document.createElement("time");
    tick.className = "buffer-mark";
    tick.dateTime = new Date(observedAt).toISOString();
    tick.style.left = `${100 * (observedAt - time) / delay}%`;
    return tick;
  });
  bufferStrip.replaceChildren(...ticks);
  bufferWindow.textContent = `${delay / 1000} s buffer`;
  bufferQueue.textContent = `${queued.length} ${queued.length === 1 ? "report" : "reports"} queued · ${busCount(buses)}`;
  bufferGapCount.textContent = `${busCount(gaps.size)} waiting or missing`;

  const reasons = {
    missing: "Omitted from a poll; no newer report",
    "omission-gap": "Gap from a missed poll report",
    "time-gap": "More than 45 s between reports",
    waiting: "Waiting for a usable next report",
  };
  const details = [...gaps].sort(([a], [b]) => a.localeCompare(b)).map(([id, reason]) => ({
    reason, text: `${id} · ${reasons[reason]}`,
  }));
  if (details.length !== bufferGapDetails.childElementCount ||
      details.some(({ text }, i) => text !== bufferGapDetails.children[i].textContent)) {
    bufferGapDetails.replaceChildren(...details.map(({ reason, text }) => {
      const item = document.createElement("li");
      item.dataset.reason = reason;
      item.textContent = text;
      return item;
    }));
  }
  bufferGapDetails.hidden = !details.length;
}

function renderBuffered(now: number, delay: number, refreshPanel = false) {
  if (!canPoll()) return;
  const time = now - delay;
  const { markers: sampled, hasSegment, moving, nextChangeAt } = buffer.sample(time, now, reducedMotion.matches);
  if (!bufferReady && hasSegment) {
    bufferReady = true;
    stopMotion();
    updateCountdown();
    refreshPanel = true;
  }
  if (mapClock.hidden === bufferReady) mapClock.hidden = !bufferReady;
  const startLabel = bufferReady ? "Map time" : "Target map time";
  if (bufferStartLabel.textContent !== startLabel) bufferStartLabel.textContent = startLabel;
  if (updateClock(time) || refreshPanel) renderBufferPanel(now, delay);
  window.clearTimeout(bufferTimer);
  if (!bufferReady) {
    const start = buffer.nextSegmentStart(time, now);
    updateCountdown(start === undefined ? undefined : Math.ceil((start - time) / 1000));
    renderLive(now, true, start === undefined ? "waiting" : "countdown");
  } else {
    cancelAnimationFrame(frame);
    frame = 0;
    removeUnused(sampled);
    let held = 0;
    for (const [id, { position, observedAt, state, atStop }] of sampled) {
      if (state === "last-known") held++;
      const marker = markerFor(id, position, observedAt, state, atStop);
      place(marker, position);
      drawTrail(id, marker, time);
    }
    if (!sampled.size) setTraffic("empty", "No reports to show at this map time");
    else if (held === sampled.size) setTraffic("holding", `Last known · ${busCount(held)}`);
    else setTraffic("playing", `Smooth playback · ${busCount(sampled.size)}${held ? ` · ${held} last known` : ""}`);
  }

  if (moving) frame = requestAnimationFrame(() => renderBuffered(Date.now(), delay));
  else if (Number.isFinite(nextChangeAt)) {
    bufferTimer = window.setTimeout(() => renderBuffered(Date.now(), delay, true), nextChangeAt - time);
  }
}

const isCurrent = ({ observation, reportedFresh }: Vehicle, now: number) =>
  outcome === "observed" && reportedFresh && isFresh(observation.observedAt, now);

function renderLive(now: number, snap: boolean, warming?: "waiting" | "countdown") {
  const { vehicles } = snapshot;
  removeUnused(vehicles);
  let tweening = false;
  let held = 0;
  for (const [id, vehicle] of vehicles) {
    const { observation } = vehicle;
    const current = isCurrent(vehicle, now);
    if (!current) held++;
    const previousAt = markers.get(id)?.graphic.attributes.observedAt;
    const marker = markerFor(id, observation, observation.observedAt, current ? "current" : "last-known",
      current && observation.atStop);
    if (snap || !current || reducedMotion.matches) {
      marker.tween = undefined;
      place(marker, observation);
    } else if (previousAt !== undefined && previousAt !== observation.observedAt) {
      marker.tween = marker.displayed.longitude !== observation.longitude || marker.displayed.latitude !== observation.latitude
        ? { from: marker.displayed, to: observation, started: performance.now() } : undefined;
    }
    drawTrail(id, marker, now);
    tweening ||= Boolean(marker.tween);
  }
  if (tweening && !frame) frame = requestAnimationFrame(animateLive);
  else if (!tweening && frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  if (warming) {
    const shown = !vehicles.size ? (warming === "countdown" ? "No current bus positions" : "Waiting for bus reports") :
      held === vehicles.size ? "Showing last-known positions" : `Showing latest reports${held ? ` · ${held} last known` : ""}`;
    const waiting = warming === "waiting" && vehicles.size ? " · Waiting for enough reports to animate" : "";
    setTraffic("buffering", `${shown}${waiting}`);
  } else if (!vehicles.size) setTraffic("empty", "No positions on the map yet");
  else if (held === vehicles.size) setTraffic("holding", `Last known · ${busCount(held)}`);
  else setTraffic("live", `${busCount(vehicles.size)} on the map${held ? ` · ${held} last known` : ""}`);
}

function elapsedAge(observedAt: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - observedAt) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`;
}

function updateFeed(now: number) {
  const { vehicles } = snapshot;
  let latest = -Infinity;
  let currentCount = 0;
  for (const vehicle of vehicles.values()) {
    if (isCurrent(vehicle, now)) currentCount++;
    latest = Math.max(latest, vehicle.observation.observedAt);
  }
  const state = outcome !== "observed" ? outcome : currentCount === 0 ? "stale" : currentCount < vehicles.size ? "mixed" : "live";
  const reported = `${busCount(currentCount)} with recent reports`;
  const messages = {
    waiting: "Waiting for vehicle reports…",
    paused: "Vehicle updates are paused while the map is unavailable.",
    recovering: "Map restored. Waiting for a vehicle update.",
    live: reported,
    mixed: `${reported}; some reports are older.`,
    empty: "No vehicles reporting",
    stale: "Vehicle reports are out of date.",
    timeout: "Vehicle update timed out.",
    error: "Vehicle feed unavailable.",
    "rate-limited": "Too many vehicle requests. Waiting to retry.",
  };
  feedStatus.dataset.state = state;
  if (feedStatus.textContent !== messages[state]) feedStatus.textContent = messages[state];
  reportAge.textContent = Number.isFinite(latest) ? `Newest accepted report · ${elapsedAge(latest, now)} ago`
    : outcome !== "stale" || !Number.isFinite(staleReportAt) ? "No accepted report in the feed"
    : staleReportAt > now ? "Report timestamp is ahead of this device"
    : `Newest received report · ${elapsedAge(staleReportAt, now)} ago (not accepted)`;
}

function updateDisplay(snap = false) {
  if (document.hidden) return;
  const now = Date.now();
  const delay = displayDelay();
  buffer.prune(now);
  updateFeed(now);
  bufferPanel.hidden = !delay;
  const clockLabel = delay ? "Map time" : "Live time";
  if (mapClockLabel.textContent !== clockLabel) mapClockLabel.textContent = clockLabel;
  if (mapReady && delay) renderBuffered(now, delay, true);
  else {
    updateCountdown();
    mapClock.hidden = !mapReady;
    updateClock(now - delay);
    if (delay) renderBufferPanel(now, delay);
    if (mapReady) renderLive(now, snap);
    else if (outcome === "waiting" && delay) setTraffic("buffering", "Waiting for bus reports");
    else setTraffic("unavailable", "Map positions unavailable");
  }
}

function schedulePoll() {
  window.clearTimeout(pollTimer);
  if (!canPoll() || request) return;
  const wait = Math.max(0, nextRequestAt - performance.now());
  pollTimer = window.setTimeout(() => {
    if (performance.now() < nextRequestAt) schedulePoll();
    else void poll();
  }, Math.min(wait, 2_147_483_647));
}

async function poll() {
  if (!canPoll() || request) return;
  const controller = new AbortController();
  request = controller;
  nextRequestAt = performance.now() + POLL_MS;
  const timeout = window.setTimeout(() => controller.abort(new DOMException("Vehicle update timed out", "TimeoutError")), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, { signal: controller.signal, credentials: "omit", cache: "no-store" });
    controller.signal.throwIfAborted();
    if (response.status === 429) {
      outcome = "rate-limited";
      nextRequestAt = performance.now() + retryDelay(response.headers.get("Retry-After"), ++rateLimitStreak, Date.now());
    } else {
      if (!response.ok) throw new Error(`Vehicle request failed with HTTP ${response.status}`);
      const reports = parseVehicles(await response.json());
      controller.signal.throwIfAborted();
      const receivedAt = Date.now();
      snapshot = reconcileVehicles(snapshot, reports, receivedAt);
      buffer.record(snapshot, reports, receivedAt);
      outcome = snapshot.kind;
      if (outcome === "stale") {
        staleReportAt = -Infinity;
        for (const { observedAt } of reports.values()) staleReportAt = Math.max(staleReportAt, observedAt);
      }
      rateLimitStreak = 0;
    }
  } catch {
    if (mapReady && controller.signal.reason !== paused) outcome = controller.signal.aborted ? "timeout" : "error";
  } finally {
    window.clearTimeout(timeout);
    request = undefined;
    if (canPoll()) updateDisplay();
    schedulePoll();
  }
}

function syncActivity() {
  window.clearInterval(ageTimer);
  stopMotion();
  if (canPoll()) {
    updateDisplay(true);
    ageTimer = window.setInterval(() => updateDisplay(), 1000);
  } else {
    request?.abort(paused);
    updateDisplay();
  }
  schedulePoll();
}

document.addEventListener("visibilitychange", syncActivity);
modeControl.addEventListener("change", () => {
  bufferReady = false;
  stopMotion();
  updateDisplay(true);
});
reducedMotion.addEventListener("change", () => updateDisplay(reducedMotion.matches));
updateDisplay();

async function loadRouteLines() {
  try {
    const response = await fetch(shapesEndpoint, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), credentials: "omit",
    });
    if (!response.ok) throw new Error(`Route shapes request failed with HTTP ${response.status}`);
    const paths = parseRoutePaths(await response.json());
    routeLayer.add(new Graphic({
      geometry: new Polyline({ paths, spatialReference: { wkid: 4326 } }),
      symbol: new SimpleLineSymbol({ color: "#655879", width: 2, style: "short-dash" }),
    }));
  } catch (error) {
    routeStatus.hidden = false;
    console.warn("MBTA route lines unavailable.", error);
  }
}

async function prepareMap() {
  let timeout = 0;
  try {
    await Promise.race([
      mapElement.viewOnReady().then(() => Promise.all([map.basemap?.loadAll(), mapElement.view.whenLayerView(layer)])),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(() => reject(new Error("Map startup timed out")), 25_000);
      }),
    ]);
    watch(() => mapElement.view.fatalError, error => {
      mapReady = !error;
      mapElement.dataset.mapReady = String(mapReady);
      mapStatus.hidden = mapReady;
      if (error) {
        outcome = "paused";
        mapStatus.textContent = "Map rendering stopped. Reload if it does not recover.";
      } else if (outcome === "paused") {
        outcome = "recovering";
      }
      syncActivity();
    }, { initial: true });
    void loadRouteLines();
  } catch (error) {
    mapElement.dataset.mapReady = "false";
    mapStatus.textContent = "The map could not start. Check your connection and WebGL2 support, then reload.";
    outcome = "paused";
    updateDisplay();
    console.error(error);
  } finally {
    window.clearTimeout(timeout);
  }
}

void prepareMap();
