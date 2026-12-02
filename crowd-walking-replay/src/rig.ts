import { duration, interval, mix, type Track } from "./tracks.ts";

type Vec3 = [number, number, number];
export type Part = { center: Vec3; size: Vec3; tilt: number; color: string };
export const cycleDistance = 1.24;
const stance = .58;
const shoeZ = .08;
const ankleZ = .145;
const thigh = .455;
const shin = .445;
const legColor = "#364459";
const shoeColor = "#24313f";
const skin = "#e7ae89";

// excerpt:start
export function walkClip(distance: number, offset = 0) {
  const phase = ((distance / cycleDistance + offset) % 1 + 1) % 1;
  const reach = cycleDistance * stance / 2;
  if (phase < stance) {
    // As the body advances, the supporting foot retreats by the same distance in body space.
    return { forward: reach - phase * cycleDistance, lift: 0 };
  }
  const swing = (phase - stance) / (1 - stance);
  return { forward: -reach * Math.cos(Math.PI * swing), lift: .17 * Math.sin(Math.PI * swing) ** 2 };
}
// excerpt:end

function idleClip(seconds: number) {
  return { bob: .009 * Math.sin(seconds * 2.7), arms: .03 * Math.sin(seconds * 2.1) };
}

export function walkAmount({ samples }: Track, seconds: number) {
  if (seconds <= 0 || seconds >= duration) return 0;
  const index = Math.floor(seconds / interval);
  const { distance } = samples[index];
  const next = samples[index + 1].distance;
  if (distance === next) return 0;

  // Fade by time from a stop, not by walking speed. The fade is shorter than one sample interval.
  const fade = .32;
  const elapsed = seconds - index * interval;
  const starting = index === 0 || samples[index - 1].distance === distance;
  const stopping = index + 2 === samples.length || samples[index + 2].distance === next;
  return Math.min(1, starting ? elapsed / fade : 1, stopping ? (interval - elapsed) / fade : 1);
}

export function pose(distance: number, amount: number, seconds: number, shirt: string): Part[] {
  const phase = distance / cycleDistance * 2 * Math.PI;
  const idle = idleClip(seconds);
  const hip = mix(1.001 + idle.bob, .91 - .022 * Math.cos(2 * phase), amount);
  const parts: Part[] = [];
  const add = (center: Vec3, size: Vec3, color: string, tilt = 0) => parts.push({ center, size, tilt, color });
  const bone = (x: number, fromY: number, fromZ: number, toY: number, toZ: number, width: number, color: string) => {
    const dy = fromY - toY;
    const dz = fromZ - toZ;
    add([x, (fromY + toY) / 2, (fromZ + toZ) / 2],
      [width, width, Math.hypot(dy, dz) + .075], color, Math.atan2(-dy, dz));
  };
  add([0, 0, hip + .015], [.40, .245, .23], legColor);
  add([0, .009, hip + .245], [.46, .285, .48], shirt, -.055 * amount);
  add([0, -.169, hip + .26], [.31, .135, .30], "#2e4454");
  add([0, .021, hip + .59], [.295, .28, .32], skin);
  add([0, -.013, hip + .712], [.304, .266, .121], "#4f3832");
  add([0, .148, hip + .575], [.082, .062, .08], skin);

  for (const side of [-1, 1]) {
    const foot = walkClip(distance, side === 1 ? .5 : 0);
    const x = side * .117;
    const forward = foot.forward * amount;
    const lift = foot.lift * amount;
    const ankle = ankleZ + lift;
    const dy = forward;
    const dz = ankle - hip;
    const span = Math.hypot(dy, dz);
    const along = (span * span + thigh * thigh - shin * shin) / (2 * span);
    const bend = Math.sqrt(Math.max(0, thigh * thigh - along * along));
    const kneeY = (along * dy - bend * dz) / span;
    const kneeZ = hip + (along * dz + bend * dy) / span;
    bone(x, 0, hip, kneeY, kneeZ, .179, legColor);
    bone(x, kneeY, kneeZ, forward, ankle, .151, legColor);
    add([x, forward + .051, shoeZ + lift], [.174, .31, .16], shoeColor);

    const armX = side * .267;
    const shoulder = hip + .425;
    const swing = -forward * .69 + idle.arms * (1 - amount) * side;
    const elbow = shoulder - .215;
    bone(armX, .008, shoulder, swing * .52, elbow, .13, shirt);
    bone(armX, swing * .52, elbow, swing + .07 * amount, elbow - .18, .101, skin);
    add([armX, swing + .07 * amount, elbow - .19], [.112, .124, .122], skin);
  }
  return parts;
}

export function roundedBlock() {
  const data: number[] = [];
  const round = (value: number, power: number) => Math.sign(value) * Math.abs(value) ** power;
  function push(row: number, col: number) {
    const latitude = (row / 6 - .5) * Math.PI;
    const longitude = col / 12 * 2 * Math.PI;
    const sphere = [Math.cos(latitude) * Math.cos(longitude), Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude)];
    const normal = sphere.map((value) => round(value, 1.38));
    const length = Math.hypot(...normal);
    data.push(...sphere.map((value) => round(value, .62) / 2), ...normal.map((value) => value / length));
  }
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 12; col++) {
      push(row, col);
      push(row, col + 1);
      push(row + 1, col);
      push(row + 1, col);
      push(row, col + 1);
      push(row + 1, col + 1);
    }
  }
  return new Float32Array(data);
}
