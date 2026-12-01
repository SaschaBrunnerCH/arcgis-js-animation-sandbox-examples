export type Point3 = readonly [x: number, y: number, z: number];

export const subject: Point3 = [2643437, 1158626, 3350];
export const waypoints = [
  [2649826, 1164260, 4298],
  [2648237, 1163376, 4500],
  [2645637, 1162476, 4700],
  [2643787, 1162026, 4780],
  [2641887, 1161676, 4780],
  [2640437, 1160576, 4600],
  [2639987, 1159276, 4500],
] as const satisfies readonly Point3[];
export const duration = 16_000;

// excerpt:start
const mix = (a: Point3, b: Point3, t: number): Point3 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const distance = (a: Point3, b: Point3): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

function spline(a: Point3, b: Point3, c: Point3, d: Point3, progress: number): Point3 {
  const t1 = Math.sqrt(distance(a, b));
  const t2 = t1 + Math.sqrt(distance(b, c));
  const t3 = t2 + Math.sqrt(distance(c, d));
  const t = t1 + (t2 - t1) * progress;
  const ab = mix(a, b, t / t1);
  const bc = mix(b, c, (t - t1) / (t2 - t1));
  const cd = mix(c, d, (t - t2) / (t3 - t2));
  return mix(mix(ab, bc, t / t2), mix(bc, cd, (t - t1) / (t3 - t1)), progress);
}

export function buildPath(points: readonly Point3[]) {
  if (points.length < 2 || points.some((point, i) =>
    !point.every(Number.isFinite) || (i > 0 && distance(points[i - 1], point) === 0))) {
    throw new Error("Provide at least two finite camera waypoints with no consecutive duplicates.");
  }

  // Tabulate arc length so equal time steps advance equal distances on the spline.
  const samples = [{ point: points[0], metres: 0 }];
  for (let i = 0; i < points.length - 1; i++) {
    const b = points[i];
    const c = points[i + 1];
    const a = points[i - 1] ?? mix(c, b, 2);
    const d = points[i + 2] ?? mix(b, c, 2);
    for (let step = 1; step <= 48; step++) {
      const point = step === 48 ? c : spline(a, b, c, d, step / 48);
      const previous = samples[samples.length - 1];
      samples.push({ point, metres: previous.metres + distance(previous.point, point) });
    }
  }
  const length = samples[samples.length - 1].metres;

  function at(progress: number): Point3 {
    if (progress <= 0) return samples[0].point;
    if (progress >= 1) return samples[samples.length - 1].point;
    const target = progress * length;
    let low = 0;
    let high = samples.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >>> 1;
      if (samples[mid].metres < target) low = mid;
      else high = mid;
    }
    const a = samples[low];
    const b = samples[high];
    return mix(a.point, b.point, (target - a.metres) / (b.metres - a.metres));
  }

  return { samples, length, at };
}
// excerpt:end
