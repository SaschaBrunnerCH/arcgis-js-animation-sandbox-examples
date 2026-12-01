import "./config.ts";
import "@arcgis/core/assets/esri/themes/light/main.css";
import "@esri/calcite-components/main.css";
import "./style.css";
import "@arcgis/map-components/components/arcgis-map";
import "@arcgis/map-components/components/arcgis-zoom";
import "@arcgis/map-components/components/arcgis-home";
import "@esri/calcite-components/components/calcite-button";
import ArcGISMap from "@arcgis/core/Map.js";
import Graphic from "@arcgis/core/Graphic.js";
import Point from "@arcgis/core/geometry/Point.js";
import Polyline from "@arcgis/core/geometry/Polyline.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import observations from "./observations.json";
import rail from "./rail.json";
import { interpolate, parseObservations, playbackTime } from "./timeline.ts";

const PLAYBACK_RATE = 24;
const viewElement = document.querySelector("arcgis-map")!;
const button = document.querySelector("calcite-button")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const spatialReference = { wkid: 3857 };
const track = parseObservations(observations);
const line = new Polyline({ paths: [rail.path], spatialReference: { wkid: rail.wkid } });
const layer = new GraphicsLayer({
  graphics: [
    new Graphic({ geometry: line, symbol: { type: "simple-line", color: [159, 176, 191, 1], width: 3 } }),
    ...track.map(({ x, y }) => new Graphic({
      geometry: new Point({ x, y, spatialReference }),
      symbol: { type: "simple-marker", color: "#ffffff", size: 8, outline: { color: [0, 122, 194, 1], width: 2 } },
    })),
  ],
});
const train = new Graphic({
  symbol: {
    type: "simple-marker", style: "circle", color: "#f89927", size: 18,
    outline: { color: "#ffffff", width: 2.5 },
  },
});
layer.add(train);
viewElement.map = new ArcGISMap({ basemap: "gray-vector", layers: [layer] });
viewElement.extent = line.extent!.clone().expand(1.25);

const firstTime = track[0].time;
const lastTime = track[track.length - 1].time;
let elapsed = 0;
let started = 0;
let frame = 0;
let playing = false;

function draw(elapsedMs: number) {
  const time = playbackTime(firstTime, lastTime, elapsedMs, PLAYBACK_RATE);
  const { x, y } = interpolate(track, time);
  train.geometry = new Point({ x, y, spatialReference });
}

function tick(now: number) {
  draw(elapsed + now - started);
  frame = requestAnimationFrame(tick);
}

async function prepare() {
  draw(0);
  await viewElement.viewOnReady();
  viewElement.constraints.snapToZoom = false;
  viewElement.constraints.rotationEnabled = false;
  await viewElement.view.whenLayerView(layer);
  button.disabled = false;
  status.textContent = "Paused. Dots mark recorded positions; the orange train is interpolated between them.";
  button.addEventListener("click", () => {
    playing = !playing;
    const now = performance.now();
    if (playing) {
      started = now;
      frame = requestAnimationFrame(tick);
    } else {
      elapsed += now - started;
      cancelAnimationFrame(frame);
      draw(elapsed);
    }
    button.textContent = playing ? "Pause" : "Play";
    button.iconStart = playing ? "pause" : "play";
    status.textContent = playing ? `Playing at ${PLAYBACK_RATE}× recorded time.` : "Paused at the current position.";
  });
}

void prepare().catch((error: unknown) => {
  status.textContent = "The map could not start. This example needs WebGL2.";
  console.error(error);
});
