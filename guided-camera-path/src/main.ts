import "./style.css";
import "@arcgis/core/assets/esri/themes/light/main.css";
import "@arcgis/map-components/components/arcgis-scene";
import ArcGISMap from "@arcgis/core/Map.js";
import Camera from "@arcgis/core/Camera.js";
import esriConfig from "@arcgis/core/config.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import Point from "@arcgis/core/geometry/Point.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import { geodeticUtilsCalculateDistanceAndAzimuth, geodeticUtilsLoad } from "@arcgis/core/geometry/operators/geodeticUtilsOperator.js";
import { projectExecute, projectLoad } from "@arcgis/core/geometry/operators/projectOperator.js";
import { buildPath, duration, subject, waypoints, type Point3 } from "./path.ts";

esriConfig.assetsPath = new URL("./", document.baseURI).href;
esriConfig.request.useIdentity = false;

const scene = document.querySelector("arcgis-scene")!;
const play = document.querySelector<HTMLButtonElement>("#playback")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const time = document.querySelector<HTMLOutputElement>("#camera-time")!;
const seek = document.querySelector<HTMLInputElement>("#seek")!;
const status = document.querySelector<HTMLElement>("#status")!;
const lv95 = new SpatialReference({ wkid: 2056 });
const path = buildPath(waypoints);

function drawDiagram() {
  const svg = document.querySelector<SVGSVGElement>("#route")!;
  const positions = [...path.samples.map(({ point }) => point), subject];
  const left = Math.min(...positions.map(([x]) => x));
  const top = Math.max(...positions.map(([, y]) => y));
  const width = Math.max(...positions.map(([x]) => x)) - left;
  const height = top - Math.min(...positions.map(([, y]) => y));
  const scale = Math.min(256 / width, 108 / height);
  const project = ([x, y]: Point3) =>
    [20 + (x - left) * scale, 16 + (top - y) * scale] as const;
  const svgElement = (tag: "circle" | "text", attrs: Record<string, string | number>) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
    svg.append(element);
    return element;
  };

  svg.querySelector("polyline")!.setAttribute("points", path.samples.map(({ point }) => project(point).join(",")).join(" "));
  const [sx, sy] = project(subject);
  svgElement("circle", { cx: sx, cy: sy, r: 3, class: "subject" });
  svgElement("text", { x: sx + 8, y: sy + 4, class: "mountain" }).textContent = "Eiger";
  waypoints.forEach((point, i) => {
    const [x, y] = project(point);
    svgElement("circle", { cx: x, cy: y, r: 10, class: "waypoint" });
    svgElement("text", { x, y, class: "number" }).textContent = String(i + 1);
  });
  const marker = svgElement("circle", { r: 13, class: "current" });
  return (point: Point3) => {
    const [x, y] = project(point);
    marker.setAttribute("cx", String(x));
    marker.setAttribute("cy", String(y));
  };
}

const markCamera = drawDiagram();

function globePoint([x, y, z]: Point3) {
  const point = projectExecute(new Point({ x, y, spatialReference: lv95 }), SpatialReference.WGS84);
  if (point?.type !== "point") throw new Error("Could not project an LV95 camera point to WGS84.");
  point.z = z;
  return point;
}

function bindPlayback(view: SceneView, cameraAt: (position: Point3) => Camera) {
  const durationSeconds = duration / 1000;
  let elapsed = 0;
  let startedAt: number | undefined;
  let frame: number | undefined;

  const draw = () => {
    const fraction = elapsed / duration;
    const point = path.at(fraction);
    view.camera = cameraAt(point);
    markCamera(point);
    const seconds = (elapsed / 1000).toFixed(1);
    seek.value = seconds;
    seek.setAttribute("aria-valuetext", `${seconds} of ${durationSeconds} seconds`);
    time.value = `${seconds} / ${durationSeconds} s`;
  };

  function stop(message: string) {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    startedAt = undefined;
    play.textContent = elapsed === duration ? "Replay" : "Play";
    status.textContent = message;
  }

  function tick(now: number) {
    if (startedAt === undefined) return;
    elapsed = Math.min(duration, Math.max(elapsed, now - startedAt));
    draw();
    if (elapsed < duration) frame = requestAnimationFrame(tick);
    else stop("Flight complete.");
  }

  play.addEventListener("click", () => {
    if (startedAt !== undefined) {
      stop("Flight paused.");
      return;
    }
    if (elapsed === duration) elapsed = 0;
    draw();
    startedAt = performance.now() - elapsed;
    play.textContent = "Pause";
    status.textContent = "Flight playing.";
    frame = requestAnimationFrame(tick);
  });
  reset.addEventListener("click", () => {
    elapsed = 0;
    stop("Ready to fly.");
    draw();
  });
  seek.addEventListener("pointerdown", () => {
    if (startedAt !== undefined) stop("Flight paused.");
  });
  seek.addEventListener("input", () => {
    elapsed = seek.valueAsNumber * 1000;
    stop(elapsed === duration ? "Flight complete." : "Flight paused.");
    draw();
  });
  const pauseForNavigation = () => {
    if (startedAt !== undefined) stop("Flight paused for manual navigation.");
  };
  scene.addEventListener("pointerdown", pauseForNavigation, { capture: true });
  scene.addEventListener("wheel", pauseForNavigation, { capture: true, passive: true });
  scene.addEventListener("keydown", pauseForNavigation, { capture: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && startedAt !== undefined) stop("Flight paused.");
  });

  seek.max = String(durationSeconds);
  draw();
  status.textContent = "Ready to fly.";
  play.disabled = reset.disabled = seek.disabled = false;
}

async function setup() {
  await Promise.all([projectLoad(), geodeticUtilsLoad()]);
  const target = globePoint(subject);
  const cameraAt = (eye: Point3) => {
    const position = globePoint(eye);
    const { distance, azimuth12 } = geodeticUtilsCalculateDistanceAndAzimuth(position, target);
    // Over this short route, surface distance approximates horizontal distance to the target.
    const tilt = Math.atan2(distance, eye[2] - subject[2]) * 180 / Math.PI;
    return new Camera({ position, heading: azimuth12, tilt });
  };
  const map = new ArcGISMap({ basemap: "satellite", ground: "world-elevation" });
  const { basemap } = map;
  if (!basemap) throw new Error("Could not initialize the Esri World Imagery basemap.");
  scene.camera = cameraAt(path.at(0));
  scene.map = map;
  await scene.componentOnReady();
  const { view } = scene;
  await Promise.all([view.when(), basemap.loadAll(), map.ground.loadAll()]);
  await Promise.all(basemap.baseLayers.toArray().map((layer) => view.whenLayerView(layer)));
  if (view.viewingMode !== "global" || !view.spatialReference.isWebMercator) {
    throw new Error("The view did not open as a Web Mercator globe.");
  }
  bindPlayback(view, cameraAt);
}

setup().catch((error: unknown) => {
  console.error(error);
  status.textContent = "The 3D scene could not load. Check WebGL2 and your internet connection.";
});
