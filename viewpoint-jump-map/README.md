# 2D Viewpoint Jump

Select Utrecht overview, Domplein, or Park Lepelenburg. Compare a Cut,
Crossfade, and Square Tile Sweep without moving through the space between the
bookmarks. The app holds a screenshot while MapView settles at the destination.

`src/jump.ts` coordinates the screenshots, camera cut, and reveal. Edit the
center and scale in `src/bookmarks.ts` to use your own bookmarks. The three
effects use the same camera positions. Crossfade blends the two images with
the Web Animations API; Square Tile Sweep uses a VFX-JS shader. Reduced motion
skips the effect.

## Run locally

Use Node.js 24.11+ and pnpm 12.23.0. Install with `pnpm install --frozen-lockfile`,
then run `pnpm dev`. `pnpm check`, `pnpm test`, and `pnpm build` validate the app.
See [AGENTS.md](../AGENTS.md) for shared conventions.

The public World Topographic Map is provided by Esri and its contributors.
Transition shaders come from the MIT-licensed [VFX-JS](https://github.com/fand/vfx-js);
the example is inspired by [MapLibre VFX Jump](https://github.com/yutannihilation/maplibre-vfx-jump).
