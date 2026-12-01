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
import Polyline from "@arcgis/core/geometry/Polyline.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import CIMSymbol from "@arcgis/core/symbols/CIMSymbol.js";
import type { CIMSymbolAnimation, CIMSymbolAnimationMoveAlongLine } from "@arcgis/core/symbols/cim/types.js";
import route from "./route.json";

const viewElement = document.querySelector("arcgis-map")!;
const button = document.querySelector("calcite-button")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;

// excerpt:start
const ARROW_SPEED_PT_PER_SECOND = 54;
const ARROW_SPACING_PT = 36;

function createRouteSymbol(playing: boolean) {
  const properties = {
    type: "CIMAnimatedSymbolProperties",
    duration: ARROW_SPACING_PT / ARROW_SPEED_PT_PER_SECOND,
    playAnimation: playing,
    repeatType: "Loop",
    easing: "Linear",
    repeatDelay: 0,
    randomizeStartTime: false,
  } as const;
  const motion = {
    type: "CIMSymbolAnimationMoveAlongLine",
    movementType: "Speed",
    speed: ARROW_SPEED_PT_PER_SECOND,
    animatedSymbolProperties: properties,
  } satisfies CIMSymbolAnimationMoveAlongLine & { type: "CIMSymbolAnimationMoveAlongLine" };

  return new CIMSymbol({
    data: {
      type: "CIMSymbolReference",
      symbol: {
        type: "CIMLineSymbol",
        symbolLayers: [
          {
            type: "CIMVectorMarker",
            enable: true,
            size: 15,
            respectFrame: true,
            frame: { xmin: -8, ymin: -6, xmax: 8, ymax: 6 },
            markerPlacement: {
              type: "CIMMarkerPlacementAlongLineSameSize",
              angleToLine: true,
              keepUpright: false,
              placementTemplate: [ARROW_SPACING_PT],
            },
            // The public 5.2.9 animation union omits the documented line-motion type.
            animations: [motion as unknown as CIMSymbolAnimation],
            markerGraphics: [{
              type: "CIMMarkerGraphic",
              geometry: { rings: [[[-8, -5], [-3, 0], [-8, 5], [1, 5], [8, 0], [1, -5], [-8, -5]]] },
              symbol: {
                type: "CIMPolygonSymbol",
                symbolLayers: [{ type: "CIMSolidFill", enable: true, color: [0, 122, 194, 255] }],
              },
            }],
          },
        ],
      },
    },
  });
}
// excerpt:end

const geometry = new Polyline({ paths: [route.path], spatialReference: { wkid: route.wkid } });
const track = new GraphicsLayer({
  graphics: [new Graphic({ geometry, symbol: { type: "simple-line", width: 9, color: [196, 227, 247, 0.9], cap: "round", join: "round" } })],
});
viewElement.map = new ArcGISMap({ basemap: "gray-vector", layers: [track] });
viewElement.extent = geometry.extent!.clone().expand(1.3);

async function prepare() {
  await viewElement.viewOnReady();
  viewElement.constraints.snapToZoom = false;
  viewElement.constraints.rotationEnabled = false;
  await viewElement.view.whenLayerView(track);
  const arrows = new Graphic({ geometry, symbol: createRouteSymbol(false) });
  viewElement.graphics.add(arrows);
  let playing = false;
  button.disabled = false;
  status.textContent = "Paused. Select Play to move the arrows.";
  button.addEventListener("click", () => {
    playing = !playing;
    arrows.symbol = createRouteSymbol(playing);
    button.textContent = playing ? "Pause" : "Play";
    button.iconStart = playing ? "pause" : "play";
    status.textContent = playing ? "Playing native CIM animation." : "Paused at the static symbol placement.";
  });
}

void prepare().catch((error: unknown) => {
  status.textContent = "The map could not start. This example needs WebGL2.";
  console.error(error);
});
