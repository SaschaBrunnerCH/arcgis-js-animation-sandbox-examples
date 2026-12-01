import type ArcGISMap from "@arcgis/core/Map.js";
import Graphic from "@arcgis/core/Graphic.js";
import type Extent from "@arcgis/core/geometry/Extent.js";
import Mesh from "@arcgis/core/geometry/Mesh.js";
import MeshComponent from "@arcgis/core/geometry/support/MeshComponent.js";
import MeshMaterialMetallicRoughness from "@arcgis/core/geometry/support/MeshMaterialMetallicRoughness.js";
import type ElevationLayer from "@arcgis/core/layers/ElevationLayer.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import fixture from "./thickness.json";
import { buildSurface, meshBuffers } from "./surface.ts";

// excerpt:start
export async function addOverlay(map: ArcGISMap, terrain: ElevationLayer, extent: Extent) {
  const relief = document.querySelector<HTMLSelectElement>("#relief")!;
  const shape = document.querySelector<HTMLSelectElement>("#mesh-shape")!;
  const sampler = await terrain.createElevationSampler(extent, { demResolution: 5, noDataValue: NaN });
  const surfaces = fixture.frames.map(({ cells }) => buildSurface(fixture.grid, cells, (x, y) => sampler.elevationAt(x, y)));
  const layer = new GraphicsLayer({
    title: "Snow-flow thickness mesh",
    elevationInfo: { mode: "absolute-height" },
  });
  const material = new MeshMaterialMetallicRoughness({ metallic: 0, roughness: 0.9 });
  const meshes = new Map<number, Mesh>();
  const graphic = new Graphic({ symbol: { type: "mesh-3d", symbolLayers: [{ type: "fill" }] } });
  layer.add(graphic);
  map.add(layer);

  let visibleIndex: number | undefined;
  function draw(index: number) {
    let mesh = meshes.get(index);
    if (!mesh) {
      const { position, color, faces } = meshBuffers(surfaces[index], Number(relief.value), shape.value === "solid");
      mesh = new Mesh({
        spatialReference: extent.spatialReference,
        vertexAttributes: { position, color },
        components: [new MeshComponent({ faces, material, shading: "flat" })],
      });
      meshes.set(index, mesh);
    }
    graphic.geometry = mesh;
    visibleIndex = index;
    relief.disabled = false;
    shape.disabled = false;
  }

  function redraw() {
    meshes.clear();
    if (visibleIndex !== undefined) draw(visibleIndex);
  }
  relief.addEventListener("change", redraw);
  shape.addEventListener("change", redraw);
  return { layer, draw };
}
// excerpt:end
