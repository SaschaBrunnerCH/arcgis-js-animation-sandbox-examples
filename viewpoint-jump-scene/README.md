# 3D Viewpoint Jump

Jump between an overview of Utrecht, the Dom Tower, and Park Lepelenburg.
The app holds the previous frame while the destination scene loads. If the
destination does not settle within the timeout, it reveals the live scene
without animating an incomplete image. No RenderNode is needed.

`src/bookmarks.ts` defines the locations and camera framing; `src/views.ts`
reuses the exact park camera from the crowd demos. `src/jump.ts` handles
capture and playback in the same way as the companion MapView example.

## Run locally

Use Node.js 24.11+ and pnpm 12.23.0. Run `pnpm install --frozen-lockfile`,
`pnpm dev`, `pnpm check`, and `pnpm build`. See [AGENTS.md](../AGENTS.md).

The public [Utrecht integrated mesh](https://www.arcgis.com/home/item.html?id=8659b0469b684ff7bdef26ab7740b7d1)
is credited to Kavel10 and Esri Nederland. Imagery and terrain are provided by
Esri and its contributors. Scene attribution is listed below the viewport so
it can wrap on narrow screens. Shader presets come from MIT-licensed
[VFX-JS](https://github.com/fand/vfx-js). The example is inspired by
[MapLibre VFX Jump](https://github.com/yutannihilation/maplibre-vfx-jump).
