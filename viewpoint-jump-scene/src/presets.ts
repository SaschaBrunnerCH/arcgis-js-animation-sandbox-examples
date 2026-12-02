import { Crossfade } from "@vfx-js/core";
import { Tile } from "@vfx-js/transitions";

export const effects = {
  cut: { label: "Cut", family: "Baseline", create: () => null },
  crossfade: { label: "Crossfade", family: "Reveal", create: () => new Crossfade() },
  tiles: { label: "Square Tile Sweep", family: "Reveal",
    create: () => new Tile({ shape: "square", direction: "right", count: 16 }) },
};

export type EffectId = keyof typeof effects;
export const effectIds = Object.keys(effects) as EffectId[];

export function isEffectId(value: string): value is EffectId {
  return Object.hasOwn(effects, value);
}
