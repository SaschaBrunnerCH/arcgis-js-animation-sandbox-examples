import type { PlumeStyle } from "./emitter.ts";

type Location = readonly [longitude: number, latitude: number];
type FireSegment = readonly [Location, Location, ...Location[]];

export function sampleFireSegment([first, ...rest]: FireSegment): Location[] {
  const points: Location[] = [first];
  let start = first;
  for (const end of rest) {
    const east = (end[0] - start[0]) * 111_320 * Math.cos((start[1] + end[1]) * Math.PI / 360);
    const north = (end[1] - start[1]) * 111_132;
    const steps = Math.ceil(Math.hypot(east, north) / 36);
    if (!steps) continue;
    for (let index = 1; index < steps; index++) {
      const fraction = (index + .24 * Math.sin(index * 2.4)) / steps;
      points.push([start[0] + (end[0] - start[0]) * fraction, start[1] + (end[1] - start[1]) * fraction]);
    }
    points.push(end);
    start = end;
  }
  return points;
}

export const preset = {
  sources: [
    { location: [-119.644, 37.3425], rise: 75, speed: 147 },
    { location: [-119.652, 37.346], rise: 68, speed: 155 },
    { location: [-119.6375, 37.338], rise: 92, speed: 166 },
    { location: [-119.632, 37.3455], rise: 83, speed: 159 },
  ] satisfies { location: [number, number]; rise: number; speed: number }[],
  fireLine: [
    [[-119.6570, 37.3406], [-119.6557, 37.3388], [-119.6539, 37.3384]],
    [[-119.6530, 37.3379], [-119.6524, 37.3369], [-119.6511, 37.3364]],
    [[-119.6504, 37.3358], [-119.6494, 37.3355], [-119.6489, 37.3344], [-119.6479, 37.3341]],
  ] as const satisfies readonly FireSegment[],
  camera: {
    position: { x: -13316293.55653313, y: 4491231.194598873, z: 1812.0975261684507, spatialReference: { wkid: 102100 } },
    heading: 205.67928438157358,
    tilt: 76.0510321911535,
  },
  style: {
    interval: 0.05,
    lifetime: 7.3,
    spread: 25,
    diameter: [63, 275],
    color: [[0.51, 0.46, 0.42], [0.78, 0.78, 0.76]],
    opacity: 0.49,
  } satisfies Omit<PlumeStyle, "rise" | "drift">,
  lineSmoke: {
    profile: "line-smoke", interval: 0.37, lifetime: 9.2,
    rise: 76, speed: 80, diameter: [105, 350], spread: 14, opacity: 0.46,
  } satisfies Omit<PlumeStyle, "color" | "drift"> & { speed: number },
  flame: { diameter: 115, opacity: 0.91 },
};
