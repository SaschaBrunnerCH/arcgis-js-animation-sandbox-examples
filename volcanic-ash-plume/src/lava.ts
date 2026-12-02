import Graphic from "@arcgis/core/Graphic.js";
import Polygon from "@arcgis/core/geometry/Polygon.js";
import Polyline from "@arcgis/core/geometry/Polyline.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";

type Coordinate = readonly [longitude: number, latitude: number];

function buildRoute(route: readonly Coordinate[], startDistance: number, widthScale: number, branch: string) {
  const metersPerLongitude = 111_320 * Math.cos(route[0][1] * Math.PI / 180);
  const metersPerLatitude = 111_132;
  const length = (a: Coordinate, b: Coordinate) =>
    Math.hypot((b[0] - a[0]) * metersPerLongitude, (b[1] - a[1]) * metersPerLatitude);
  const points: Coordinate[] = [route[0]];
  for (let segment = 1; segment < route.length; segment++) {
    const before = route[Math.max(0, segment - 2)];
    const start = route[segment - 1];
    const end = route[segment];
    const after = route[Math.min(route.length - 1, segment + 1)];
    const steps = Math.ceil(length(start, end) / 16);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const interpolate = (axis: 0 | 1) => {
        const a = start[axis];
        const b = end[axis];
        const m0 = (b - before[axis]) / 2;
        const m1 = (after[axis] - a) / 2;
        return a + t * (m0 + t * (3 * (b - a) - 2 * m0 - m1 + t * (2 * (a - b) + m0 + m1)));
      };
      points.push([interpolate(0), interpolate(1)]);
    }
    points.push(end);
  }

  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + length(points[i - 1], points[i]));
  const total = distances[distances.length - 1];
  const edges = points.map(([lon, lat], index) => {
    const before = points[Math.max(0, index - 1)];
    const after = points[Math.min(points.length - 1, index + 1)];
    const tangent = length(before, after);
    const east = (after[0] - before[0]) * metersPerLongitude / tangent;
    const north = (after[1] - before[1]) * metersPerLatitude / tangent;
    const s = distances[index];
    const taper = Math.min(1, (s + 7) / 60, (total - s + 5) / 42);
    const width = (19 + 6 * Math.sin(s / 31) + 4 * Math.sin(s / 11)) * taper * widthScale;
    const core = 0.18 * Math.sin(s / 38);
    return [1, core + 0.42, core - 0.34, -0.85 - 0.1 * Math.sin(s / 24)].map((factor) => [
      lon - factor * width * north / metersPerLongitude,
      lat + factor * width * east / metersPerLatitude,
    ]);
  });
  const sections = edges.slice(1).map((current, index) => {
    const previous = edges[index];
    const s = distances[index];
    const hot = 0.7 * (1 - s / total) + 0.3 * (0.5 + 0.5 * Math.sin(s / 19));
    const colors = [[119, 39, 19, 0.92], [255, 64 + 106 * hot, 8 + 40 * hot, 1], [92, 33, 20, 0.92]];
    const strips = colors.map((color, band) => new Graphic({
      attributes: { branch, band },
      geometry: new Polygon({
        spatialReference: { wkid: 4326 },
        rings: [[previous[band], current[band], current[band + 1], previous[band + 1], previous[band]]],
      }),
      symbol: {
        type: "polygon-3d",
        symbolLayers: [{
          type: "fill",
          material: { color },
        }],
      },
    }));
    return { strips, distance: startDistance + distances[index + 1] };
  });
  return { sections, points, distances };
}

export function createLava(route: readonly Coordinate[], branch: readonly Coordinate[]) {
  const layer = new GraphicsLayer({
    title: "Illustrative lava flow",
    elevationInfo: { mode: "on-the-ground" },
  });
  const primary = buildRoute(route, 0, 1, "main");
  const fork = primary.points.findIndex(([lon, lat]) => lon === branch[0][0] && lat === branch[0][1]);
  if (fork < 0) throw new Error("The lava branch must start at a waypoint on the main route.");
  const secondary = buildRoute(branch, primary.distances[fork], 0.72, "branch");
  const sections = [...primary.sections, ...secondary.sections].sort((a, b) => a.distance - b.distance);
  const strips = sections.flatMap((section) => section.strips);
  const glow = new GraphicsLayer({
    title: "Illustrative molten cores",
    visible: false,
    elevationInfo: { mode: "relative-to-ground", offset: 1 },
  });
  const cores = [primary, secondary].map((route, index) => {
    const graphic = new Graphic({
      symbol: {
        type: "line-3d",
        symbolLayers: [{
          type: "path",
          profile: "quad",
          profileRotation: "heading",
          width: index === 0 ? 11 : 8,
          height: 2,
          castShadows: false,
          material: { color: "#ff610d", emissive: { strength: 2.5, source: "color" } },
        }],
      },
    });
    let displayed = 0;
    return (front: number) => {
      const count = route.distances.filter((distance) => distance <= front).length;
      if (count === displayed) return;
      if (count > 1) {
        graphic.geometry = new Polyline({
          spatialReference: { wkid: 4326 },
          paths: [route.points.slice(0, count).map(([lon, lat]) => [lon, lat])],
        });
        if (displayed < 2) glow.add(graphic);
      } else if (displayed > 1) {
        glow.remove(graphic);
      }
      displayed = count;
    };
  });
  let visible = 0;
  return {
    layer,
    glow,
    showAt(seconds: number) {
      const front = seconds * 145;
      let next = visible;
      while (next < sections.length && sections[next].distance <= front) next++;
      while (next > 0 && sections[next - 1].distance > front) next--;
      if (next > visible) layer.addMany(strips.slice(visible * 3, next * 3));
      if (next < visible) layer.removeMany(strips.slice(next * 3, visible * 3));
      if (next !== visible) {
        cores[0](front);
        cores[1](front - primary.distances[fork]);
        visible = next;
      }
      return next === sections.length;
    },
  };
}
