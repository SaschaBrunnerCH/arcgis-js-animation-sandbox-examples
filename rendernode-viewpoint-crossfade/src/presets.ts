import { Crossfade } from "@vfx-js/core";
import type { TransitionUniforms } from "@vfx-js/core";
import {
  Crosszoom, DistortFade, Glitch, GlitchSlide, LensDistortion,
  PixelScan, PixelStretch, SlitScan, Swipe, Tile, ZoomBlur,
} from "@vfx-js/transitions";

type Shader = { frag: string; uniforms?: TransitionUniforms };
type Preset = {
  label: string;
  family: string;
  shader?: () => Shader;
};

function shader(preset: { frag: string; uniforms(): TransitionUniforms }): Shader {
  return { frag: preset.frag, uniforms: preset.uniforms() };
}

function body({ frag }: { frag: string }): Shader {
  return { frag };
}

export const effects = {
  cut: { label: "Cut", family: "Baseline" },
  crossfade: { label: "Crossfade", family: "Reveal", shader: () => body(new Crossfade()) },
  swipe: { label: "Swipe", family: "Reveal", shader: () => shader(new Swipe({ direction: "left" })) },
  hex: { label: "Hex Tiles", family: "Reveal", shader: () => shader(new Tile({ shape: "hex", count: 14 })) },
  tiles: { label: "Square Tile Sweep", family: "Reveal",
    shader: () => shader(new Tile({ shape: "square", direction: "right", count: 16 })) },
  "zoom-blur": { label: "Zoom Blur", family: "Zoom and distortion", shader: () => body(new ZoomBlur()) },
  crosszoom: { label: "Crosszoom", family: "Zoom and distortion", shader: () => body(new Crosszoom()) },
  lens: { label: "Lens Distortion", family: "Zoom and distortion", shader: () => shader(new LensDistortion()) },
  "distort-fade": { label: "Distort Fade", family: "Zoom and distortion", shader: () => body(new DistortFade()) },
  "pixel-scan": { label: "Pixel Scan", family: "Pixel and scan", shader: () => shader(new PixelScan({ direction: "center" })) },
  "pixel-stretch": { label: "Pixel Stretch", family: "Pixel and scan", shader: () => body(new PixelStretch()) },
  pixelsort: { label: "Pixelsort", family: "Pixel and scan" },
  "slit-scan": { label: "Slit Scan", family: "Pixel and scan", shader: () => body(new SlitScan()) },
  glitch: { label: "Glitch", family: "Glitch", shader: () => shader(new Glitch()) },
  "glitch-slide": { label: "Glitch Slide", family: "Glitch", shader: () => body(new GlitchSlide()) },
  datamosh: { label: "Datamosh", family: "Glitch" },
  jpeg: { label: "JPEG Glitch", family: "Glitch" },
} satisfies Record<string, Preset>;

export type EffectId = keyof typeof effects;
export type AnimatedEffect = Exclude<EffectId, "cut">;
export const effectIds = Object.keys(effects) as EffectId[];

export function isEffectId(value: string): value is EffectId {
  return Object.hasOwn(effects, value);
}

export function createPreset(id: AnimatedEffect): Shader | undefined {
  const preset: Preset = effects[id];
  return preset.shader?.();
}
