# 3D Mesh Frame Replay

Replay all 48 saved frames of the 233-second Chaiseren AvaFrame run as a
solid mesh or top surface in a local-mode ArcGIS `SceneView` in LV95 (EPSG:2056).
This standalone sample uses the same frames, playback controls, Esri
Switzerland hosted terrain, and hosted basemap as the
[draped raster replay](../chaiseren-avalanche/). Both hosted layers require an
internet connection but no API key or sign-in.

## Run

Use Node.js 24.11 or newer, pnpm 12.23.0, and a browser with WebGL2:

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
pnpm dev
```

If Corepack cannot launch pnpm 12, use `npx --yes pnpm@12.23.0` instead.
This project uses Esri's [ArcGIS Vite starter](https://developers.arcgis.com/javascript/latest/ai-assisted-development/create-a-new-app/).
Use **Play** to step through the saved times, or scrub directly to any of them.
**Speed** offers 2×, 4×, 8×, 16×, or 32×. Enable **Loop replay** to restart after
the last frame. The observed outline can be toggled separately.

## Mesh construction

`src/surface.ts` builds two indexed triangles per 5 m grid cell at or above
0.1 m of modeled thickness. Adjacent triangles share corners. Each corner
averages the surrounding displayed cells for color and relief, without
filling areas outside the displayed cells. `src/overlay.ts` samples the live
LV95 elevation layer and swaps one `Mesh` graphic per saved time.

Use **Mesh shape** to switch between **Solid** (default) and the top-only
**Surface**. Solid mode closes the top surface with a terrain-following
base and walls along exposed edges, including around holes. The mesh adds
a fixed 2 m clearance above sampled ground. Use **Mesh relief** to compare
**1×, 4×, 8× (default), 16×, or 32×** at the current time without changing
the footprint, top color ramp, or model values.

The solid is a geometric display of a 2D thickness grid, not a reconstruction
of the physical snow volume. The available values are slope-normal
thickness, not vertical heights or a volumetric powder-cloud field.

The full run ends when the uncalibrated model falls below 0.1% of its peak
kinetic energy. It does not reconstruct the full historical event. The
observed outline shows the historical footprint, not its position at a
given model time.

## Attribution

Simulation: [AvaFrame `com1DFA`](https://docs.avaframe.org/en/latest/moduleCom1DFA.html).
Release and observed footprint geometry: the OpenNHM Collective's
[AvaFrameData 2.0](https://doi.org/10.5281/zenodo.23955799) and Julia Glaus's
[Brämabühl observations](https://doi.org/10.5281/zenodo.15796703), both under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The research
fixture normalized the release features and reprojected both vectors to
WGS84 GeoJSON. The bundled replay grids use cropped and remeshed
swissALTI3D under [swisstopo's open geodata terms](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices).
Terrain source: Federal Office of Topography swisstopo. Raw terrain tiles
are not bundled; Esri Switzerland serves the live terrain and basemap.
See the [raster replay's data notes](../chaiseren-avalanche/#data-and-adaptation).
No RAMMS data or SkiTour3D code is included.
