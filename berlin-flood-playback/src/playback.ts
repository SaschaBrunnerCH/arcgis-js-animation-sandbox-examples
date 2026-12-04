import { registration } from "./registration.ts";

export type Mode = "exact" | "smooth";
export type Sample = { before: number; after: number; mix: number };

type EncodedPlane = { values: string; cropSha256: string };
type EncodedFixture = {
  schemaVersion: number;
  grid: {
    width: number; height: number; rowStart: number; columnStart: number;
    sourceWidth: number; sourceHeight: number; cellSizeMeters: number;
  };
  domain: string;
  terrain: EncodedPlane;
  frames: (EncodedPlane & { elapsedSeconds: number })[];
};

export type Fixture = {
  width: number;
  height: number;
  rowStart: number;
  columnStart: number;
  domain: Uint8Array;
  terrain: Float32Array;
  seconds: number[];
  frames: Float32Array[];
};

export const WET_METERS = 0.01;
export const DEPTH_SCALE = [
  { meters: WET_METERS, rgb: [105, 208, 225] },
  { meters: 0.25, rgb: [27, 154, 195] },
  { meters: 0.75, rgb: [17, 103, 166] },
  { meters: 1.6, rgb: [22, 53, 119] },
] as const;
export const DRY = [211, 199, 171] as const;
export const NO_DATA = [229, 235, 231] as const;

function decodeBase64(text: string) {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}

export async function decodeFixture(source: EncodedFixture): Promise<Fixture> {
  const { width, height, rowStart, columnStart, sourceWidth, sourceHeight, cellSizeMeters } = source.grid;
  if (source.schemaVersion !== 1 || width !== 104 || height !== 80 || rowStart !== 312 || columnStart !== 344
    || sourceWidth !== 535 || sourceHeight !== 454 || cellSizeMeters !== registration.cellSizeMeters || source.frames.length !== 25) {
    throw new Error("Unexpected Berlin I grid or frame count.");
  }
  const count = width * height;
  const domain = decodeBase64(source.domain);
  if (domain.length !== count || domain.some((value) => value > 1)
    || !domain.includes(0) || !domain.includes(1)) {
    throw new Error("Invalid Berlin I domain mask.");
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Web Crypto is unavailable.");
  const plane = async (encoded: EncodedPlane, depth = false) => {
    const bytes = decodeBase64(encoded.values);
    if (bytes.length !== count * 4) throw new Error("Invalid Berlin I float32 plane length.");
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const values = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const value = data.getFloat32(i * 4, true);
      if (domain[i] ? !Number.isFinite(value) || (depth && value < 0) : !Number.isNaN(value)) {
        throw new Error(`Invalid Berlin I ${depth ? "depth" : "terrain"} at cell ${i}.`);
      }
      values[i] = value;
    }
    const digest = new Uint8Array(await subtle.digest("SHA-256", bytes));
    const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (hex !== encoded.cropSha256) throw new Error(`Invalid Berlin I ${depth ? "depth" : "terrain"} crop SHA-256.`);
    return values;
  };
  const seconds = source.frames.map(({ elapsedSeconds }, index) => {
    if (elapsedSeconds !== index * 300) throw new Error("Invalid Berlin I elapsed clock.");
    return elapsedSeconds;
  });
  const [terrain, ...frames] = await Promise.all([plane(source.terrain), ...source.frames.map((f) => plane(f, true))]);
  return { width, height, rowStart, columnStart, domain, terrain, seconds, frames };
}

// excerpt:start
export function selectSample(stops: readonly number[], seconds: number, mode: Mode): Sample {
  const after = stops.findIndex((stop) => stop > seconds);
  const before = after < 0 ? stops.length - 1 : Math.max(0, after - 1);
  if (mode === "exact" || after < 0 || seconds <= stops[before]) return { before, after: before, mix: 0 };
  return { before, after, mix: (seconds - stops[before]) / (stops[after] - stops[before]) };
}

export function updateDepth(fixture: Fixture, sample: Sample, output: Float32Array) {
  const left = fixture.frames[sample.before];
  if (sample.before === sample.after) {
    output.set(left);
    return;
  }
  const right = fixture.frames[sample.after];
  // Blend physical depth first, then let both views apply the same wet threshold.
  for (let i = 0; i < output.length; i++) {
    output[i] = fixture.domain[i] ? left[i] + (right[i] - left[i]) * sample.mix : NaN;
  }
}
// excerpt:end

export function isWet(depth: number) {
  return depth > WET_METERS;
}

export function formatTime(seconds: number) {
  const elapsed = Math.floor(seconds);
  return [Math.floor(elapsed / 3600), Math.floor(elapsed / 60) % 60, elapsed % 60]
    .map((part) => String(part).padStart(2, "0")).join(":");
}
