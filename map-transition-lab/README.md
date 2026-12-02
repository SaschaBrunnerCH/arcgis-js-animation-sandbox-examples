# Map Transition Lab

Compare a hard cut and sixteen shader presets between Domplein and Park
Lepelenburg. Choose 2D or 3D and set the duration, then play. Each jump starts
from the current bookmark and ends at the other; the button shows the next
direction. Changing views uses a cut. Full-size effects, including glitch
presets, are opt-in.
Reduced motion skips the effect.

The Effect dropdown shows a short description and a thumbnail for each preset.
Hover or use the arrow keys to play a thumbnail without selecting the effect.
The thumbnail frames in `src/effect-thumbnails.json` are recordings of the
same shaders on two sample maps. Reduced motion shows stills instead.
Browsers without popover support keep the native dropdown without thumbnails.

The app captures public ArcGIS screenshots, uploads the two images as textures
to VFX-JS, and drives the shader progress itself. It never uses the MapLibre
SDK, reads an ArcGIS canvas directly, or modifies the SceneView render pipeline.

For further experiments, `src/presets.ts` exposes options such as wipe
direction, tile shape and density. `src/bookmarks.ts` and `src/views.ts`
contain the shots that can be swapped to compare different jump distances.

## Run locally

Use Node.js 24.11+ and pnpm 12.23.0. Run `pnpm install --frozen-lockfile`,
`pnpm dev`, `pnpm check`, and `pnpm build`. See [AGENTS.md](../AGENTS.md).

The public [Utrecht integrated mesh](https://www.arcgis.com/home/item.html?id=8659b0469b684ff7bdef26ab7740b7d1)
is credited to Kavel10 and Esri Nederland. Basemaps and terrain are provided
by Esri and its contributors. The preset lineup is inspired by
[MapLibre VFX Jump](https://github.com/yutannihilation/maplibre-vfx-jump).
The shaders are provided by MIT-licensed [VFX-JS](https://github.com/fand/vfx-js).
