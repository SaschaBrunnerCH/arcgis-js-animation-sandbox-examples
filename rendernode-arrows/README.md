# RenderNode arrows

Play repeated arrows drawn by a WebGL2 shader inside a local ArcGIS scene of Limmatquai in Zurich. The example pins ArcGIS Maps SDK for JavaScript **5.2.9** and uses no other mapping or rendering runtime; map components and Calcite provide the zoom, home, compass and Play controls.

## Run

From this directory, use Node.js 24.11 or newer, pnpm 12.23.0, and a browser with WebGL2:

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm build
pnpm preview
```

If Corepack cannot launch pnpm 12, use `npx --yes pnpm@12.23.0` in place of `pnpm`.
See [AGENTS.md](../AGENTS.md) in the examples repository for contributor guidance.
`pnpm check` type-checks without bundling. Select **Play** to start motion and **Pause** to stop at the current position. Vite serves SDK assets locally and emits relative URLs for subdirectory hosting.

The light example shell uses the bundled `src/example-theme.css`, a byte-identical copy of the examples repository's shared theme. The standalone app and catalog export both use this local copy.

## Basemap

Every map shows the Light Gray Canvas basemap through the legacy basemap id `gray-vector` ([Map basemap ids](https://developers.arcgis.com/javascript/latest/references/core/Map/#basemap-id)). It loads without an API key or sign-in.

To use a basemap style id such as `arcgis/light-gray` instead, uncomment the key lines in `src/config.ts` and create a `.env` file next to `package.json`:

```sh
VITE_ARCGIS_API_KEY=your_key
```

The key is scoped to basemap styles only (`esriConfig.apiKeys.basemapStyles`); a global key is never set. `.env` is ignored by git and excluded from the standalone export and StackBlitz.

## Adapt

- In `src/route-arrows.ts`, adjust `SPEED_METERS_PER_SECOND`, `ARROW_LENGTH_METERS`, or `ARROW_COUNT` individually. Positions and phase are calculated per instance in the vertex shader.
- `src/route.json` contains XYZ coordinates in Web Mercator (WKID 3857), traced from OpenStreetMap (© OpenStreetMap contributors, ODbL), 6 m above the ground. Keep neighboring XY coordinates distinct. `src/main.ts` sets the camera and local scene.
- Web Mercator values near Zurich are about 6,000,000 m. 32-bit GPU floats cannot hold them precisely, so `prepareRoute` uploads offsets from the first vertex and `viewFromOrigin` folds that origin into the view matrix in double precision. Keep this pattern when you move the route. Speeds and lengths are in Web Mercator units, which are about 1.48 times ground metres at this latitude.
- The renderer draws an overlay into the composite color target. This does not teach terrain occlusion or general-purpose GPU animation. The [RenderNode API](https://developers.arcgis.com/javascript/latest/references/core/views/3d/webgl/RenderNode/) is experimental; SDK upgrades may require adaptation.

Generated with [Esri's Vite starter workflow](https://developers.arcgis.com/javascript/latest/ai-assisted-development/create-a-new-app/) (`npx @arcgis/create@5.2.9 -n rendernode-arrows -t vite`). Keeps the Vite/TypeScript entry setup, uses the `<arcgis-scene>` component's `SceneView` to attach the RenderNode, and replaces the hosted template contents with a local route fixture.
