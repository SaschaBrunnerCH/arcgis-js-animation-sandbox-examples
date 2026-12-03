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
  description: string;
  shader?: () => Shader;
};

function shader(preset: { frag: string; uniforms(): TransitionUniforms }): Shader {
  return { frag: preset.frag, uniforms: preset.uniforms() };
}

function body({ frag }: { frag: string }): Shader {
  return { frag };
}

export const effects = {
  cut: { label: "Cut", family: "Baseline", description: "Switches to the next view without an effect." },
  crossfade: { label: "Crossfade", family: "Reveal", description: "Gradually blends the two views together.",
    shader: () => body(new Crossfade()) },
  swipe: { label: "Swipe", family: "Reveal", description: "Sweeps the new view across the old one.",
    shader: () => shader(new Swipe({ direction: "left" })) },
  hex: { label: "Hex Tiles", family: "Reveal", description: "Reveals the new view through a honeycomb of tiles.",
    shader: () => shader(new Tile({ shape: "hex", count: 14 })) },
  tiles: { label: "Square Tile Sweep", family: "Reveal",
    description: "Replaces the old view in a wave of square tiles.",
    shader: () => shader(new Tile({ shape: "square", direction: "right", count: 16 })) },
  "zoom-blur": { label: "Zoom Blur", family: "Zoom and distortion",
    description: "Blurs the view as if zooming through the center.", shader: () => body(new ZoomBlur()) },
  crosszoom: { label: "Crosszoom", family: "Zoom and distortion",
    description: "Blends multiple zoomed samples into the new view.", shader: () => body(new Crosszoom()) },
  lens: { label: "Lens Distortion", family: "Zoom and distortion",
    description: "Bends and splits the view like a warped lens.", shader: () => shader(new LensDistortion()) },
  "distort-fade": { label: "Distort Fade", family: "Zoom and distortion",
    description: "Warps the views as they dissolve into each other.", shader: () => body(new DistortFade()) },
  "pixel-scan": { label: "Pixel Scan", family: "Pixel and scan", description: "Sweeps coarse pixels outward from the center.",
    shader: () => shader(new PixelScan({ direction: "center" })) },
  "pixel-stretch": { label: "Pixel Stretch", family: "Pixel and scan",
    description: "Stretches the image into colored streaks before it resolves.", shader: () => body(new PixelStretch()) },
  pixelsort: { label: "Pixelsort", family: "Pixel and scan", description: "The GPU sorts short horizontal runs by luminance." },
  "slit-scan": { label: "Slit Scan", family: "Pixel and scan",
    description: "Reveals the change in narrow bands at different times.", shader: () => body(new SlitScan()) },
  glitch: { label: "Glitch", family: "Glitch",
    description: "Breaks the view into jittering, color-shifted bands. Can flicker.", shader: () => shader(new Glitch()) },
  "glitch-slide": { label: "Glitch Slide", family: "Glitch",
    description: "Slides the view in broken bands with color shifts. Can flicker.", shader: () => body(new GlitchSlide()) },
  datamosh: { label: "Datamosh", family: "Glitch",
    description: "GPU feedback smears old blocks into the new view. Can flicker." },
  jpeg: { label: "JPEG Glitch (GPU lookalike)", family: "Glitch",
    description: "Simulates compression artifacts without JPEG encoding. Can flicker." },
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
