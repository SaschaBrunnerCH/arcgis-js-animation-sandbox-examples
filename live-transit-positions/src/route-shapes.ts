function decodePolyline(encoded: string): number[][] {
  let offset = 0;
  const delta = () => {
    let value = 0;
    for (let shift = 0; shift <= 25 && offset < encoded.length; shift += 5) {
      const part = encoded.charCodeAt(offset++) - 63;
      if (part < 0 || part > 63) break;
      value |= (part & 31) << shift;
      if (part < 32) return value & 1 ? ~(value >> 1) : value >> 1;
    }
    throw new Error("Invalid encoded MBTA route coordinate.");
  };
  const path: number[][] = [];
  let latitude = 0, longitude = 0;
  while (offset < encoded.length) {
    latitude += delta();
    longitude += delta();
    if (Math.abs(latitude) > 9_000_000 || Math.abs(longitude) > 18_000_000) {
      throw new Error("MBTA route coordinate is outside WGS84 bounds.");
    }
    path.push([longitude / 1e5, latitude / 1e5]);
  }
  if (path.length < 2) throw new Error("MBTA route shape needs at least two points.");
  return path;
}

export function parseRoutePaths(payload: unknown): number[][][] {
  if (!payload || typeof payload !== "object" || !("data" in payload) ||
      "errors" in payload || !Array.isArray(payload.data) || !payload.data.length) {
    throw new Error("Expected an MBTA Shapes JSON:API collection.");
  }
  const resources: readonly unknown[] = payload.data;
  const paths: number[][][] = [];
  for (const resource of resources) {
    if (!resource || typeof resource !== "object" || !("type" in resource) || resource.type !== "shape" ||
        !("attributes" in resource) || !resource.attributes || typeof resource.attributes !== "object" ||
        !("polyline" in resource.attributes) || typeof resource.attributes.polyline !== "string") {
      throw new Error("MBTA Shapes response contains an invalid shape.");
    }
    paths.push(decodePolyline(resource.attributes.polyline));
  }
  return paths;
}
