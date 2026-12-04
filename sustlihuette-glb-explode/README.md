# Explode a GLB building by floor

Inspect the five textured parts of the Sustlihütte. **Explode** lifts each
successive part farther above the fixed basement. **Assemble** reverses from
the current pose; the slider and **Reset** stop playback immediately. Orbit
or zoom independently of the animation. Reduced motion skips the transition.

## Run locally

Use the Node.js and pnpm versions in [AGENTS.md](../AGENTS.md):

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm test
pnpm build
```

Open the localhost URL printed by Vite. WebGL2 and access to the default
versioned ArcGIS CDN assets (including model decoders), Esri World Imagery,
and World Elevation are required. The model ships with the app; no login is
needed. The
text-only StackBlitz launcher does not support these binary assets.
The local `src/example-theme.css` copy gives the standalone and catalog
builds the same light theme.

## Model and technique

The five unmodified, textured GLBs come from
[Alpenverse's Sustlihütte](https://www.alpenverse.ch/sustlihuette/) and are
ordered basement through roof. Their metre-based, Y-up source coordinates
share a single origin. The ArcGIS mesh loader converts
the up axis; the scene places all parts at 46.75169° N, 8.470733° E and uses
2255.86 m as the supplied model datum.
The extra 5 m per level is illustrative, not a feature of the actual hut.

Inspired by [Raluca Nicola's Explode View](https://github.com/RalucaNicola/JSAPI_demos/tree/main/explode-view)
and the original Sustlihütte 3D explode view. This example calculates each
mesh's local translation from its rest pose and a shared progress value.
The mesh origins stay fixed. No baked GLB animation, vertex edits, or
special-purpose rendering extension is needed.
