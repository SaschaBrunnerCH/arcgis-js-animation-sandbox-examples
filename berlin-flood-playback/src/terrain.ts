import Graphic from "@arcgis/core/Graphic.js";
import Mesh from "@arcgis/core/geometry/Mesh.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import FillSymbol3DLayer from "@arcgis/core/symbols/FillSymbol3DLayer.js";
import MeshSymbol3D from "@arcgis/core/symbols/MeshSymbol3D.js";
import type { Grid } from "./grid.ts";

// Use a supported metre-based SceneView reference as a local drawing plane, not a geographic placement.
export const spatialReference = SpatialReference.WebMercator;

export function makeTerrain(grid: Grid) {
  const geometry = new Mesh({
    spatialReference,
    vertexAttributes: { position: grid.positions },
    components: [{
      faces: grid.indices,
      material: { color: "#d3c7ab", metallic: 0, roughness: 1 },
      shading: "flat",
    }],
  });
  const symbol = new MeshSymbol3D({ symbolLayers: [new FillSymbol3DLayer({ castShadows: false })] });
  return new GraphicsLayer({
    elevationInfo: { mode: "absolute-height" },
    graphics: [new Graphic({ geometry, symbol })],
  });
}
