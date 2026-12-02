import Graphic from "@arcgis/core/Graphic.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import PointSymbol3D from "@arcgis/core/symbols/PointSymbol3D.js";
import { CrowdNode } from "./crowd-node.ts";
import { openPlaza, point } from "./plaza.ts";
import { enableReplay, showReplayError } from "./replay.ts";
import { defaultPeople, mix, sampleTrack, tracks } from "./tracks.ts";

// Mesh elevations at x = -20, -16, -12, -8, west of the original lawn routes.
const westLawn = [
  [-16, 2.65, 2.64, 2.44, 2.39],
  [-12, 2.69, 2.56, 2.41, 2.34],
  [-8, 2.60, 2.46, 2.35, 2.30],
  [-4, 2.55, 2.44, 2.36, 2.28],
  [0, 2.50, 2.41, 2.34, 2.27],
  [6, 2.50, 2.37, 2.30, 2.23],
  [12, 2.46, 2.37, 2.32, 2.23],
  [16, 2.44, 2.36, 2.30, 2.25],
] as const;

// Approximate the separately surveyed grades of the west path and lawn.
function footHeight(x: number, y: number) {
  if (x < -20) return 2.665 - .065 * Math.max(0, Math.min(1, (y - 4) / 6));
  const lawn = 2.18 - .0065 * x + .00026 * y * y + .004 * Math.max(0, -y - 5);
  if (x >= -4) return lawn;
  const upper = westLawn.findIndex(([north]) => north > y);
  const row = upper < 0 ? westLawn.length - 2 : Math.max(0, upper - 1);
  const a = westLawn[row];
  const b = westLawn[row + 1];
  const column = Math.floor((x + 20) / 4);
  const east = (x + 20) / 4 - column;
  const north = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
  const westHeight = mix(a[column + 1], b[column + 1], north);
  const eastHeight = column === 3 ? lawn : mix(a[column + 2], b[column + 2], north);
  return mix(westHeight, eastHeight, east);
}

async function setup() {
  const { view, map } = await openPlaza();
  const shadowSymbol = new PointSymbol3D({ symbolLayers: [{
    type: "object", resource: { primitive: "cylinder" }, width: .66, depth: .66, height: .004,
    anchor: "bottom", castShadows: false, material: { color: [56, 67, 72, .24] },
  }] });
  const shadows = tracks.map((track) => {
    const { x, y } = sampleTrack(track, 0);
    return new Graphic({ geometry: point(x, y, .02), symbol: shadowSymbol });
  });
  let visible = defaultPeople;
  const contactShadows = new GraphicsLayer({
    title: "Contact shadows",
    elevationInfo: { mode: "relative-to-ground" },
    graphics: shadows.slice(0, visible),
  });
  map.add(contactShadows);
  await view.whenLayerView(contactShadows);
  let onError: (error: unknown) => void = showReplayError;
  const node = new CrowdNode(view, point(0, 0, footHeight(0, 0)), (error) => onError(error));
  view.addHandles({ remove: () => node.destroy() });
  onError = enableReplay(view, (seconds, count) => {
    if (count < visible) contactShadows.removeMany(shadows.slice(count, visible));
    const locations = tracks.slice(0, count).map((track, index) => {
      const sample = sampleTrack(track, seconds);
      // Native ground cues also invalidate the scene on manual seeks under reduced motion.
      shadows[index].geometry = point(sample.x, sample.y, .02);
      return { ...sample, z: footHeight(sample.x, sample.y) };
    });
    if (count > visible) contactShadows.addMany(shadows.slice(visible, count));
    visible = count;
    node.showAt(seconds, locations);
  });
}

setup().catch(showReplayError);
