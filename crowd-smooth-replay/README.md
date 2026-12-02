# Smooth Crowd Replay

Use native SceneView graphics to glide and turn static 3D figures
over a 24-second timeline at Park Lepelenburg in Utrecht. Compare it with
**Crowd Time Snapshots** (only recorded instants) and **Walking Crowd Replay**
(moving limbs).

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
```

ArcGIS Maps SDK for JavaScript 5.2.9, map components, Vite, and TypeScript.
No API key or account is required. The app starts paused. Scrub with
**Replay time**; reduced motion disables autoplay, not scrubbing.
**People** selects 1–100 visitors (default 18) without changing the replay time.

`src/tracks.ts` authors passers-by on the west path, pairs along the lawn,
and a short meetup. The southbound lane bends around a raised object on the
path. The app samples positions and headings every two
seconds. `src/extra-routes.ts` adds staggered walks across the open lawn for
higher counts. `sampleTrack()` interpolates position and distance and faces the
figure along the current segment. Turns happen at segment boundaries.
`src/main.ts` moves each `PointSymbol3D` graphic; the glTF
assets are standing poses, not rigged animations. The input and plaza files
are intentionally copied into each app so it runs independently.

The [Utrecht integrated mesh](https://www.arcgis.com/home/item.html?id=8659b0469b684ff7bdef26ab7740b7d1)
is hosted by Esri (mesh credits: Kavel10, Esri Nederland). The mesh, surrounding
imagery, and terrain require internet access. The light polygon follows the mesh
and marks the shared replay area across the path and lawn.
The fictional tracks and original standing models are covered by the
repository's MIT license. No observations of real people are included.
