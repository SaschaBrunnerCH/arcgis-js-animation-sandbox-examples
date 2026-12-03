# Read a wind field in 3D

Compare January and July winds at **175 hPa** on one globe. The opening view is
the North Atlantic, with January on the left and July on the right. Swipe to
compare the same location without moving the camera or changing the pressure or
wind-speed scale. The trails animate along streamlines in fixed monthly fields;
they are not observed parcel trajectories, a wind forecast, or vertical motion.

## Run locally

Use Node.js 24.11+ and pnpm 12.23.0 (see [AGENTS.md](../AGENTS.md)):

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the localhost URL printed by Vite. Run `pnpm check`, `pnpm test`, and
`pnpm build` to validate; serve that build with `pnpm preview`. The example
uses the `@arcgis/create` Vite/TypeScript template's map-component integration,
adapted to `arcgis-scene` with ArcGIS core and components pinned to 5.2.9.
The shared light stylesheet is packaged as `src/example-theme.css` so the
standalone example and catalog use the same styles.

Drag the globe on either side to explore and scroll or pinch to zoom between
regional and globe views. Drag the divider to reveal more of a month. When the
divider is focused, use its arrow keys to adjust the split, **Home** for July
only, or **End** for January only.

Trails animate automatically unless your system requests reduced motion. You can
still navigate the basemap with reduced motion enabled. If tiles stay missing,
check your connection and reload the page. If a scene fails to start, check
WebGL2 support and reload.

## Data and rendering

- Wind: [Global Average Wind Speeds by Month and Altitude](https://www.arcgis.com/home/item.html?id=3de721e9c4d84e72ac65c761f7d47668),
  from Esri Living Atlas, using 2005–2024 ERA5 monthly averages. Credit:
  Copernicus Climate Change and Atmosphere Monitoring Services, ECMWF and Esri.
  The original `Vector-MagDir` imagery is requested online under the item's
  Esri terms; no tiles are bundled or redistributed.
- `StdPressure` is **17,500 Pa**, or **175 hPa**. `StdTime` is a month number,
  not an event date: January (`1`, REST slice `0`) or July (`7`, REST slice
  `24`). Each full-size scene has its own `ImageryTileLayer` and
  [`FlowRenderer`](https://developers.arcgis.com/javascript/latest/sample-code/layers-imagerytilelayer-flow-3d-global/).
  The input-owning scene drives both cameras. The divider clips the passive
  January scene, not its viewport, and never changes or interpolates data.
  Both use the same wind-speed scale in m/s; trail animation rate is a display
  setting.
- The **8,000 m** absolute-height offset is a drawing choice, not a conversion
  of pressure to altitude. This example does not model a 3D volume or use terrain.
- Internet access is required for the wind service, Esri World Light Gray
  basemap and versioned SDK CDN assets. Basemap credits: Esri, HERE, Garmin,
  [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and
  the GIS user community. No sign-in or API key is used.
