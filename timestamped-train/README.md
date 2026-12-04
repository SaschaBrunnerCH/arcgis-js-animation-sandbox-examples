# Timestamped train

Play back a train marker along the left-bank Lake Zurich line from Enge to Wollishofen, with straight-line interpolation in the time between irregular observations. The example uses ArcGIS Maps SDK for JavaScript **5.2.9**; map components and Calcite provide the zoom, home and Play controls.

## Run

From this directory, use Node.js 24.11 or newer, pnpm 12.23.0, and a browser with WebGL2:

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm dev
pnpm build
pnpm preview
```

If Corepack cannot launch pnpm 12, use `npx --yes pnpm@12.23.0` in place of `pnpm`.
See [AGENTS.md](../AGENTS.md) in the examples repository for contributor guidance.
`pnpm check` type-checks without bundling. In the playback panel below the map, select **Play** to start the clock and **Pause** to stop at the current position. The display jumps to the first observation at the end of the loop. Vite emits relative URLs for subdirectory hosting.

## Basemap

Every map shows the Light Gray Canvas basemap through the legacy basemap id `gray-vector` ([Map basemap ids](https://developers.arcgis.com/javascript/latest/references/core/Map/#basemap-id)). It loads without an API key or sign-in.

To use a basemap style id such as `arcgis/light-gray` instead, uncomment the key lines in `src/config.ts` and create a `.env` file next to `package.json`:

```sh
VITE_ARCGIS_API_KEY=your_key
```

The key is scoped to basemap styles only (`esriConfig.apiKeys.basemapStyles`); a global key is never set. `.env` is ignored by git and excluded from the standalone export and StackBlitz.

## Adapt

- In `src/main.ts`, `PLAYBACK_RATE` is recorded milliseconds per elapsed millisecond. Change it to compare the same observations at a different speed.
- `src/observations.json` contains synthetic timestamps in UTC at real positions on the rail line (WKID 3857). Keep timestamps strictly increasing. Long gaps are still interpolated; the inferred positions are not telemetry.
- `src/rail.json` is the rail line traced from OpenStreetMap (© OpenStreetMap contributors, ODbL), drawn for context only.
- `src/timeline.ts` performs the time conversion and interpolation; `test/timeline.test.ts` exercises irregular intervals, validation, and wrapping.

Generated with [Esri's Vite starter workflow](https://developers.arcgis.com/javascript/latest/ai-assisted-development/create-a-new-app/) (`npx @arcgis/create@5.2.9 -n timestamped-train -t vite`). Keeps the Vite/TypeScript entry setup, uses the `<arcgis-map>` component, and replaces the hosted template contents with local observations.
