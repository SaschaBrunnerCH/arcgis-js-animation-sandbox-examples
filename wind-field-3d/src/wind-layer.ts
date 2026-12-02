import type ArcGISMap from "@arcgis/core/Map.js";
import { whenOnce } from "@arcgis/core/core/reactiveUtils.js";
import ImageryTileLayer from "@arcgis/core/layers/ImageryTileLayer.js";
import DimensionalDefinition from "@arcgis/core/layers/support/DimensionalDefinition.js";
import type PixelBlock from "@arcgis/core/layers/support/PixelBlock.js";
import FlowRenderer from "@arcgis/core/renderers/FlowRenderer.js";
import ColorVariable from "@arcgis/core/renderers/visualVariables/ColorVariable.js";
import type LayerView from "@arcgis/core/views/layers/LayerView.js";
import type { WindSlice } from "./slices.ts";

const windService =
  "https://tiledimageservices.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/Global_Average_Wind_Speeds_Month_Altitude/ImageServer";
export const drawOffsetMeters = 8_000;
export const speedStops = [
  { value: 0, color: "#1b57a6" },
  { value: 20, color: "#007f87" },
  { value: 40, color: "#bc9117" },
  { value: 60, color: "#bf5025" },
  { value: 80, color: "#981c57" },
];

export async function loadWind(
  map: ArcGISMap,
  view: {
    readonly updating: boolean;
    whenLayerView(layer: ImageryTileLayer): Promise<Pick<LayerView, "spatialReferenceSupported" | "suspended" | "updating">>;
  },
  slice: WindSlice,
  signal: AbortSignal,
  reportMissingTile: () => void,
  reportPreparing: () => void,
) {
  signal.throwIfAborted();
  const layer = new ImageryTileLayer({
    url: windService,
    title: slice.label,
    elevationInfo: { mode: "absolute-height", offset: drawOffsetMeters },
    multidimensionalDefinition: slice.dimensions.map(value => new DimensionalDefinition(value)),
    renderer: new FlowRenderer({
      flowSpeed: 3,
      trailLength: 20,
      trailWidth: "2px",
      visualVariables: [new ColorVariable({ field: "Magnitude", stops: speedStops })],
    }),
  });

  const fetchTile = layer.fetchTile.bind(layer);
  const usableTile = Promise.withResolvers<void>();
  layer.fetchTile = async (...args) => {
    const pending = () => !signal.aborted && !args[3]?.signal?.aborted;
    try {
      const result: { pixelBlock?: PixelBlock } | null = await fetchTile(...args);
      const block = result?.pixelBlock;
      if (pending() && block?.pixels?.length && block.validPixelCount !== 0) usableTile.resolve();
      return result;
    } catch (error) {
      if (pending()) reportMissingTile();
      throw error;
    }
  };

  signal.addEventListener("abort", () => {
    usableTile.reject(signal.reason);
    map.remove(layer);
    layer.destroy();
  }, { once: true });

  map.add(layer);
  const attached = view.whenLayerView(layer).then(layerView => {
    if (layerView.spatialReferenceSupported === false) {
      throw new Error("The wind layer cannot render in this scene.");
    }
    return layerView;
  });
  const [layerView] = await Promise.all([attached, usableTile.promise]);
  signal.throwIfAborted();
  // Stop the download deadline, but keep the loading badge through SDK render preparation.
  reportPreparing();
  await whenOnce(() => !view.updating && !layerView.updating && !layerView.suspended, { signal });
}
