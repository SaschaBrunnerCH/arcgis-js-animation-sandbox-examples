# Native CIM arrows

Play repeated, directional arrows along Bahnhofstrasse in Zurich. The ArcGIS Maps SDK for JavaScript **5.2.9** handles marker placement and motion. Zoom and Home are on the map; the Play/Pause control and its status are below it.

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
`pnpm check` type-checks without bundling. Select **Play** to opt into motion; **Pause** returns to the static symbol placement. Vite serves SDK assets locally and emits relative URLs, so the built demo also works in a subdirectory.

## Basemap

Every map shows the Light Gray Canvas basemap through the legacy basemap id `gray-vector` ([Map basemap ids](https://developers.arcgis.com/javascript/latest/references/core/Map/#basemap-id)). It loads without an API key or sign-in.

To use a basemap style id such as `arcgis/light-gray` instead, uncomment the key lines in `src/config.ts` and create a `.env` file next to `package.json`:

```sh
VITE_ARCGIS_API_KEY=your_key
```

The key is scoped to basemap styles only (`esriConfig.apiKeys.basemapStyles`); a global key is never set. `.env` is ignored by git and excluded from the standalone export and StackBlitz.

## Adapt

- In `src/main.ts`, `ARROW_SPEED_PT_PER_SECOND` controls speed and `ARROW_SPACING_PT` controls marker spacing. These are screen-point units, not projected meters. Try adjusting one setting and comparing the result.
- `src/route.json` supplies the polyline in Web Mercator (WKID 3857), traced from OpenStreetMap (© OpenStreetMap contributors, ODbL). Change the order of its vertices to reverse its direction.
- The `CIMVectorMarker` sets the shape, along-line placement, and `MoveAlongLine` animation. Run the existing build after changing the example and select Play in the preview.

Generated with [Esri's Vite starter workflow](https://developers.arcgis.com/javascript/latest/ai-assisted-development/create-a-new-app/) (`npx @arcgis/create@5.2.9 -n native-arrows -t vite`). Keeps the Vite/TypeScript entry setup and the `<arcgis-map>` component, and replaces the hosted template contents with a local route fixture. Vite serves the SDK, Calcite and map-component assets locally.

[CIM line motion reference](https://developers.arcgis.com/javascript/latest/references/core/symbols/cim/types/#CIMSymbolAnimationMoveAlongLine)
