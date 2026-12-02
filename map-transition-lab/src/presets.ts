import { Crossfade } from "@vfx-js/core";
import {
  Crosszoom, Datamosh, DistortFade, Glitch, GlitchSlide, JpegGlitch, LensDistortion,
  PixelScan, PixelStretch, Pixelsort, SlitScan, Swipe, Tile, ZoomBlur,
} from "@vfx-js/transitions";

export const effects = {
  cut: { label: "Cut", family: "Baseline", description: "Switches to the next view instantly.", create: () => null },
  crossfade: { label: "Crossfade", family: "Reveal", description: "Gradually blends the two views together.",
    create: () => new Crossfade() },
  swipe: { label: "Swipe", family: "Reveal", description: "Sweeps the new view across the old one.",
    create: () => new Swipe({ direction: "left" }) },
  hex: { label: "Hex Tiles", family: "Reveal", description: "Reveals the new view through a honeycomb of tiles.",
    create: () => new Tile({ shape: "hex", count: 14 }) },
  tiles: { label: "Square Tile Sweep", family: "Reveal",
    description: "Replaces the old view in a wave of square tiles.",
    create: () => new Tile({ shape: "square", direction: "right", count: 16 }) },
  "zoom-blur": { label: "Zoom Blur", family: "Zoom and distortion", description: "Blurs the view as if zooming through the center.",
    create: () => new ZoomBlur() },
  crosszoom: { label: "Crosszoom", family: "Zoom and distortion", description: "Blends multiple zoomed samples into the new view.",
    create: () => new Crosszoom() },
  lens: { label: "Lens Distortion", family: "Zoom and distortion", description: "Bends and splits the view like a warped lens.",
    create: () => new LensDistortion() },
  "distort-fade": { label: "Distort Fade", family: "Zoom and distortion", description: "Warps the views as they dissolve into each other.",
    create: () => new DistortFade() },
  "pixel-scan": { label: "Pixel Scan", family: "Pixel and scan", description: "Sweeps coarse pixels outward from the center.",
    create: () => new PixelScan({ direction: "center" }) },
  "pixel-stretch": { label: "Pixel Stretch", family: "Pixel and scan", description: "Stretches the image into colored streaks before it resolves.",
    create: () => new PixelStretch() },
  pixelsort: { label: "Pixelsort", family: "Pixel and scan", description: "Reorders runs of pixels into streaks of color.",
    create: () => new Pixelsort() },
  "slit-scan": { label: "Slit Scan", family: "Pixel and scan", description: "Reveals the change in narrow bands at different times.",
    create: () => new SlitScan() },
  glitch: { label: "Glitch", family: "Glitch", description: "Breaks the view into jittering, color-shifted bands. Can flicker.",
    create: () => new Glitch() },
  "glitch-slide": { label: "Glitch Slide", family: "Glitch", description: "Slides the view in broken bands with color shifts. Can flicker.",
    create: () => new GlitchSlide() },
  datamosh: { label: "Datamosh", family: "Glitch", description: "Smears blocks from the old view into the new one. Can flicker.",
    create: () => new Datamosh() },
  jpeg: { label: "JPEG Glitch", family: "Glitch", description: "Breaks the view into compression-like blocks and color artifacts. Can flicker.",
    create: () => new JpegGlitch() },
};

export type EffectId = keyof typeof effects;
export const effectIds = Object.keys(effects) as EffectId[];

export function isEffectId(value: string): value is EffectId {
  return Object.hasOwn(effects, value);
}
