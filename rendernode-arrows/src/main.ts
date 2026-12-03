import "./config.ts";
import "@esri/calcite-components/main.css";
import "./style.css";
import "@arcgis/map-components/components/arcgis-scene";
import "@arcgis/map-components/components/arcgis-zoom";
import "@arcgis/map-components/components/arcgis-home";
import "@arcgis/map-components/components/arcgis-compass";
import "@esri/calcite-components/components/calcite-button";
import ArcGISMap from "@arcgis/core/Map.js";
import Camera from "@arcgis/core/Camera.js";
import Graphic from "@arcgis/core/Graphic.js";
import Point from "@arcgis/core/geometry/Point.js";
import Polyline from "@arcgis/core/geometry/Polyline.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import ColorBackground from "@arcgis/core/webscene/background/ColorBackground.js";
import { RouteArrows } from "./route-arrows.ts";
import route from "./route.json";

const viewElement = document.querySelector("arcgis-scene")!;
const button = document.querySelector("calcite-button")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;

const spatialReference = new SpatialReference({ wkid: route.wkid });
const geometry = new Polyline({ paths: [route.path], hasZ: true, spatialReference });
const layer = new GraphicsLayer({
  elevationInfo: { mode: "absolute-height" },
  graphics: [new Graphic({
    geometry,
    symbol: { type: "simple-line", color: [196, 227, 247, 0.9], width: 9, cap: "round", join: "round" },
  })],
});
const center = geometry.extent!.center!;
viewElement.spatialReference = spatialReference;
viewElement.map = new ArcGISMap({ basemap: "gray-vector", layers: [layer] });
viewElement.camera = new Camera({
  position: new Point({ x: center.x - 300, y: center.y - 2000, z: 1700, spatialReference }),
  tilt: 48,
  heading: 8,
});

let elapsed = 0;
let started = 0;
let playing = false;

async function prepare() {
  await viewElement.viewOnReady();
  // The scene's attribution is in its shadow root; keep the SDK credits and allow them to wrap.
  const sceneRoot = viewElement.shadowRoot;
  if (sceneRoot) {
    const attributionStyle = new CSSStyleSheet();
    attributionStyle.replaceSync(`
      .esri-attribution__sources { white-space: normal; overflow: visible; overflow-wrap: anywhere; line-height: 1.5; }
      @media (max-width: 32rem) {
        .esri-attribution { flex-wrap: wrap; }
        .esri-attribution__sources { box-sizing: border-box; flex-basis: 100%; padding-inline: .5rem; }
        .esri-attribution__powered-by { margin-inline-start: auto; padding-inline: .5rem; }
      }
    `);
    sceneRoot.adoptedStyleSheets = [...sceneRoot.adoptedStyleSheets, attributionStyle];
  }
  const { environment } = viewElement;
  environment.atmosphereEnabled = false;
  environment.starsEnabled = false;
  environment.background = new ColorBackground({ color: "#f5f9fc" });
  await viewElement.view.whenLayerView(layer);
  const node = new RouteArrows(
    viewElement.view, route.path, spatialReference,
    () => ({ seconds: (elapsed + (playing ? performance.now() - started : 0)) / 1000, playing }),
    () => {
      button.disabled = false;
      status.textContent = "Paused. Select Play to move the GPU arrows.";
    },
  );
  node.requestRender();
  button.addEventListener("click", () => {
    const now = performance.now();
    if (playing) elapsed += now - started;
    else started = now;
    playing = !playing;
    node.requestRender();
    button.textContent = playing ? "Pause" : "Play";
    button.iconStart = playing ? "pause" : "play";
    status.textContent = playing ? "Playing the instanced arrows." : "Paused at the current position.";
  });
}

void prepare().catch((error: unknown) => {
  status.textContent = "The scene could not start. This example needs WebGL2.";
  console.error(error);
});
