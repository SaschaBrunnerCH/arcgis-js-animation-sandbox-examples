import Basemap from "@arcgis/core/Basemap.js";
import ArcGISMap from "@arcgis/core/Map.js";
import esriConfig from "@arcgis/core/config.js";
import Point from "@arcgis/core/geometry/Point.js";
import TileLayer from "@arcgis/core/layers/TileLayer.js";
import type View from "@arcgis/core/views/View.js";
import { bookmarks } from "./bookmarks.ts";
import type { Dimension, Place } from "./bookmarks.ts";
import type { ViewState } from "./jump.ts";

esriConfig.request.useIdentity = false;

const meshId = "8659b0469b684ff7bdef26ab7740b7d1";
const tiles = (service: string) => new Basemap({
  baseLayers: [new TileLayer({ url: `https://services.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer` })],
});

function screenshotSize({ width, height }: { width: number; height: number }) {
  const scale = Math.min(1, 1280 / width);
  // MapView can crop to a square when only the output width is supplied.
  return { width: Math.round(width * scale), height: Math.round(height * scale), ignorePadding: true };
}

export interface BookmarkView {
  readonly view: ViewState & Pick<View, "attributionItems">;
  show(place: Place, signal: AbortSignal): Promise<void>;
  capture(): Promise<string>;
}

type Mount = (element: HTMLElement) => void;

async function openMap(mount: Mount, signal: AbortSignal): Promise<BookmarkView> {
  await import("@arcgis/map-components/components/arcgis-map");
  signal.throwIfAborted();
  const element = document.createElement("arcgis-map");
  element.hideAttribution = true;
  element.map = new ArcGISMap({ basemap: tiles("World_Topo_Map") });
  element.center = new Point({ longitude: bookmarks.overview.longitude, latitude: bookmarks.overview.latitude });
  element.scale = bookmarks.overview.mapScale;
  mount(element);
  await element.componentOnReady();
  signal.throwIfAborted();
  const { view } = element;
  await view.when();
  signal.throwIfAborted();
  view.ui.components = [];
  return {
    view,
    async show(place, signal) {
      const { longitude, latitude, mapScale } = bookmarks[place];
      await view.goTo({ center: new Point({ longitude, latitude }), scale: mapScale, rotation: 0 }, { animate: false, signal });
    },
    async capture() {
      return (await view.takeScreenshot(screenshotSize(view))).dataUrl;
    },
  };
}

async function openScene(mount: Mount, signal: AbortSignal): Promise<BookmarkView> {
  const [, { default: Camera }, { default: IntegratedMesh3DTilesLayer }, { default: VirtualLighting }] = await Promise.all([
    import("@arcgis/map-components/components/arcgis-scene"),
    import("@arcgis/core/Camera.js"),
    import("@arcgis/core/layers/IntegratedMesh3DTilesLayer.js"),
    import("@arcgis/core/views/3d/environment/VirtualLighting.js"),
  ]);
  signal.throwIfAborted();
  const element = document.createElement("arcgis-scene");
  element.hideAttribution = true;
  const mesh = new IntegratedMesh3DTilesLayer({ portalItem: { id: meshId } });
  element.map = new ArcGISMap({ basemap: tiles("World_Imagery"), ground: "world-elevation", layers: [mesh] });
  element.viewingMode = "global";
  element.camera = new Camera({
    position: { longitude: 5.1224, latitude: 52.075, z: 2200 },
    heading: 2, tilt: 38, fov: 59,
  });
  mount(element);
  await element.componentOnReady();
  signal.throwIfAborted();
  const { view } = element;
  view.environment.lighting = new VirtualLighting();
  await view.when();
  signal.throwIfAborted();
  view.ui.components = [];
  await view.whenLayerView(mesh);
  signal.throwIfAborted();
  return {
    view,
    async show(place, signal) {
      if (place === "lepelenburg") {
        await view.goTo(new Camera({
          position: { x: 570936.2536478874, y: 6816364.497340935, z: 30.844757160171866,
            spatialReference: { wkid: 3857 } },
          heading: 217.97306071575244, tilt: 59.9227051688057, fov: 59,
        }), { animate: false, signal });
      } else {
        const { longitude, latitude, z, sceneScale, heading, tilt } = bookmarks[place];
        await view.goTo({ target: new Point({ longitude, latitude, z }), scale: sceneScale, heading, tilt },
          { animate: false, signal });
      }
    },
    async capture() {
      return (await view.takeScreenshot(screenshotSize(view))).dataUrl;
    },
  };
}

export function openView(dimension: Dimension, mount: Mount, signal: AbortSignal): Promise<BookmarkView> {
  return dimension === "2d" ? openMap(mount, signal) : openScene(mount, signal);
}
