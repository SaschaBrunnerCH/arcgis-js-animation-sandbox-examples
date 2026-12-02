export type Triple = readonly [number, number, number];

export interface PlumeStyle {
  interval: number;
  lifetime: number;
  drift: readonly [east: number, north: number];
  rise: number;
  fall?: number;
  burst?: { period: number; duration: number };
  spread: number;
  diameter: readonly [young: number, old: number];
  diameterScale?: readonly [min: number, max: number];
  color: readonly [young: Triple, old: Triple];
  opacity: number;
  fadeIn?: boolean;
}

export const capacity = 160;
export const stride = 7;

function random(index: number, salt: number) {
  let seed = Math.imul(index + salt, 0x45d9f3b);
  seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  return ((seed ^ (seed >>> 16)) >>> 0) / 0x100000000;
}

export interface ParticleStream {
  vertices: Float32Array;
  sample: (seconds: number) => number;
}

export function createEmitter(style: PlumeStyle, seed = 0): ParticleStream {
  if (!Number.isFinite(style.interval) || style.interval <= 0 ||
      !Number.isFinite(style.lifetime) || style.lifetime <= 0 ||
      style.lifetime > style.interval * capacity) {
    throw new Error("The plume lifetime and birth interval must fit the fixed particle buffer.");
  }
  const vertices = new Float32Array(capacity * stride);
  const [minScale, maxScale] = style.diameterScale ?? [0.7, 1.3];

  // excerpt:start
  function sample(seconds: number) {
    const newest = Math.floor(seconds / style.interval);
    const oldest = Math.max(0, newest - capacity + 1);
    let active = 0;
    for (let birth = oldest; birth <= newest; birth++) {
      const age = seconds - birth * style.interval;
      if (age <= 0 || age >= style.lifetime) continue;
      if (style.burst && birth * style.interval % style.burst.period >= style.burst.duration) continue;

      const life = age / style.lifetime;
      const index = birth + seed;
      const angle = random(index, 431) * Math.PI * 2 + age * 0.65;
      const spread = style.spread * (0.25 + 0.75 * random(index, 1999));
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const rise = style.rise * (0.7 + 0.55 * random(index, 6053));
      const fall = style.fall ?? 0;
      const size = style.diameter[0] + (style.diameter[1] - style.diameter[0]) * life;
      const fadeIn = style.fadeIn === false ? 1 : Math.min(1, life * 18);
      const fade = fadeIn * (1 - life) ** 1.4;
      const offset = active++ * stride;
      vertices[offset] = (style.drift[0] + spread * cos) * age;
      vertices[offset + 1] = (style.drift[1] + spread * sin) * age;
      vertices[offset + 2] = (rise - fall * age) * age;
      vertices[offset + 3] = size * (minScale + (maxScale - minScale) * random(index, 8929));
      vertices[offset + 4] = life;
      vertices[offset + 5] = fade * style.opacity;
      vertices[offset + 6] = random(index, 1723);
    }
    return active;
  }
  // excerpt:end

  return { vertices, sample };
}
