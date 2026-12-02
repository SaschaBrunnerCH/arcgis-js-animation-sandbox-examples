# ArcGIS JavaScript animation examples

Standalone TypeScript projects for learning animation with the ArcGIS Maps SDK
for JavaScript. Each project has its own dependencies, lockfile, and README.

| Example | What it shows |
| --- | --- |
| [Native CIM arrows](native-arrows/) | Show flow direction with repeating CIM markers that the 2D map animates for you. |
| [RenderNode arrows](rendernode-arrows/) | Use WebGL2 instancing to move arrows along a route inside a local ArcGIS scene. |
| [Timestamped train](timestamped-train/) | Interpolate positions between irregularly spaced observations on a playback clock. |
| [Raster Frame Replay](chaiseren-avalanche/) | Animate a terrain-draped raster by swapping saved grid frames. |
| [3D Mesh Frame Replay](chaiseren-avalanche-mesh/) | Animate a terrain-following mesh by swapping geometry built from the same grid frames. |
| [Guided 3D Camera Path](guided-camera-path/) | Guide a camera through a fly-in and orbit on a 3D globe at an even speed along a spline. |
| [Volcanic Ash Plume](volcanic-ash-plume/) | Animate synthetic ash, bursts of glowing ejecta, and a lava trail. |
| [Wildfire Smoke Plume](wildfire-smoke-plume/) | Animate flames, drifting smoke trails, and a smoke wall along a fictional fire line. |
| [Smooth Crowd Replay](crowd-smooth-replay/) | Move static figures along interpolated paths at Park Lepelenburg in Utrecht. |
| [Crowd Time Snapshots](crowd-time-snapshots/) | Step through exact synthetic observations with the ArcGIS Time Bar. |
| [Walking Crowd Replay](crowd-walking-replay/) | Animate articulated figures with distance-based steps using RenderNode. |
| [2D Viewpoint Jump](viewpoint-jump-map/) | Compare hard cuts, fades and tile reveals across Utrecht map bookmarks. |
| [3D Viewpoint Jump](viewpoint-jump-scene/) | Hold the old Utrecht mesh frame while a destination camera settles. |
| [2D to 3D Viewpoint Handoff](viewpoint-handoff/) | Keep the Dom Tower in frame while switching from a map to a scene. |
| [Map Transition Lab](map-transition-lab/) | Compare sixteen VFX-JS presets on the same jump in 2D and 3D. |

## Run locally

Use Node.js 24.11 or newer, pnpm 12.23.0, and a browser with WebGL2. Enter
one example directory, not this repository's root:

```sh
corepack enable
cd native-arrows
pnpm install --frozen-lockfile
pnpm dev
```

If your Corepack cannot launch pnpm 12, use `npx --yes pnpm@12.23.0` in
place of `pnpm`. Run `pnpm check`, `pnpm build`, and, where provided,
`pnpm test`. After building, `pnpm preview` serves the production output.
The examples use TypeScript 7 and Vite 8 and don't need an ArcGIS account
or API key to run as written.

## GitHub Codespaces

Choose the dev container configuration named for the example you want to run.
It installs that project's dependencies and starts Vite with Node.js 24
and the pinned pnpm. Open forwarded port 5173 in a browser with WebGL2,
and read the example's README for adaptation notes.

## Metadata and licensing

Each `<id>/example.json` describes the project and lists its source and
excerpt files. The standalone export includes `example.schema.json` for
editor validation. See [AGENTS.md](AGENTS.md) for contributor guidance.
Browse the [animation catalog](https://saschabrunnerch.github.io/arcgis-js-animation-sandbox/)
for live demos, videos, and Learn articles.

Example code is [MIT licensed](LICENSE). Route and rail geometry traced from
OpenStreetMap is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
and made available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).
Keep that attribution when reusing the data. See the avalanche example READMEs
for their separate data and service attribution. ArcGIS SDK and other
dependencies are subject to their own licenses.
