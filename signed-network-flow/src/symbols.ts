import Graphic from "@arcgis/core/Graphic.js";
import Polyline from "@arcgis/core/geometry/Polyline.js";
import CIMSymbol from "@arcgis/core/symbols/CIMSymbol.js";
import SimpleLineSymbol from "@arcgis/core/symbols/SimpleLineSymbol.js";
import type { CIMColor, CIMSymbolAnimation, CIMSymbolAnimationMoveAlongLine } from "@arcgis/core/symbols/cim/types.js";
import { NODES, type Edge } from "./network.ts";
import type { Reading } from "./timeline.ts";

// excerpt:start
const COLORS = {
  inward: [29, 90, 139, 255],
  outward: [159, 60, 31, 255],
} satisfies Record<"inward" | "outward", CIMColor>;
const SPACING_PT = 27;
const SPEED_PT_PER_SECOND = 38;

function arrowSymbol(kind: "inward" | "outward", moving: boolean, size: number) {
  const properties = {
    type: "CIMAnimatedSymbolProperties",
    duration: SPACING_PT / SPEED_PT_PER_SECOND,
    playAnimation: moving,
    repeatType: "Loop",
    easing: "Linear",
    repeatDelay: 0,
    randomizeStartTime: false,
  } as const;
  const motion = {
    type: "CIMSymbolAnimationMoveAlongLine",
    movementType: "Speed",
    speed: SPEED_PT_PER_SECOND,
    animatedSymbolProperties: properties,
  } satisfies CIMSymbolAnimationMoveAlongLine & { type: "CIMSymbolAnimationMoveAlongLine" };

  return new CIMSymbol({
    data: {
      type: "CIMSymbolReference",
      symbol: {
        type: "CIMLineSymbol",
        symbolLayers: [{
          type: "CIMVectorMarker",
          enable: true,
          size,
          respectFrame: true,
          frame: { xmin: -7, ymin: -6, xmax: 7, ymax: 6 },
          markerPlacement: {
            type: "CIMMarkerPlacementAlongLineSameSize",
            angleToLine: true,
            keepUpright: false,
            placementTemplate: [SPACING_PT],
          },
          // 5.2.9 declares the line-motion type but omits it from the animation union.
          animations: [motion as unknown as CIMSymbolAnimation],
          markerGraphics: [{
            type: "CIMMarkerGraphic",
            geometry: { rings: [[[-7, -6], [-3, 0], [-7, 6], [0, 6], [7, 0], [0, -6], [-7, -6]]] },
            symbol: {
              type: "CIMPolygonSymbol",
              symbolLayers: [
                { type: "CIMSolidStroke", enable: true, width: 0.9, color: [255, 255, 255, 255] },
                { type: "CIMSolidFill", enable: true, color: COLORS[kind] },
              ],
            },
          }],
        }],
      },
    },
  });
}

const arrowsAtSize = (size: number) => ({
  inward: { moving: arrowSymbol("inward", true, size), held: arrowSymbol("inward", false, size) },
  outward: { moving: arrowSymbol("outward", true, size), held: arrowSymbol("outward", false, size) },
});
const arrowSymbols = { focus: arrowsAtSize(12), overview: arrowsAtSize(7) };

export function createLinkGraphics(edge: Edge) {
  const path = [[...NODES[edge.from].coordinate], [...NODES[edge.to].coordinate]];
  const polyline = (points: number[][]) => new Polyline({ paths: [points], spatialReference: { wkid: 4326 } });
  const geometry = polyline(path);

  // The canonical stroke never changes. CIM follows two fixed directional placements.
  return {
    stroke: new Graphic({ geometry, attributes: { edgeId: edge.id } }),
    outward: new Graphic({ geometry, visible: false, attributes: { edgeId: edge.id } }),
    inward: new Graphic({ geometry: polyline([...path].reverse()), visible: false, attributes: { edgeId: edge.id } }),
  };
}

export function drawLink(graphics: ReturnType<typeof createLinkGraphics>, reading: Reading, moving: boolean, overview = false) {
  const { kind, forwardGW } = reading;
  const direction = kind === "inward" || kind === "outward" ? kind : null;
  const width = (2.2 + 5.8 * Math.min(Math.abs(forwardGW ?? 0) / 3, 1)) * (overview ? .62 : 1);
  const color = direction ? [...COLORS[direction].slice(0, 3), 0.75] : [104, 112, 124, 1];
  graphics.stroke.symbol = new SimpleLineSymbol({
    width,
    color,
    cap: "round",
    style: kind === "missing" ? "short-dash" : "solid",
  });
  if (direction) {
    const graphic = graphics[direction];
    const symbol = arrowSymbols[overview ? "overview" : "focus"][direction][moving ? "moving" : "held"];
    if (graphic.symbol !== symbol) graphic.symbol = symbol;
  }
  graphics.outward.visible = direction === "outward";
  graphics.inward.visible = direction === "inward";
}
// excerpt:end
