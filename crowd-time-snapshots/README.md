# Crowd Time Snapshots

Inspect the same fictional crowd at Park Lepelenburg in Utrecht, one recorded
instant at a time.
The ArcGIS 5.2 Time Bar is in instant mode, with a stop for each two-second
sample. There is no interpolation: a position between stops was not recorded.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
```

ArcGIS Maps SDK for JavaScript 5.2.9, map components, Vite, and TypeScript.
No API key or account is required. Step, scrub, or play the snapshots.
Reduced-motion users can step and scrub without automatic playback.
**People** selects 1–100 visitors (default 18) without changing the selected stop.

`src/snapshots.ts` prepares a feature per person per instant with a unique
object ID and a timestamp. The Time Bar writes the selected `timeExtent`
to the scene; the native `FeatureLayer` does the time filtering. A definition
expression limits the stable roster independently. Color and heading are
data-driven. The input, scene and standing glTF files match
**Smooth Crowd Replay** and are local to this standalone app.

The [Utrecht integrated mesh](https://www.arcgis.com/home/item.html?id=8659b0469b684ff7bdef26ab7740b7d1)
is hosted by Esri (mesh credits: Kavel10, Esri Nederland). The mesh, surrounding
imagery, and terrain require internet access. The light polygon follows the mesh
and marks the shared replay area across the path and lawn.
The fictional tracks and original standing models are covered by the
repository's MIT license. No observations of real people are included.
