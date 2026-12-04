import Multipoint from "@arcgis/core/geometry/Multipoint.js";
import Point from "@arcgis/core/geometry/Point.js";
import SpatialReference from "@arcgis/core/geometry/SpatialReference.js";
import { projectExecute, projectLoad } from "@arcgis/core/geometry/operators/projectOperator.js";
import type ElevationSampler from "@arcgis/core/layers/support/ElevationSampler.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import { toRenderCoordinates } from "@arcgis/core/views/3d/webgl.js";
import type { Grid } from "./grid.ts";
import type { Fixture } from "./playback.ts";
import { cropCoordinate, registration } from "./registration.ts";

const utm = new SpatialReference({ wkid: registration.wkid });
const wgs84 = SpatialReference.WGS84;

function project(points: Multipoint, spatialReference: SpatialReference) {
  const geometry = projectExecute(points, spatialReference);
  if (geometry?.type !== "multipoint") throw new Error("Could not project the Berlin crop.");
  return geometry;
}

export async function registerCrop(fixture: Fixture, grid: Grid) {
  await projectLoad();
  const places = (positions: ArrayLike<number>) => new Multipoint({
    spatialReference: utm,
    points: Array.from({ length: positions.length / 2 }, (_, i) =>
      cropCoordinate(fixture, positions[2 * i], positions[2 * i + 1])),
  });
  const { width, height } = fixture;
  const extent = project(places([0, 0, width, 0, width, height, 0, height, width / 2, height / 2]), wgs84);
  const vertices = project(places(grid.positions), wgs84);
  return { extent, vertices };
}

export async function cropTarget(ground: Ground, extent: Multipoint, signal: AbortSignal) {
  // Confirm the service supplies this crop; a level ellipsoid is not a terrain fallback.
  const { geometry, sampleInfo } = await ground.queryElevation(extent, { noDataValue: NaN, returnSampleInfo: true, signal });
  if (geometry.points.length !== extent.points.length || geometry.points.some((p) => !Number.isFinite(p[2]))
    || sampleInfo?.length !== extent.points.length || sampleInfo.some(({ demResolution }) => !(demResolution > 0))) {
    throw new Error("Esri terrain did not return elevations for the Berlin crop.");
  }
  return geometry.points.map(([x, y, z]) => new Point({ x, y, z, spatialReference: wgs84 }));
}

export function waterGeometry(view: SceneView, vertices: Multipoint, extent: Multipoint) {
  const center = extent.points[extent.points.length - 1];
  const origin = new Float64Array(3);
  const count = vertices.points.length;
  const surface = new Float32Array(count * 3);
  const up = new Float32Array(count * 3);
  const geographic = new Float64Array(count * 3);
  const base = new Float64Array(count * 3);
  const tip = new Float64Array(count * 3);
  const convert = (source: ArrayLike<number>, target: Float64Array) => {
    if (!toRenderCoordinates(view, source, 0, wgs84, target, 0, target.length / 3)) {
      throw new Error("Could not transform the Berlin crop to global render coordinates.");
    }
  };
  convert([center[0], center[1], 0], origin);
  for (let i = 0; i < count; i++) geographic.set([vertices.points[i][0], vertices.points[i][1], 0], i * 3);
  convert(geographic, base);
  for (let i = 2; i < geographic.length; i += 3) geographic[i] = 1;
  convert(geographic, tip);
  for (let i = 0; i < up.length; i++) up[i] = tip[i] - base[i];
  for (let i = 2; i < geographic.length; i += 3) geographic[i] = NaN;

  let samplerPoints: Multipoint | undefined;
  function sample(sampler: ElevationSampler, requireCoverage = false) {
    const extent = sampler.extent;
    if (!extent) return false;
    if (!samplerPoints?.spatialReference.equals(sampler.spatialReference)) {
      samplerPoints = project(vertices, sampler.spatialReference);
    }
    const { xmin, xmax, ymin, ymax } = extent;
    const points = samplerPoints.points;
    let changed = false;
    for (let i = 0; i < count; i++) {
      const [x, y] = points[i];
      const z = x >= xmin && x <= xmax && y >= ymin && y <= ymax ? sampler.elevationAt(x, y) : NaN;
      if (!Number.isFinite(z) || z === sampler.noDataValue) {
        if (requireCoverage) return false;
        // A close camera may no longer cover the whole crop; keep only previously verified heights.
        continue;
      }
      const elevation = i * 3 + 2;
      if (geographic[elevation] !== z) {
        geographic[elevation] = z;
        changed = true;
      }
    }
    if (!changed) return false;
    // Keep Earth-scale coordinates in doubles until after subtracting the crop origin.
    convert(geographic, tip);
    for (let i = 0; i < tip.length; i++) surface[i] = tip[i] - origin[i % 3];
    return true;
  }
  return { origin, surface, up, sample };
}
import type Ground from "@arcgis/core/Ground.js";
