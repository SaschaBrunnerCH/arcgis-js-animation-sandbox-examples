export type Triple = readonly [number, number, number];

export interface PlumeStyle {
  interval: number;
  lifetime: number;
  drift: readonly [east: number, north: number];
  rise: number;
  spread: number;
  diameter: readonly [young: number, old: number];
  color: readonly [young: Triple, old: Triple];
  opacity: number;
  profile?: "line-smoke";
}

export const capacity = 160;
export const stride = 7;

export function driftAtBearing(degrees: number, speed: number): PlumeStyle["drift"] {
  const radians = degrees * Math.PI / 180;
  return [speed * Math.sin(radians), speed * Math.cos(radians)];
}

function random(index: number, salt: number) {
  let seed = Math.imul(index + salt, 0x45d9f3b);
  seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  return ((seed ^ (seed >>> 16)) >>> 0) / 0x100000000;
}

function smoothstep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export interface ParticleStream {
  vertices: Float32Array;
  sample: (seconds: number) => number;
}

export function createFlame(diameter: number, opacity: number, seed: number): ParticleStream {
  const vertices = new Float32Array([0, 0, 0, diameter, 0, 0, 1]);
  const speed = 0.85 + 0.3 * random(seed, 131);
  const offset = 23 * random(seed, 271);
  return {
    vertices,
    sample(seconds) {
      if (seconds <= 0) return 0;
      vertices[4] = offset + seconds * speed;
      vertices[5] = opacity * smoothstep(0, 1.4, seconds);
      return 1;
    },
  };
}

export function createEmitter(style: PlumeStyle, seed = 0): ParticleStream {
  if (!Number.isFinite(style.interval) || style.interval <= 0 ||
      !Number.isFinite(style.lifetime) || style.lifetime <= 0 ||
      style.lifetime > style.interval * capacity) {
    throw new Error("The plume lifetime and birth interval must fit the fixed particle buffer.");
  }
  const vertices = new Float32Array(capacity * stride);
  const lineSmoke = style.profile === "line-smoke";

  // excerpt:start
  function sample(seconds: number) {
    // Let the wall build promptly, then let its smoke evolve at a gentler pace.
    if (lineSmoke) seconds = seconds * 0.055 + 5.6 * (1 - Math.exp(-seconds / 2.7));
    const newest = Math.floor(seconds / style.interval);
    const oldest = Math.max(0, newest - capacity + 1);
    let active = 0;
    for (let birth = oldest; birth <= newest; birth++) {
      const age = seconds - birth * style.interval;
      if (age <= 0 || age >= style.lifetime) continue;

      const life = age / style.lifetime;
      const index = birth + seed;
      const angle = random(index, 431) * Math.PI * 2 + age * 0.65;
      const spread = age * style.spread * (0.25 + 0.75 * random(index, 1999));
      const size = style.diameter[0] + (style.diameter[1] - style.diameter[0]) * life;
      const fadeIn = lineSmoke ? smoothstep(0, 0.16, life) : Math.min(1, life * 18);
      const fade = fadeIn * (1 - life) ** 1.4;
      const offset = active++ * stride;
      vertices[offset] = style.drift[0] * age + spread * Math.cos(angle);
      vertices[offset + 1] = style.drift[1] * age + spread * Math.sin(angle);
      vertices[offset + 2] = style.rise * age * (0.7 + 0.55 * random(index, 6053));
      vertices[offset + 3] = size * (0.7 + 0.6 * random(index, 8929));
      vertices[offset + 4] = life;
      vertices[offset + 5] = fade * style.opacity;
      vertices[offset + 6] = lineSmoke ? 2 : 0;
    }
    return active;
  }
  // excerpt:end

  return { vertices, sample };
}
