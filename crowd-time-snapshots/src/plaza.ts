import "./style.css";
import "@arcgis/core/assets/esri/themes/light/main.css";
import "@arcgis/map-components/components/arcgis-scene";
import Basemap from "@arcgis/core/Basemap.js";
import Camera from "@arcgis/core/Camera.js";
import Graphic from "@arcgis/core/Graphic.js";
import ArcGISMap from "@arcgis/core/Map.js";
import esriConfig from "@arcgis/core/config.js";
import Point from "@arcgis/core/geometry/Point.js";
import Polygon from "@arcgis/core/geometry/Polygon.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import { lngLatToXY } from "@arcgis/core/geometry/support/webMercatorUtils.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import IntegratedMesh3DTilesLayer from "@arcgis/core/layers/IntegratedMesh3DTilesLayer.js";
import TileLayer from "@arcgis/core/layers/TileLayer.js";
import VirtualLighting from "@arcgis/core/views/3d/environment/VirtualLighting.js";
import { replayArea } from "./tracks.ts";

esriConfig.assetsPath = new URL("./", document.baseURI).href;
esriConfig.request.useIdentity = false;

const spatialReference = SpatialReference.WebMercator;
const latitude = 52.089382;
const [originX, originY] = lngLatToXY(5.128367, latitude);
const mapUnitsPerMeter = 1 / Math.cos(latitude * Math.PI / 180);
export const point = (x: number, y: number, z = 0) => Object.assign(new Point({
  x: originX + x * mapUnitsPerMeter,
  y: originY + y * mapUnitsPerMeter,
  spatialReference,
}), { z });
export const scene = document.querySelector("arcgis-scene")!;

export async function openPlaza() {
  const imagery = new TileLayer({ url: "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer" });
  const mesh = new IntegratedMesh3DTilesLayer({ portalItem: { id: "8659b0469b684ff7bdef26ab7740b7d1" } });
  const area = new GraphicsLayer({
    title: "Crowd replay area",
    elevationInfo: { mode: "on-the-ground" },
    graphics: [new Graphic({
      geometry: new Polygon({
        spatialReference,
        rings: [replayArea.map(([x, y]) => {
          const vertex = point(x, y);
          return [vertex.x, vertex.y];
        })],
      }),
      symbol: { type: "simple-fill", color: [255, 246, 204, .13],
        outline: { color: [255, 249, 218, .75], width: 1.25 } },
    })],
  });
  const basemap = new Basemap({ baseLayers: [imagery] });
  const map = new ArcGISMap({ basemap, ground: "world-elevation", layers: [mesh, area] });

  scene.viewingMode = "global";
  scene.camera = new Camera({
    position: { x: 570936.2536478874, y: 6816364.497340935, z: 30.844757160171866, spatialReference },
    heading: 217.97306071575244,
    tilt: 59.9227051688057,
    fov: 59,
  });
  scene.map = map;
  await scene.componentOnReady();
  const { view } = scene;
  view.environment.lighting = new VirtualLighting();
  await view.when();
  await Promise.all([view.whenLayerView(mesh), view.whenLayerView(area)]);
  return { view, map };
}
