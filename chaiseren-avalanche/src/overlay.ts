import type ArcGISMap from "@arcgis/core/Map.js";
import type Extent from "@arcgis/core/geometry/Extent.js";
import type ElevationLayer from "@arcgis/core/layers/ElevationLayer.js";
import MediaLayer from "@arcgis/core/layers/MediaLayer.js";
import ExtentAndRotationGeoreference from "@arcgis/core/layers/support/ExtentAndRotationGeoreference.js";
import ImageElement from "@arcgis/core/layers/support/ImageElement.js";
import LocalMediaElementSource from "@arcgis/core/layers/support/LocalMediaElementSource.js";
import { MIN_THICKNESS, thicknessColor } from "./replay.ts";
import fixture from "./thickness.json";

const { frames, grid } = fixture;

function frameImage(index: number, extent: Extent): ImageElement {
  const canvas = document.createElement("canvas");
  canvas.width = grid.width;
  canvas.height = grid.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot create the frame canvas.");
  const image = context.createImageData(grid.width, grid.height);
  for (const [cell, value] of frames[index].cells) {
    if (value >= MIN_THICKNESS) image.data.set(thicknessColor(value), cell * 4);
  }
  context.putImageData(image, 0, 0);
  return new ImageElement({ image: canvas, georeference: new ExtentAndRotationGeoreference({ extent }) });
}

// excerpt:start
export function addOverlay(map: ArcGISMap, _terrain: ElevationLayer, extent: Extent) {
  const initial = frameImage(0, extent);
  const source = new LocalMediaElementSource({ elements: [initial] });
  const layer = new MediaLayer({ source, spatialReference: extent.spatialReference, title: "Snow-flow thickness" });
  const images = new Map<number, ImageElement>([[0, initial]]);
  map.add(layer, 0);

  return {
    layer,
    draw(index: number) {
      let image = images.get(index);
      if (!image) {
        image = frameImage(index, extent);
        images.set(index, image);
      }
      if (source.elements.at(0) !== image) source.elements.splice(0, 1, image);
    },
  };
}
// excerpt:end
