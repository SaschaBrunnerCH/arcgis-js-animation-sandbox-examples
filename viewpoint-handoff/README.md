# 2D to 3D Viewpoint Handoff

Reveal Domplein in 3D, then return to the overhead map. Both views aim at the
Dom Tower. There is no claim of an arbitrary 2D-to-3D camera conversion: matching
a known landmark is what makes this handoff legible.

The other view opens behind the held screenshot and remains available for a
return jump. Try Cut, Crossfade, and Square Tile Sweep on the same pair.
Crossfade blends the two screenshots with the Web Animations API; the tile
sweep uses a VFX-JS shader.

## Run locally

Use Node.js 24.11+ and pnpm 12.23.0. Run `pnpm install --frozen-lockfile`,
`pnpm dev`, `pnpm check`, and `pnpm build`. See [AGENTS.md](../AGENTS.md).

The public [Utrecht integrated mesh](https://www.arcgis.com/home/item.html?id=8659b0469b684ff7bdef26ab7740b7d1)
is credited to Kavel10 and Esri Nederland. Basemaps and terrain are provided
by Esri and its contributors. The credits below the preview show the active
view's full attribution instead of duplicating it in the map and scene.
MIT-licensed [VFX-JS](https://github.com/fand/vfx-js)
supplies the tile shader, as in the
[MapLibre VFX Jump](https://github.com/yutannihilation/maplibre-vfx-jump) demo.
