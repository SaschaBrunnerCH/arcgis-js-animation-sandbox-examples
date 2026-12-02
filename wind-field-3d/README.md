# Read a wind field in 3D

Compare January and July winds over the North Atlantic at **175 hPa**. The scene
keeps its camera, pressure and wind-speed legend fixed so that you can compare
the patterns. The trails animate along streamlines in one fixed monthly field;
they are not observed parcel trajectories, a wind forecast, or vertical motion.
Choosing a different month replaces the field without interpolating.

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

Choose a month, or **Hide trails** to keep the selection without running the
animation. The pinned renderer is hidden rather than paused. With reduced
motion enabled, trails stay hidden until **Show trails** is pressed. If wind
tiles do not load, check your connection and use **Retry** on the selected
month. If the scene fails to start, check WebGL2 support and reload.

## Data and rendering

- Wind: [Global Average Wind Speeds by Month and Altitude](https://www.arcgis.com/home/item.html?id=3de721e9c4d84e72ac65c761f7d47668),
  from Esri Living Atlas, using 2005–2024 ERA5 monthly averages. Credit:
  Copernicus Climate Change and Atmosphere Monitoring Services, ECMWF and Esri.
  The original `Vector-MagDir` imagery is requested online under the item's
  Esri terms; no tiles are bundled or redistributed.
- `StdPressure` is **17,500 Pa**, or **175 hPa**. `StdTime` is a month number,
  not an event date: January (`1`, REST slice `0`) or July (`7`, REST slice
  `24`). One `ImageryTileLayer` at a time feeds
  [SceneView's `FlowRenderer`](https://developers.arcgis.com/javascript/latest/sample-code/layers-imagerytilelayer-flow-3d-global/).
  Color encodes wind speed in m/s; the trail animation rate is a display setting.
- The **8,000 m** absolute-height offset is a drawing choice, not a conversion
  of pressure to altitude. This example does not model a 3D volume or use terrain.
- Internet access is required for the wind service, Esri World Light Gray
  basemap and versioned SDK CDN assets. No sign-in or API key is used.
