export const bookmarks = {
  overview: { label: "Utrecht overview", longitude: 5.1237, latitude: 52.0905, mapScale: 14500,
    sceneScale: 9600, heading: 350, tilt: 29, z: 15 },
  domplein: { label: "Domplein", longitude: 5.12132, latitude: 52.09066, mapScale: 3600,
    sceneScale: 2100, heading: 329, tilt: 56, z: 41 },
  lepelenburg: { label: "Park Lepelenburg", longitude: 5.12837, latitude: 52.08938, mapScale: 3600,
    sceneScale: 2100, heading: 218, tilt: 60, z: 0 },
} as const;

export type Place = keyof typeof bookmarks;
export type Dimension = "2d" | "3d";
export type Shot = { place: Place; dimension: Dimension };
