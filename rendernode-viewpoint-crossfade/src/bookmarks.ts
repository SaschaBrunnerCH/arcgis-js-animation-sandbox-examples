import Camera from "@arcgis/core/Camera.js";
import Point from "@arcgis/core/geometry/Point.js";
import type SceneView from "@arcgis/core/views/SceneView.js";

export const bookmarks = {
  overview: { label: "Utrecht overview", longitude: 5.1231, latitude: 52.0905,
    sceneScale: 3100, heading: 350, tilt: 29, z: 15 },
  domplein: { label: "Domplein", longitude: 5.12132, latitude: 52.09066,
    sceneScale: 2100, heading: 329, tilt: 56, z: 41 },
  lepelenburg: { label: "Park Lepelenburg", x: 570936.2536478874, y: 6816364.497340935,
    z: 30.844757160171866, heading: 217.97306071575244, tilt: 59.9227051688057 },
} as const;

export type Place = keyof typeof bookmarks;

export function initialCamera() {
  return new Camera({
    position: { longitude: 5.1224, latitude: 52.075, z: 2200 },
    heading: 2, tilt: 38, fov: 59,
  });
}

export async function goToBookmark(view: SceneView, place: Place, signal: AbortSignal) {
  const options = { animate: false, signal };
  if (place === "lepelenburg") {
    const { x, y, z, heading, tilt } = bookmarks[place];
    await view.goTo(new Camera({ position: { x, y, z, spatialReference: { wkid: 3857 } }, heading, tilt, fov: 59 }), options);
  } else {
    const { longitude, latitude, z, sceneScale, heading, tilt } = bookmarks[place];
    await view.goTo({ target: new Point({ longitude, latitude, z }), scale: sceneScale, heading, tilt }, options);
  }
}
