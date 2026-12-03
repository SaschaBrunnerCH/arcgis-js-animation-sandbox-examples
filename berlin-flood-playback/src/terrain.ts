import Graphic from "@arcgis/core/Graphic.js";
import Mesh from "@arcgis/core/geometry/Mesh.js";
import Point from "@arcgis/core/geometry/Point.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import { createBox } from "@arcgis/core/geometry/support/meshUtils.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import FillSymbol3DLayer from "@arcgis/core/symbols/FillSymbol3DLayer.js";
import MeshSymbol3D from "@arcgis/core/symbols/MeshSymbol3D.js";
import type { Grid } from "./grid.ts";
import type { Fixture } from "./playback.ts";

// Use a supported metre-based SceneView reference as a local drawing plane, not a geographic placement.
export const spatialReference = SpatialReference.WebMercator;

const buildings = [
  [12, 13, 6, 5, 5], [21, 13, 7, 5, 7], [42, 29, 8, 5, 5],
  [52, 30, 6, 5, 6], [64, 39, 7, 5, 7], [74, 47, 6, 5, 5], [97, 54, 6, 5, 6],
] as const;

export function makeSite(grid: Grid, fixture: Fixture) {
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
  const { width, height, domain } = fixture;
  const structures = buildings.map(([column, row, across, along, tall]) => {
    let base = Infinity;
    // Include neighbors that contribute to terrain corner heights along the footprint.
    for (let y = row - 1; y <= row + along; y++) {
      for (let x = column - 1; x <= column + across; x++) {
        const cell = y * width + x;
        if (domain[cell]) base = Math.min(base, grid.positions[cell * 3 + 2]);
      }
    }
    if (!Number.isFinite(base)) throw new Error("An illustrative building has no terrain underneath it.");
    const position = new Point({
      x: column + across / 2 - width / 2, y: height / 2 - row - along / 2, z: base,
      spatialReference,
    });
    const geometry = createBox(position, {
      vertexSpace: "georeferenced",
      size: { width: across, depth: along, height: tall },
      material: { color: "#636f78" },
    });
    return new Graphic({ geometry, symbol });
  });
  return new GraphicsLayer({
    elevationInfo: { mode: "absolute-height" },
    graphics: [new Graphic({ geometry, symbol }), ...structures],
  });
}
