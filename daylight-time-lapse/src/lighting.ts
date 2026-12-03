import SunLighting from "@arcgis/core/views/3d/environment/SunLighting.js";
import { sunDate } from "./timeline.ts";

// excerpt:start
export function createSun() {
  return new SunLighting({
    date: sunDate(0),
    cameraTrackingEnabled: false,
    directShadowsEnabled: true,
  });
}

export function setSun(lighting: SunLighting, minute: number, objectShadows: boolean) {
  const instant = sunDate(minute);
  if (lighting.date.getTime() !== instant.getTime()) lighting.date = instant;
  if (lighting.directShadowsEnabled !== objectShadows) lighting.directShadowsEnabled = objectShadows;
  return instant;
}
// excerpt:end
