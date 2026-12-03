export const SITE = { longitude: -4.4858, latitude: 48.39065 };
export const BASE_METRES = 0;

const WGS84_A = 6_378_137;
const WGS84_E2 = 0.00669437999014;
const TO_RADIANS = Math.PI / 180;
const latitude = SITE.latitude * TO_RADIANS;
const w = Math.sqrt(1 - WGS84_E2 * Math.sin(latitude) ** 2);
const metresPerDegreeEast = WGS84_A / w * Math.cos(latitude) * TO_RADIANS;
const metresPerDegreeNorth = WGS84_A * (1 - WGS84_E2) / w ** 3 * TO_RADIANS;

export function positionAt(east: number, north: number, z = BASE_METRES): [number, number, number] {
  // Linearize the ellipsoid at the anchor for this small local footprint.
  return [SITE.longitude + east / metresPerDegreeEast, SITE.latitude + north / metresPerDegreeNorth, z];
}

export function footprint(polygon: number[][][]) {
  return polygon.map((ring, index) => {
    const points = ring.map(([x, y]) => [x, y, BASE_METRES]);
    const [x0, y0] = points[0];
    const area = points.slice(1).reduce((sum, [x, y], i) =>
      sum + (points[i][0] - x0) * (y - y0) - (x - x0) * (points[i][1] - y0), 0);
    // ArcGIS polygons use clockwise exteriors and counterclockwise holes.
    return (area < 0) === (index === 0) ? points : points.reverse();
  });
}
