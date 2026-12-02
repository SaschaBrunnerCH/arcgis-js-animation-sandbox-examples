import { extraRoutes } from "./extra-routes.ts";

export const interval = 2;
export const duration = 24;
export const minPeople = 1;
export const defaultPeople = 18;
export const maxPeople = 100;
export const epoch = Date.UTC(2025, 5, 14, 12);
export const times = Array.from({ length: duration / interval + 1 }, (_, step) => step * interval);
export const groupColors = ["#087d82", "#c46b24", "#6556a4"] as const;
export const replayArea = [[-29, -18], [-29, 18], [-22, 18], [16.8, 12.5], [16.8, -12.5], [-21, -18], [-29, -18]];

export type Observation = { x: number; y: number; heading: number; distance: number };
export type Track = { id: string; group: number; samples: Observation[] };

const bearing = (dx: number, dy: number) => (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
export const mix = (a: number, b: number, fraction: number) => a + (b - a) * fraction;

type Position = [x: number, y: number, idleHeading?: number];
type Route = (seconds: number) => Position;
type Stop = [seconds: number, ...Position];
const stopPosition = ([, x, y, heading]: Stop): Position => [x, y, heading];

function stroll(...stops: Stop[]): Route {
  return (seconds) => {
    const next = stops.findIndex(([time]) => time > seconds);
    if (next === 0) return stopPosition(stops[0]);
    if (next < 0) return stopPosition(stops[stops.length - 1]);
    const [start, x, y, idleHeading] = stops[next - 1];
    const [end, nx, ny] = stops[next];
    const fraction = (seconds - start) / (end - start);
    return [mix(x, nx, fraction), mix(y, ny, fraction), idleHeading];
  };
}

// Northing and easting along the west path traced over the Utrecht mesh.
const path = [[-17, -23.6], [-12, -25.6], [-6, -26.4], [0, -27.35], [6, -27.45], [12, -27.7], [18, -28]] as const;
// Keep southbound visitors west of the raised object near (-26.1, -10.7).
const southboundPath = [path[0], [-14, -24.8], [-12.5, -26.35], [-11.25, -27.25],
  [-9.75, -27.25], [-7.75, -26.75], ...path.slice(2)] as const;

function passer(direction: 1 | -1, index: number): Route {
  const lane = direction === 1 ? path : southboundPath;
  const start = direction === 1 ? -16.3 + index * 2.25 : 16.6 - index * 2.15;
  const speed = .81 + [0, .05, .02, .08, .03, .07][index];
  const delay = [0, .8, 0, 1.35, .4, .6][index];
  return (seconds) => {
    const y = start + direction * speed * Math.max(0, seconds - delay);
    const upper = lane.findIndex(([north]) => north > y);
    const [y0, x0] = lane[upper - 1];
    const [y1, x1] = lane[upper];
    return [mix(x0, x1, (y - y0) / (y1 - y0)) + (direction === 1 ? 1.4 : 0), y, direction === 1 ? 0 : 180];
  };
}

const northPair = (side: number) => stroll([0, -3 + side * .65, 7.55 + side * .55],
  [10, 4.2 + side * .65, 7.3 + side * .55], [24, 14.6 + side * .65, 8.1 + side * .55]);
const northReturn = (side: number) => stroll([0, 14.1 + side * .5, 11.25 + side * .55],
  [12, 6.9 + side * .5, 10.75 + side * .55], [24, -2.9 + side * .5, 10.3 + side * .55]);
const southPair = (side: number) => stroll([0, 12.7 + side * .68, -8.05 + side * .54],
  [8, 7.8 + side * .68, -8.3 + side * .54], [12, 7.8 + side * .68, -8.3 + side * .54],
  [24, -1.6 + side * .68, -8.1 + side * .54]);
const southReturn = (side: number) => stroll([0, -3 + side * .55, -11.5 + side * .54],
  [3, -3 + side * .55, -11.5 + side * .54], [24, 13.7 + side * .55, -10.95 + side * .54]);

// Lower density levels are prefixes of the same roster, not new layouts.
const routes: Route[] = [
  passer(1, 0), passer(-1, 0), northPair(-1), northPair(1),
  stroll([0, -2, 1.2], [8, 2.4, 1.2, 72], [16, 2.4, 1.2], [24, -2.5, 3.2]),
  stroll([2, 6.5, 3.85, 235], [8, 3.8, 2.1, 224], [16, 3.8, 2.1], [24, 9.2, 3.6]),
  southPair(-1), southPair(1), passer(1, 1), passer(-1, 1),
  stroll([0, 5.2, -3.2], [8, 3.75, .2, 325], [16, 3.75, .2], [24, 3.5, -4.6]),
  northReturn(-1), northReturn(1), passer(1, 2), passer(-1, 2),
  southReturn(-1), southReturn(1),
  stroll([0, 15.6, 3], [8, 10.6, 2.5], [14, 7.7, 1.7], [24, 4.9, 1.2]),

  passer(1, 3), passer(-1, 3),
  stroll([0, -3.2, -5.35], [10, 3.3, -5.55], [24, 13.6, -5.65]),
  stroll([0, 3.8, 5.45], [8, 8.5, 5.65], [12, 8.5, 5.65], [24, 15.8, 5.15]),
  passer(1, 4), passer(-1, 4),
  stroll([0, 11.5, -2], [12, 7.9, -1.05], [24, 5.7, -2.1]),
  stroll([0, -.5, -1.1], [6, -2.7, -2.1], [14, -2.7, -2.1], [24, -.8, -4.65]),
  stroll([0, 3.9, -3.6], [8, 1, -3.85], [18, -2.8, -4.05], [24, -3.65, -3.7]),
  passer(1, 5), passer(-1, 5),
  stroll([0, 4.6, -6.55], [7, 4.3, -6.7], [15, 2, -6.75], [24, -2.7, -7.05]),
  stroll([0, 12.7, 4.3], [6, 10.1, 4.15], [12, 6.6, 4.15], [24, .3, 4.25]),
  stroll([0, 15.8, -.3], [9, 15.2, 1.5], [15, 15.2, 1.5], [24, 16, 4]),
  stroll([0, -.8, 5.8], [6, .9, 5.3], [14, .9, 5.3], [24, 4.8, 5.5]),
  stroll([0, 9.9, -3.9], [6, 12.2, -3.95], [16, 12.2, -3.95], [24, 14.3, -7.2]),
  stroll([0, 4.2, 9.3], [12, 7.7, 9.25], [24, 12.7, 9.55]),
  stroll([0, 1.9, -9.75], [4, 1.9, -9.75], [14, 5.5, -9.75], [24, 9.2, -9.55]),
  ...extraRoutes.map(([x, y, nx, ny, start, end]) => stroll([start, x, y], [end, nx, ny])),
];

export const tracks: Track[] = routes.map((route, index) => {
  const group = index % groupColors.length;
  const positions = times.map(route);
  const [x0, y0, idleHeading] = positions[0];
  const firstMove = positions.find(([x, y]) => x !== x0 || y !== y0);
  let heading = idleHeading ?? (firstMove ? bearing(firstMove[0] - x0, firstMove[1] - y0) : 0);
  let distance = 0;
  const samples = positions.map(([x, y, idle], step) => {
    if (step > 0) {
      const [px, py] = positions[step - 1];
      distance += Math.hypot(x - px, y - py);
    }
    if (step < positions.length - 1) {
      const [nx, ny] = positions[step + 1];
      if (nx !== x || ny !== y) heading = bearing(nx - x, ny - y);
      else if (idle !== undefined) heading = idle;
    }
    return { x, y, heading, distance };
  });
  return { id: `P${String(index + 1).padStart(2, "0")}`, group, samples };
});

// excerpt:start
export function sampleTrack(track: Track, seconds: number) {
  const time = Math.max(0, Math.min(duration, seconds));
  const index = Math.min(times.length - 2, Math.floor(time / interval));
  const fraction = (time - times[index]) / interval;
  const a = track.samples[index];
  const b = track.samples[index + 1];
  if (fraction === 1) return b;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    x: mix(a.x, b.x, fraction),
    y: mix(a.y, b.y, fraction),
    heading: dx !== 0 || dy !== 0 ? bearing(dx, dy) : a.heading,
    distance: mix(a.distance, b.distance, fraction),
  };
}
// excerpt:end
